const Groq = require('groq-sdk');
const { validateAndOptimizeBudget, allocateAdaptiveBudget, allocateSelectiveEnhancedBudget, resolveJourneyBudgetContext, resolveJourneyBudgetContextAsync, formatCost } = require('./budgetService');
const { normalizeDestination, getActivityCoordinates } = require('../utils/geoUtils');
const { resolveLocationAsync } = require('./locationResolutionService');
const { getDestinationWeather } = require('./weatherService');
const { generatePackingChecklist } = require('./packingService');
const { buildAccommodationRecommendations } = require('./accommodationService');
const { finalizeItinerary, formatTravelerPhrase } = require('./itineraryFinalizer');

// Default Groq AI model (free-tier compatible high-parameter model)
const DEFAULT_AI_MODEL = 'openai/gpt-oss-120b';

/**
 * Retrieves configured Groq model or falls back to default
 */
function getGroqModel() {
  return (process.env.AI_MODEL && process.env.AI_MODEL.trim()) || DEFAULT_AI_MODEL;
}

/**
 * Sanitizes and logs AI provider errors without leaking API keys or secrets
 */
function logAIError(provider, model, error) {
  const status = error?.status || error?.statusCode || 'N/A';
  let message = error?.message || 'Unknown error';
  // Strip any API keys, tokens, or bearer secrets from log messages
  message = message.replace(/gsk_[a-zA-Z0-9_-]+/g, '[REDACTED_API_KEY]');
  if (process.env.GROQ_API_KEY) {
    message = message.split(process.env.GROQ_API_KEY).join('[REDACTED_GROQ_KEY]');
  }
  if (process.env.GEMINI_API_KEY) {
    message = message.split(process.env.GEMINI_API_KEY).join('[REDACTED_GEMINI_KEY]');
  }
  console.error(`[${provider} AI Error] Model: ${model} | HTTP Status: ${status} | Error: ${message}`);
}

/**
 * Safely parses JSON strings, stripping code fences and extracting JSON objects
 */
function safeParseJSON(content) {
  if (!content || typeof content !== 'string') {
    throw new Error('No content provided for JSON parsing');
  }

  let cleaned = content.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    return JSON.parse(cleaned);
  } catch (e1) {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch (e2) {
        throw new Error(`JSON extraction failed: ${e2.message}`);
      }
    }
    throw new Error(`Invalid JSON in AI response: ${e1.message}`);
  }
}

/**
 * Reusable Groq Chat Completions Helper
 * Executes structured JSON generation with explicit retry management,
 * model-level logging, truncation detection (finish_reason === 'length'),
 * and strict error handling.
 */
async function callGroqChat({ messages, temperature = 0.35, maxTokens = 3200, preferredModel = null }) {
  const apiKey = process.env.GROQ_API_KEY ? process.env.GROQ_API_KEY.trim() : null;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured in environment variables');
  }

  const groq = new Groq({ apiKey });
  const primaryModel = preferredModel || getGroqModel();
  // Secondary fallback model for retry on truncation or TPM exhaustion
  const fallbackModel = (primaryModel === 'openai/gpt-oss-120b') ? 'openai/gpt-oss-20b' : 'openai/gpt-oss-120b';

  const attempts = [
    { model: primaryModel, maxTokens: maxTokens },
    { model: fallbackModel, maxTokens: Math.min(maxTokens, 3500) }
  ];

  let lastError = null;

  for (let attemptIdx = 0; attemptIdx < attempts.length; attemptIdx++) {
    const attemptNum = attemptIdx + 1;
    const currentAttempt = attempts[attemptIdx];
    const currentModel = currentAttempt.model;
    const currentMaxTokens = currentAttempt.maxTokens;

    console.log(`[Groq AI] Attempt ${attemptNum}/${attempts.length} using model '${currentModel}' (max_tokens: ${currentMaxTokens})...`);

    let completion = null;
    try {
      completion = await groq.chat.completions.create({
        model: currentModel,
        messages,
        temperature,
        max_tokens: currentMaxTokens,
        response_format: { type: 'json_object' }
      });
    } catch (err) {
      const errMsg = (err.message || '').toLowerCase();
      const status = err.status || err.statusCode || 'N/A';
      console.warn(`[Groq AI] Model '${currentModel}' attempt ${attemptNum} failed (HTTP ${status}: ${err.message})`);

      // If unauthorized / invalid key, fail fast to engage procedural fallback immediately
      if (err.status === 401) {
        throw err;
      }

      const isJsonValidateFailed = errMsg.includes('json_validate_failed') || (err.error?.error?.code === 'json_validate_failed');
      if (isJsonValidateFailed) {
        console.warn(`[Groq AI] Model '${currentModel}' attempt ${attemptNum} hit json_validate_failed (server-side truncation). Retrying with next attempt model...`);
        lastError = err;
        continue;
      }

      const isFormatUnsupported = err.status === 400 && (
        errMsg.includes('response_format') ||
        errMsg.includes('json_object') ||
        errMsg.includes('schema')
      );
      if (isFormatUnsupported) {
        console.warn(`[Groq AI] Model '${currentModel}' does not support json_object mode. Retrying with text completion...`);
        try {
          completion = await groq.chat.completions.create({
            model: currentModel,
            messages,
            temperature,
            max_tokens: currentMaxTokens
          });
        } catch (textErr) {
          lastError = textErr;
          continue;
        }
      } else {
        lastError = err;
        continue;
      }
    }

    const finishReason = completion?.choices?.[0]?.finish_reason || 'unknown';
    const isTruncated = finishReason === 'length';

    console.log(`[Groq AI] Model: '${currentModel}' | Attempt: ${attemptNum} | Finish reason: '${finishReason}' | Truncated: ${isTruncated}`);

    if (isTruncated) {
      console.warn(`[Groq AI] Output truncated due to token length limit (finish_reason=length) on '${currentModel}'. Rejecting incomplete JSON response.`);
      lastError = new Error(`Response truncated on model '${currentModel}' (finish_reason=length)`);
      continue; // Retry with next model attempt
    }

    const rawContent = completion?.choices?.[0]?.message?.content;
    if (!rawContent || typeof rawContent !== 'string' || rawContent.trim() === '') {
      console.warn(`[Groq AI] Empty response content from model '${currentModel}'.`);
      lastError = new Error(`Empty response content from model '${currentModel}'`);
      continue;
    }

    try {
      const parsed = safeParseJSON(rawContent);
      console.log(`[Groq AI] JSON parse status: success (model: '${currentModel}').`);
      return {
        parsed,
        rawContent,
        model: completion?.model || currentModel,
        finishReason,
        isTruncated: false,
        usage: completion?.usage
      };
    } catch (parseErr) {
      console.warn(`[Groq AI] JSON parse status: failed (${parseErr.message}) on model '${currentModel}'.`);
      lastError = parseErr;
      continue;
    }
  }

  throw lastError || new Error('All Groq AI attempts failed or were truncated.');
}

// Destination knowledge database for intelligent offline synthesis
const destinationKnowledge = {
  tiruvannamalai: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Arunachaleswarar Temple & Sacred Town Walk',
      'Sri Ramana Ashram & Arunachala Hill Contemplation',
      'Girivalam Outer Path & Local Heritage'
    ],
    attractions: [
      { name: 'Arunachaleswarar Temple', location: 'Tiruvannamalai', slot: 'Morning', cost: { budget: 'Free', moderate: 'Free', luxury: 'Free' }, tip: 'Respect temple dress norms and verify darshan timings locally.' },
      { name: 'Sri Ramana Ashram', location: 'Tiruvannamalai', slot: 'Afternoon', cost: { budget: 'Free', moderate: 'Free', luxury: 'Free' }, tip: 'Maintain quiet decorum inside ashram meditation halls.' },
      { name: 'Arunachala Hill', location: 'Tiruvannamalai', slot: 'Evening', cost: { budget: 'Free', moderate: 'Free', luxury: 'Free' }, tip: 'Carry water and comfortable walking footwear for hill/girivalam paths.' }
    ]
  },
  goa: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'North Goa Coastal Forts & Beaches',
      'Panaji Latin Quarter & Old Goa Heritage',
      'South Goa Coastal Serenity & Churches',
      'North Goa Markets & Shoreline Walk',
      'Water Sports & Coastal Markets'
    ],
    attractions: [
      { name: 'Fort Aguada & Sinquerim Lighthouse', location: 'Candolim, North Goa', region: 'North Goa', slot: 'Morning', cost: { budget: 'Free', moderate: '₹50', luxury: '₹300' }, tip: 'Visit before 10 AM to avoid the noon sun and capture panoramic sea views.' },
      { name: 'Sinquerim Beach & Coastal Promenade', location: 'Candolim, North Goa', region: 'North Goa', slot: 'Afternoon', cost: { budget: 'Free', moderate: 'Free', luxury: '₹300' }, tip: 'Enjoy shaded beachside benches and calm shoreline views.' },
      { name: 'Chapora Fort & Vagator Cliff', location: 'Vagator, North Goa', region: 'North Goa', slot: 'Evening', cost: { budget: 'Free', moderate: 'Free', luxury: '₹200' }, tip: 'Arrive before sunset for sweeping views over Vagator Beach and the Chapora River.' },
      { name: 'Fontainhas Latin Quarter Walking Tour', location: 'Panaji, Central Goa', region: 'Central Goa', slot: 'Morning', cost: { budget: 'Free', moderate: '₹200', luxury: '₹1,200' }, tip: 'Admire Portuguese architecture, colorful heritage villas, and traditional bakeries.' },
      { name: 'Basilica of Bom Jesus & Se Cathedral', location: 'Old Goa, Central Goa', region: 'Central Goa', slot: 'Afternoon', cost: { budget: 'Free', moderate: '₹100', luxury: '₹500' }, tip: 'Modest dress covering shoulders and knees is strictly requested.' },
      { name: 'Miramar Beach & Dona Paula Jetty', location: 'Panaji, Central Goa', region: 'Central Goa', slot: 'Evening', cost: { budget: 'Free', moderate: 'Free', luxury: '₹250' }, tip: 'Ideal for a relaxed evening sea breeze stroll along the Mandovi estuary.' },
      { name: 'Cabo de Rama Fort & Viewpoint', location: 'Canacona, South Goa', region: 'South Goa', slot: 'Morning', cost: { budget: 'Free', moderate: 'Free', luxury: '₹300' }, tip: 'Explore the historic coastal ramparts in the cooler morning hours.' },
      { name: 'Colva & Benaulim Shoreline Walk', location: 'Colva, South Goa', region: 'South Goa', slot: 'Afternoon', cost: { budget: 'Free', moderate: 'Free', luxury: '₹400' }, tip: 'Wide sandy coastline with quiet stretches away from busy hubs.' },
      { name: 'Palolem Beach Cove', location: 'Canacona, South Goa', region: 'South Goa', slot: 'Evening', cost: { budget: 'Free', moderate: '₹300', luxury: '₹1,500' }, tip: 'Relax along the crescent bay at dusk and enjoy calm coastal views.' },
      { name: 'Reis Magos Fort & Heritage Gallery', location: 'Verem, North Goa', region: 'North Goa', slot: 'Morning', cost: { budget: '₹50', moderate: '₹100', luxury: '₹400' }, tip: 'Restored 16th-century riverfront fort overlooking Panaji and the Mandovi.' },
      { name: 'Our Lady of the Immaculate Conception & Panaji Market', location: 'Panaji, Central Goa', region: 'Central Goa', slot: 'Afternoon', cost: { budget: 'Free', moderate: 'Free', luxury: '₹300' }, tip: 'Visit the iconic white hilltop church steps and browse local cashew and spice stalls.' },
      { name: 'Anjuna Flea Market & Coastal Walk', location: 'Anjuna, North Goa', region: 'North Goa', slot: 'Evening', cost: { budget: 'Free', moderate: '₹300', luxury: '₹1,500' }, tip: 'Browse local handicrafts and enjoy coastal snacks in the evening breeze.' },
      { name: 'Dudhsagar Falls & Bhagwan Mahavir Sanctuary', location: 'Mollem, Interior Goa', region: 'Mollem', slot: 'Morning', cost: { budget: '₹500', moderate: '₹1,200', luxury: '₹3,500' }, tip: 'Hire authorized 4x4 jeeps at Kulem; best experienced in post-monsoon lushness.' }
    ]
  },
  manali: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Arrival in Old Manali, Cedar Forest Walk & Hadimba Temple',
      'Solang Valley Snow Adventure, Paragliding & Atal Tunnel',
      'Jogini Waterfalls Hike & Vashisht Hot Sulphur Springs',
      'Naggar Castle Heritage, Art Gallery & Trout Tasting',
      'Rohtang Pass Snow Vista & Beas River Promenade'
    ],
    attractions: [
      { name: 'Hadimba Devi Temple & Dhungri Van Vihar', location: 'Old Manali', cost: { budget: 'Free', moderate: '₹50', luxury: '₹250' }, tip: 'Built in 1553 amid towering deodars; visit early morning for tranquil prayers.' },
      { name: 'Solang Valley & Atal Tunnel Excursion', location: 'Solang', cost: { budget: '₹500', moderate: '₹2,500', luxury: '₹6,000' }, tip: 'Book certified guides for paragliding or zorbing; carry windproof thermal layers.' },
      { name: 'Jogini Waterfalls & Vashisht Village Walk', location: 'Vashisht', cost: { budget: 'Free', moderate: '₹300', luxury: '₹1,000' }, tip: 'Trek from Vashisht temple through apple orchards; dip in ancient thermal baths.' },
      { name: 'Naggar Castle & Roerich Heritage Estate', location: 'Naggar', cost: { budget: '₹50', moderate: '₹250', luxury: '₹1,200' }, tip: 'Taste authentic Himachali Siddu with ghee and fresh Tirthan trout fish.' },
      { name: 'Old Manali Bohemian Cafes & Mall Road', location: 'Old Manali', cost: { budget: '₹250', moderate: '₹800', luxury: '₹2,200' }, tip: 'Explore live acoustic music spots and pick up pure Kullu wool shawls.' }
    ]
  },
  kerala: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Fort Kochi Colonial Heritage, Art Cafes & Chinese Nets',
      'Munnar Misty Tea Hills, Mattupetty & Eravikulam',
      'Alleppey Backwaters Houseboat Cruise & Village Canals',
      'Periyar Spice Plantations, Elephant Junction & Thekkady',
      'Varkala Clifftop Sunset & Ayurvedic Rejuvenation'
    ],
    attractions: [
      { name: 'Fort Kochi Chinese Fishing Nets & Jew Town', location: 'Kochi', cost: { budget: 'Free', moderate: '₹200', luxury: '₹1,200' }, tip: 'Watch local fishermen operate ancient cantilever nets during sunset.' },
      { name: 'Alleppey Traditional Kettuvallam Houseboat', location: 'Alappuzha', cost: { budget: '₹1,200 (Shikara)', moderate: '₹5,500', luxury: '₹16,000' }, tip: 'Savor traditional Karimeen Pollichathu (pearl spot fish) cooked in banana leaves.' },
      { name: 'Munnar Tea Estate Walk & Kolukkumalai View', location: 'Munnar', cost: { budget: '₹150', moderate: '₹600', luxury: '₹2,500' }, tip: 'Catch sunrise above clouds; pick up fresh cardamom and unrefined tea leaves.' },
      { name: 'Kathakali & Kalaripayattu Cultural Evening', location: 'Kochi / Thekkady', cost: { budget: '₹400', moderate: '₹800', luxury: '₹2,000' }, tip: 'Arrive 30 minutes early to witness the intricate facial makeup process.' },
      { name: 'Authentic Kerala Ayurvedic Abhyanga Massage', location: 'Varkala / Kumarakom', cost: { budget: '₹1,000', moderate: '₹2,500', luxury: '₹6,500' }, tip: 'Choose certified practitioners; avoid heavy meals right before treatment.' }
    ]
  },
  jaipur: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Pink City Grandeur: Amber Fort, Sheesh Mahal & Jal Mahal',
      'City Palace, Jantar Mantar Astronomical Observatory & Hawa Mahal',
      'Nahargarh Fort Panoramic Sunset & Stepwell Photography',
      'Johari Bazaar Artisan Jewelry, Blue Pottery & Block Print Trail',
      'Chokhi Dhani Rajasthani Cultural Village & Royal Feast'
    ],
    attractions: [
      { name: 'Amber Palace & Mirror Palace (Sheesh Mahal)', location: 'Amer', cost: { budget: '₹100', moderate: '₹500', luxury: '₹2,000' }, tip: 'Arrive by 8:30 AM before tourist buses; take jeep up the cobblestone ramp.' },
      { name: 'Hawa Mahal (Palace of Winds) & Wind View Cafe', location: 'Badi Chaupar', cost: { budget: '₹50', moderate: '₹200', luxury: '₹600' }, tip: 'Best photographed in the morning glow from the rooftop cafes opposite.' },
      { name: 'Nahargarh Fort & Padao Sunset Point', location: 'Aravalli Hills', cost: { budget: '₹50', moderate: '₹350', luxury: '₹1,500' }, tip: 'Offers uninterrupted golden-hour views overlooking the entire illuminated city.' },
      { name: 'Chokhi Dhani Village Experience & Rajasthani Thali', location: 'Tonk Road', cost: { budget: '₹900', moderate: '₹1,400', luxury: '₹3,000' }, tip: 'Indulge in authentic Dal Baati Churma, Gatte ki Sabzi, and folk puppet shows.' },
      { name: 'Bapu Bazaar & Johari Bazaar Shopping Stroll', location: 'Old City', cost: { budget: 'Free', moderate: '₹800', luxury: '₹3,500' }, tip: 'Polite bargaining is customary for jaipuri quilts, mojris, and bandhani sarees.' }
    ]
  },
  ladakh: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Leh Acclimatization, Shanti Stupa & Leh Palace Stroll',
      'High Pass Adventure: Khardung La to Nubra Valley Sand Dunes',
      'Double-Humped Bactrian Camel Ride & Diskit Monastery',
      'Pangong Tso Blue Lake Wonder & Chang La Pass',
      'Thiksey & Hemis Monastery Morning Chants & Hall of Fame'
    ],
    attractions: [
      { name: 'Pangong Tso Lake & 3-Idiots Point', location: 'Spangmik', cost: { budget: '₹400', moderate: '₹2,000', luxury: '₹5,500' }, tip: 'Inner Line Permit is mandatory; watch colors shift from turquoise to indigo.' },
      { name: 'Nubra Valley Hunder Sand Dunes & Bactrian Camels', location: 'Hunder', cost: { budget: '₹300', moderate: '₹1,000', luxury: '₹2,800' }, tip: 'Enjoy sunset over cold desert dunes surrounded by snow-dusted mountains.' },
      { name: 'Thiksey Monastery Sunrise Chants', location: 'Thiksey', cost: { budget: '₹50', moderate: '₹200', luxury: '₹800' }, tip: 'Resembles Lhasa’s Potala Palace; witness peaceful monk prayers at 6:30 AM.' },
      { name: 'Shanti Stupa Panoramic Sunset', location: 'Chanspa, Leh', cost: { budget: 'Free', moderate: '₹100', luxury: '₹500' }, tip: 'Climb 500 steps or take a cab; dress warmly as wind picks up after sunset.' },
      { name: 'Leh Main Bazaar Momos, Thukpa & Apricot Jam', location: 'Leh', cost: { budget: '₹200', moderate: '₹600', luxury: '₹1,800' }, tip: 'Savor steaming hot mutton/cheese momos, butter tea, and organic sea-buckthorn juice.' }
    ]
  },
  varanasi: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Dawn Boat Ride on River Ganga & Subah-e-Banaras at Assi Ghat',
      'Kashi Vishwanath Corridor & Historic Gallis (Alleys)',
      'Magnificent Evening Ganga Aarti at Dashashwamedh Ghat',
      'Sarnath Buddhist Heritage & Dhamek Stupa',
      'Banarasi Handloom Weaving Trail & Iconic Food Walk'
    ],
    attractions: [
      { name: 'Dashashwamedh Ghat Grand Evening Maha Aarti', location: 'Dashashwamedh', cost: { budget: 'Free', moderate: '₹400 (Boat View)', luxury: '₹1,500' }, tip: 'Reserve a rowing boat at 5:30 PM to view the choreographed brass aarti from water.' },
      { name: 'Subah-e-Banaras Dawn Boat Ride', location: 'Assi Ghat to Manikarnika', cost: { budget: '₹200', moderate: '₹600', luxury: '₹2,000' }, tip: 'Experience holy morning ablutions, yoga, and rising sun over eastern shores.' },
      { name: 'Shri Kashi Vishwanath Jyotirlinga Temple', location: 'Vishwanath Gali', cost: { budget: 'Free', moderate: '₹300 (Sugam Darshan)', luxury: '₹1,000' }, tip: 'Mobile phones and electronics must be deposited in security lockers outside.' },
      { name: 'Sarnath Deer Park & Dhamek Stupa', location: 'Sarnath', cost: { budget: '₹25', moderate: '₹150', luxury: '₹800' }, tip: 'Where Lord Buddha gave his first sermon; admire the Ashoka Pillar capital.' },
      { name: 'Kachori Gali Breakfast & Blue Lassi House', location: 'Old City Gallis', cost: { budget: '₹120', moderate: '₹350', luxury: '₹1,000' }, tip: 'Feast on crisp poori-kachori with jalebi, followed by rich Malaiyo in winter.' }
    ]
  },
  udaipur: {
    country: 'India',
    currency: 'INR',
    currencySymbol: '₹',
    themes: [
      'Lake Pichola Boat Cruise & Jag Mandir Island Palace',
      'City Palace Royal Chambers & Crystal Gallery Exploration',
      'Bagore Ki Haveli Dharohar Folk Dance at Sunset',
      'Monsoon Palace (Sajjangarh) Panoramic Mountain Views',
      'Saheliyon Ki Bari Fountains & Mewari Heritage Dining'
    ],
    attractions: [
      { name: 'City Palace Complex & Zenana Mahal', location: 'Old City', cost: { budget: '₹300', moderate: '₹700', luxury: '₹2,500' }, tip: 'Marvel at colorful mirror mosaics and grand courtyards overlooking Lake Pichola.' },
      { name: 'Lake Pichola Sunset Boat Ride to Jag Mandir', location: 'Rameshwar Ghat', cost: { budget: '₹450', moderate: '₹900', luxury: '₹3,500' }, tip: 'Sunset slot is mesmerizing as palaces light up golden across the ripples.' },
      { name: 'Bagore Ki Haveli Cultural Folk Performance', location: 'Gangaur Ghat', cost: { budget: '₹100', moderate: '₹250', luxury: '₹600' }, tip: 'Show starts at 7 PM; reach by 6:15 PM for prime front-cushion seating.' },
      { name: 'Monsoon Palace (Sajjangarh)', location: 'Bansdara Peak', cost: { budget: '₹150', moderate: '₹500', luxury: '₹1,500' }, tip: 'Perched high in Aravalli range; breathtaking spot for sunset photography.' },
      { name: 'Ambrai Ghat Candlelight Mewari Dinner', location: 'Amet Haveli', cost: { budget: '₹400', moderate: '₹1,500', luxury: '₹4,500' }, tip: 'Book table right on the water edge facing illuminated Lake Palace.' }
    ]
  },
  tokyo: {
    country: 'Japan',
    currency: 'USD',
    currencySymbol: '$',
    themes: ['Modern Metropolis & Shibuya Energy', 'Ancient Heritage in Asakusa', 'Pop Culture & Electronics in Akihabara', 'Nature & Serenity at Meiji Shrine', 'Culinary Wonders & Tsukiji Market'],
    attractions: [
      { name: 'Senso-ji Temple & Nakamise-dori', location: 'Asakusa', cost: { budget: 'Free', moderate: '$10', luxury: '$25' }, tip: 'Visit at dawn or twilight to avoid crowds and see the lanterns glow.' },
      { name: 'Shibuya Crossing & Hachiko Statue', location: 'Shibuya', cost: { budget: 'Free', moderate: 'Free', luxury: '$35 (Sky Deck VIP)' }, tip: 'Get a view from Shibuya Sky for panoramic cityscapes.' },
      { name: 'Meiji Jingu & Yoyogi Park', location: 'Harajuku', cost: { budget: 'Free', moderate: '$5', luxury: '$20' }, tip: 'Walk under the massive torii gate made from 1,500-year-old cypress.' },
      { name: 'TeamLab Planets Immersive Art', location: 'Toyosu', cost: { budget: '$25', moderate: '$32', luxury: '$60' }, tip: 'Book timed tickets well in advance; you will walk barefoot in water.' },
      { name: 'Tsukiji Outer Food Market', location: 'Chuo City', cost: { budget: '$15', moderate: '$30', luxury: '$80' }, tip: 'Try fresh tamagoyaki, wagyu skewers, and fresh sashimi bowls.' }
    ]
  },
  paris: {
    country: 'France',
    currency: 'USD',
    currencySymbol: '$',
    themes: ['Romantic Seine & Iconic Monuments', 'Art Masterpieces at the Louvre', 'Bohemian Charm of Montmartre', 'Royal Grandeur & Haussmann Boulevards', 'Latin Quarter & Historic Cafes'],
    attractions: [
      { name: 'Eiffel Tower & Champ de Mars', location: '7th Arrondissement', cost: { budget: '$20', moderate: '$35', luxury: '$120' }, tip: 'Book summit access online or picnic on the lawns during the evening sparkle.' },
      { name: 'Louvre Museum & Glass Pyramid', location: '1st Arrondissement', cost: { budget: '$18', moderate: '$25', luxury: '$90' }, tip: 'Enter via the Carrousel du Louvre underground entrance to skip long lines.' },
      { name: 'Montmartre & Sacré-Cœur Basilica', location: '18th Arrondissement', cost: { budget: 'Free', moderate: '$15', luxury: '$50' }, tip: 'Explore the quiet cobblestone side streets behind Place du Tertre.' },
      { name: 'Seine River Sunset Cruise', location: 'Pont Neuf', cost: { budget: '$15', moderate: '$25', luxury: '$140' }, tip: 'Choose a twilight departure as Notre Dame and bridges light up.' }
    ]
  }
};

/**
 * Resolves consistent Strict and Enhanced budget tiers from user budget preference.
 * - budget   -> strict: budget,   enhanced: moderate
 * - moderate -> strict: moderate, enhanced: luxury
 * - luxury   -> strict: luxury,   enhanced: luxury (with premium activity choices)
 */
function resolvePlanTiers(userBudget = 'moderate') {
  const normalized = String(userBudget || 'moderate').trim().toLowerCase();
  if (normalized === 'budget') {
    return { strictTier: 'budget', enhancedTier: 'moderate' };
  }
  if (normalized === 'luxury') {
    return { strictTier: 'luxury', enhancedTier: 'luxury' };
  }
  return { strictTier: 'moderate', enhancedTier: 'luxury' };
}

/**
 * Normalizes optional maxBudget into a positive number or null.
 */
function parseOptionalMaxBudget(maxBudget) {
  if (maxBudget === null || maxBudget === undefined || maxBudget === '') return null;
  const num = parseFloat(maxBudget);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Procedural Fallback Engine
 */
function synthesizePlanForTier({ destination, duration = 3, tier = 'moderate', travelers = 'solo', travelerCount = 1, interests = [], currency = 'INR', destData, themePool, genericActivities, targetBudget = null, isEnhanced = false, allocation = null, journeyContext = null }) {
  const daysCount = Math.min(Math.max(parseInt(duration, 10) || 3, 1), 14);
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const geoCenter = normalizeDestination(destination);
  const interestTags = interests.length > 0 ? interests : ['Culture', 'Food', 'Sightseeing'];
  const effectiveTier = ['budget', 'moderate', 'luxury'].includes(tier) ? tier : 'moderate';
  const isPremiumLuxury = isEnhanced && effectiveTier === 'luxury' && (!allocation || (allocation.stayTier === 'luxury' && allocation.foodTier === 'luxury'));

  const itinerary = [];
  const usedAttractions = new Set();
  const usedFallbackKeys = new Set();
  let activityBudgetLeft =
    !isEnhanced && allocation && allocation.hasMaxBudget && Number.isFinite(allocation.remainingActivityAllowance)
      ? allocation.remainingActivityAllowance
      : isEnhanced && allocation && Number.isFinite(allocation.enhancedActivityAllowance)
      ? allocation.enhancedActivityAllowance
      : null;

  const parseNumericCost = (val) => {
    if (!val || /^free\b/i.test(String(val).trim())) return 0;
    const rawStr = String(val);
    const numMatch = rawStr.replace(/,/g, '').match(/[0-9]+(?:\.[0-9]+)?/);
    const numVal = numMatch ? parseFloat(numMatch[0]) : 0;
    if (currency === 'INR' && /\$|usd/i.test(rawStr)) return Math.round(numVal * 84);
    if (currency === 'USD' && /₹|rs\.?|inr/i.test(rawStr)) return Math.max(1, Math.round(numVal / 84));
    return numVal;
  };

  const formatCostForCur = (val) => {
    if (!val || /^free\b/i.test(String(val).trim())) return 'Free';
    const rawStr = String(val);
    const numMatch = rawStr.replace(/,/g, '').match(/[0-9]+(?:\.[0-9]+)?/);
    const numVal = numMatch ? parseFloat(numMatch[0]) : null;
    if (numVal === null) return rawStr;
    if (currency === 'INR' && /\$|usd/i.test(rawStr)) return `₹${Math.round(numVal * 84).toLocaleString('en-IN')}`;
    if (currency === 'USD' && /₹|rs\.?|inr/i.test(rawStr)) return `$${Math.max(1, Math.round(numVal / 84))}`;
    return rawStr;
  };

  const regionOrder = destData?.attractions
    ? [...new Set(destData.attractions.map((a) => a.region).filter(Boolean))]
    : [];

  for (let i = 1; i <= daysCount; i++) {
    const dayTheme = destData?.themes[(i - 1) % destData.themes.length] || themePool[(i - 1) % themePool.length];
    const targetRegion = regionOrder.length > 0 ? regionOrder[(i - 1) % regionOrder.length] : null;
    const dayActivities = [];

    ['Morning', 'Afternoon', 'Evening'].forEach((slot, slotIdx) => {
      let actTitle, actDesc, actLoc, actCost, actTips;
      let pickedAttraction = null;

      if (destData && destData.attractions.length > 0) {
        const candidates = destData.attractions.filter((a) => !usedAttractions.has(a.name));
        const pool = candidates.length > 0 ? candidates : destData.attractions;
        pickedAttraction =
          (targetRegion && pool.find((a) => a.region === targetRegion && (!a.slot || a.slot === slot))) ||
          (targetRegion && pool.find((a) => a.region === targetRegion)) ||
          pool.find((a) => !a.slot || a.slot === slot) ||
          pool[0];

        if (pickedAttraction) {
          usedAttractions.add(pickedAttraction.name);
          if (isPremiumLuxury) {
            actTitle = `VIP Private: ${pickedAttraction.name}`;
            actDesc = `Private concierge-led VIP access to ${pickedAttraction.name} in ${pickedAttraction.location}. Curated for ${interestTags.join(', ')} with chauffeur transfers.`;
            actLoc = pickedAttraction.location;
            actCost = pickedAttraction.cost.luxury || (currency === 'USD' ? '$90' : '₹2,500');
            actTips = `${pickedAttraction.tip} (Includes private guide & skip-the-line privileges.)`;
          } else {
            const slotDescriptors = [
              `Begin the day at ${pickedAttraction.name} in ${pickedAttraction.location}, focusing on ${interestTags[0] || 'local culture'}.`,
              `Spend the afternoon exploring ${pickedAttraction.name} (${pickedAttraction.location}), suited to ${interestTags.join(' and ')}.`,
              `Conclude the day at ${pickedAttraction.name} in ${pickedAttraction.location} for an evening atmosphere aligned with ${interestTags[0] || 'sightseeing'}.`
            ];
            actTitle = isEnhanced ? `Upgraded: ${pickedAttraction.name}` : pickedAttraction.name;
            actDesc = slotDescriptors[slotIdx % slotDescriptors.length];
            actLoc = pickedAttraction.location;
            const actTier = isEnhanced && allocation?.stayTier && ['budget', 'moderate', 'luxury'].includes(allocation.stayTier)
              ? allocation.stayTier
              : effectiveTier;
            actCost = pickedAttraction.cost[actTier] || pickedAttraction.cost.moderate || (currency === 'USD' ? '$20' : '₹500');
            actTips = pickedAttraction.tip;
          }
        }
      }

      if (!pickedAttraction) {
        const gen = genericActivities[slotIdx];
        actTitle = isPremiumLuxury
          ? `VIP Private: ${gen.title(destination)}`
          : isEnhanced
          ? `Upgraded: ${gen.title(destination)}`
          : gen.title(destination);
        actDesc = isPremiumLuxury
          ? `Private guided VIP experience: ${gen.desc(destination)}`
          : gen.desc(destination);
        actLoc = gen.loc(destination);
        const genTier = isEnhanced && allocation?.stayTier && ['budget', 'moderate', 'luxury'].includes(allocation.stayTier)
          ? allocation.stayTier
          : effectiveTier;
        actCost = typeof gen.costForTier === 'function'
          ? gen.costForTier(genTier, isPremiumLuxury)
          : gen.cost;
        actTips = isPremiumLuxury
          ? `${gen.tips} Priority VIP booking & private chauffeur drop-off.`
          : gen.tips;
      }

      actCost = formatCostForCur(actCost);

      // Enforce remainingActivityAllowance via same-region / affordable curated swap first, then slot-aware non-repeating fallback
      if (activityBudgetLeft !== null) {
        const parsedAct = parseNumericCost(actCost);
        if (parsedAct > activityBudgetLeft) {
          let replaced = false;
          if (destData && destData.attractions.length > 0) {
            const actTier = isEnhanced && allocation?.stayTier && ['budget', 'moderate', 'luxury'].includes(allocation.stayTier)
              ? allocation.stayTier
              : effectiveTier;
            const affordablePool = destData.attractions.filter((a) => {
              if (usedAttractions.has(a.name)) return false;
              const c = parseNumericCost(formatCostForCur(a.cost[actTier] || a.cost.budget || 'Free'));
              return c <= activityBudgetLeft;
            });
            const sameRegionAlt =
              (targetRegion && affordablePool.find((a) => a.region === targetRegion && (!a.slot || a.slot === slot))) ||
              (targetRegion && affordablePool.find((a) => a.region === targetRegion)) ||
              affordablePool.find((a) => !a.slot || a.slot === slot) ||
              affordablePool[0];
            if (sameRegionAlt) {
              usedAttractions.add(sameRegionAlt.name);
              const altCost = formatCostForCur(sameRegionAlt.cost[actTier] || sameRegionAlt.cost.budget || 'Free');
              actTitle = sameRegionAlt.name;
              actDesc = `Explore ${sameRegionAlt.name} in ${sameRegionAlt.location}, selected to fit your remaining activity budget.`;
              actLoc = sameRegionAlt.location;
              actCost = altCost;
              actTips = sameRegionAlt.tip;
              activityBudgetLeft -= parseNumericCost(altCost);
              replaced = true;
            }
          }

          if (!replaced) {
            const slotPools = {
              Morning: [
                { key: 'm-walk', title: `Historic Quarter & Morning Walk (${geoCenter.normalized})`, desc: `Take a self-guided morning walk through heritage lanes and public spaces in ${geoCenter.normalized}.`, loc: `Central Quarter, ${geoCenter.normalized}`, cost: 'Free', tips: 'Start early for cooler temperatures; no entry ticket required for public streets.' },
                { key: 'm-market', title: `Morning Local Market & Artisan Stroll`, desc: `Browse fresh produce, spice stalls, and local crafts at an open neighborhood market.`, loc: `Old Market Area, ${geoCenter.normalized}`, cost: 'Free', tips: 'Ideal for morning photography and observing daily local life.' },
                { key: 'm-park', title: `Public Botanical Garden & Morning Stroll`, desc: `Enjoy shaded walking paths and open green spaces in ${geoCenter.normalized}.`, loc: `Municipal Park Area, ${geoCenter.normalized}`, cost: 'Free', tips: 'Bring a refillable water bottle for a relaxed morning pace.' }
              ],
              Afternoon: [
                { key: 'a-craft', title: `Cultural Precinct & Neighborhood Exploration`, desc: `Explore civic architecture, public squares, and shaded courtyards in ${geoCenter.normalized}.`, loc: `Civic Center, ${geoCenter.normalized}`, cost: 'Free', tips: 'Midday is ideal for shaded arcades and indoor public galleries.' },
                { key: 'a-leisure', title: `Self-Paced Leisure & Local Refreshment Break`, desc: `Take an unhurried midday pause at a local cafe or shaded square covered by your daily food budget.`, loc: `Main Bazaar Area, ${geoCenter.normalized}`, cost: 'Free', tips: 'Ordinary meals and refreshments are already accounted for in your food allocation.' },
                { key: 'a-waterfront', title: `Shaded Promenade & Waterfront Walk`, desc: `Stroll along accessible public waterfronts or riverside walkways in ${geoCenter.normalized}.`, loc: `Waterfront Promenade, ${geoCenter.normalized}`, cost: 'Free', tips: 'Carry sun protection during afternoon hours.' }
              ],
              Evening: [
                { key: 'e-sunset', title: `Sunset Viewpoint & Evening Promenade`, desc: `Unwind at a free public park, ghat, or coastal viewpoint during the golden hour.`, loc: `Public Scenic Point, ${geoCenter.normalized}`, cost: 'Free', tips: 'Arrive before dusk for pleasant views without entry fees.' },
                { key: 'e-bazaar', title: `Evening Bazaar & Cultural Street Walk`, desc: `Experience illuminated evening streets, local snacks, and public plazas in ${geoCenter.normalized}.`, loc: `Evening Market District, ${geoCenter.normalized}`, cost: 'Free', tips: 'A great way to wrap up the day on foot without extra ticket expenses.' },
                { key: 'e-rest', title: `Self-Paced Evening Leisure & Local Exploration`, desc: `Spend a flexible evening exploring nearby lanes or resting at your accommodation.`, loc: `${geoCenter.normalized}`, cost: 'Free', tips: 'Keeps your schedule relaxed and comfortably within budget.' }
              ]
            };
            const pool = slotPools[slot] || slotPools.Afternoon;
            const unused = pool.find((item) => !usedFallbackKeys.has(item.key)) || {
              key: `leisure-${i}-${slot}`,
              title: `Self-Paced ${slot} Leisure (${geoCenter.normalized})`,
              desc: `Flexible ${slot.toLowerCase()} window for independent local exploration or rest in ${geoCenter.normalized}.`,
              loc: targetRegion ? `${targetRegion}, ${geoCenter.normalized}` : geoCenter.normalized,
              cost: 'Free',
              tips: 'No admission fee required.'
            };
            usedFallbackKeys.add(unused.key);
            actTitle = unused.title;
            actDesc = unused.desc;
            actLoc = unused.loc;
            actCost = unused.cost;
            actTips = unused.tips;
          }
        } else {
          activityBudgetLeft -= parsedAct;
        }
      }

      // Attach coordinates for interactive map
      const coords = getActivityCoordinates(geoCenter, i, slot);

      dayActivities.push({
        time: slot,
        title: actTitle,
        description: actDesc,
        location: actLoc,
        estimatedCost: actCost,
        tips: actTips,
        coordinates: coords
      });
    });

    itinerary.push({
      day: i,
      title: dayTheme,
      theme: dayTheme,
      activities: dayActivities
    });
  }

  const rawPlan = {
    planType: isEnhanced ? 'enhanced' : 'strict',
    destination: geoCenter.normalized,
    duration: daysCount,
    budget: effectiveTier,
    travelers,
    travelerCount: count,
    interests: interestTags,
    itinerary
  };

  // Run independent mathematical budget validation & optimization
  const validatedCost = validateAndOptimizeBudget({
    plan: rawPlan,
    tier: effectiveTier,
    maxBudget: isEnhanced ? null : targetBudget,
    travelerCount: count,
    duration: daysCount,
    currency,
    allocation: allocation || null,
    preferredTier: effectiveTier,
    journeyContext: journeyContext || null
  });

  const travelerPhrase = formatTravelerPhrase(travelers, count);
  const summary = isPremiumLuxury
    ? `An ultra-premium VIP ${daysCount}-day luxury journey across ${geoCenter.normalized} for ${travelerPhrase}, pairing 5-star stays and chauffeur transit with private concierge experiences.`
    : isEnhanced
    ? `An upgraded, ${effectiveTier}-tier ${daysCount}-day journey across ${geoCenter.normalized} for ${travelerPhrase}. Unlocks elevated stays, private transfers, and curated regional culinary experiences.`
    : `A carefully curated ${daysCount}-day ${effectiveTier} journey across ${geoCenter.normalized} for ${travelerPhrase} tailored to your selected travel tier.`;

  const finalized = finalizeItinerary({
    itinerary: rawPlan.itinerary,
    summary,
    destination: geoCenter.normalized,
    duration: daysCount,
    travelers,
    travelerCount: count,
    preferredTier: effectiveTier
  });
  rawPlan.itinerary = finalized.itinerary;
  rawPlan.summary = finalized.summary;
  rawPlan.estimatedCost = validatedCost;

  return rawPlan;
}

/**
 * Procedural Dual Synthesis
 */
function synthesizeItinerary(params) {
  const {
    source = null,
    destination,
    duration = 3,
    budget = 'moderate',
    travelers = 'solo',
    travelerCount = 1,
    interests = [],
    currency = 'INR',
    maxBudget = null,
    transportPreference = 'recommend',
    journeyType = 'round_trip',
    includeIntercityInBudget = false,
    weatherSnapshot = null
  } = params;
  const geoCenter = normalizeDestination(destination);
  const canonicalDest = geoCenter.normalized || String(destination || '').trim();
  const normDest = canonicalDest.toLowerCase();
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const parsedMaxBudget = parseOptionalMaxBudget(maxBudget);
  const { strictTier, enhancedTier } = resolvePlanTiers(budget);

  let destKey = Object.keys(destinationKnowledge).find(k => normDest.includes(k));
  let destData = destKey ? destinationKnowledge[destKey] : null;

  const isUSD = currency === 'USD';
  const currCode = isUSD ? 'USD' : 'INR';
  const currSym = isUSD ? '$' : '₹';

  const themePool = [
    `Arrival & Heritage Exploration`,
    `Cultural Landmarks & Scenic Vistas`,
    `Local Gastronomy & Hidden Alleys`,
    `Nature Walks, Lakes & Serenity`,
    `Vibrant Artisan Bazaars & Shopping`,
    `Adventure Trails & Panoramic Views`,
    `Golden Hour Sunsets & Farewell Dinner`
  ];

  const genericActivities = [
    {
      time: 'Morning',
      title: (city) => `${city} Morning Local Exploration (Suggested Placeholder)`,
      desc: (city) => `General morning exploration in ${city}. Verify specific local landmarks, opening hours, and entry requirements independently.`,
      loc: (city) => `${city} (General Area — Verify Locally)`,
      costForTier: (t, isEnh) => isUSD
        ? (t === 'budget' ? 'Free' : t === 'luxury' ? (isEnh ? '$45' : '$30') : '$12')
        : (t === 'budget' ? 'Free' : t === 'luxury' ? (isEnh ? '₹1,500' : '₹900') : '₹300'),
      tips: 'Verify local attraction availability and timings before departing.'
    },
    {
      time: 'Afternoon',
      title: (city) => `${city} Afternoon Cultural & Culinary Walk (Suggested Placeholder)`,
      desc: (city) => `General afternoon walk and regional dining exploration in ${city}. Specific venues and prices should be verified locally.`,
      loc: (city) => `${city} (General Area — Verify Locally)`,
      costForTier: (t, isEnh) => isUSD
        ? (t === 'budget' ? '$15' : t === 'luxury' ? (isEnh ? '$85' : '$65') : '$25')
        : (t === 'budget' ? '₹350' : t === 'luxury' ? (isEnh ? '₹2,200' : '₹1,500') : '₹600'),
      tips: 'Check local transport options and meal venues in advance.'
    },
    {
      time: 'Evening',
      title: (city) => `${city} Evening Leisure & Dining (Suggested Placeholder)`,
      desc: (city) => `General evening leisure and local dining in ${city}. Attraction availability and evening schedules are unverified estimates.`,
      loc: (city) => `${city} (General Area — Verify Locally)`,
      costForTier: (t, isEnh) => isUSD
        ? (t === 'budget' ? '$20' : t === 'luxury' ? (isEnh ? '$140' : '$110') : '$40')
        : (t === 'budget' ? '₹500' : t === 'luxury' ? (isEnh ? '₹4,000' : '₹3,200') : '₹1,100'),
      tips: 'Confirm local restaurant hours and return transport before dusk.'
    }
  ];

  const strictTargetDestBudget = params.journeyContext?.includeIntercityInBudget && Number.isFinite(parsedMaxBudget)
    ? Math.max(parsedMaxBudget - (params.journeyContext.reservedJourneyCost || 0), 0)
    : parsedMaxBudget;

  // 1. Strict Plan
  const strictPlan = synthesizePlanForTier({
    destination: canonicalDest,
    duration,
    tier: strictTier,
    travelers,
    travelerCount: count,
    interests,
    currency: currCode,
    destData,
    themePool,
    genericActivities,
    targetBudget: strictTargetDestBudget,
    isEnhanced: false,
    allocation: params.adaptiveAllocation || null,
    journeyContext: params.journeyContext || null
  });

  // 2. Enhanced Plan (selective comfort upgrade targeting ~25-50% above primary destination cost)
  const enhancedAllocation = allocateSelectiveEnhancedBudget({
    primaryAllocation: params.adaptiveAllocation || null,
    primaryTotal: strictPlan.estimatedCost?.destinationEstimatedTotal ?? strictPlan.estimatedCost?.max ?? null,
    travelerCount: count,
    duration,
    currency: currCode
  });
  const enhancedPlan = synthesizePlanForTier({
    destination: canonicalDest,
    duration,
    tier: enhancedTier,
    travelers,
    travelerCount: count,
    interests,
    currency: currCode,
    destData,
    themePool,
    genericActivities,
    targetBudget: null,
    isEnhanced: true,
    allocation: enhancedAllocation,
    journeyContext: params.journeyContext || null
  });

  const strictMax = strictPlan.estimatedCost?.max;
  const enhancedMax = enhancedPlan.estimatedCost?.max;
  const bothValid = Number.isFinite(strictMax) && Number.isFinite(enhancedMax);
  const totalExtra = bothValid ? Math.max(enhancedMax - strictMax, 0) : null;
  const extraPerPerson = totalExtra !== null && count > 0 ? Math.round(totalExtra / count) : null;
  const percentageIncrease = bothValid && strictMax > 0 ? Math.round(((enhancedMax - strictMax) / strictMax) * 100) : null;
  const extraOverUserBudget = Number.isFinite(enhancedMax) && Number.isFinite(parsedMaxBudget)
    ? Math.max(enhancedMax - parsedMaxBudget, 0)
    : null;
  const indicativeTarget = Number.isFinite(parsedMaxBudget) ? Math.round(parsedMaxBudget * 1.45) : null;

  const cleanSource = source && typeof source === 'string' && source.trim() ? source.trim() : null;
  const cleanTransport = transportPreference || 'recommend';
  const cleanJourneyType = journeyType || 'round_trip';
  const cleanIncludeIntercity = Boolean(includeIntercityInBudget);

  strictPlan.source = cleanSource;
  strictPlan.generationSource = 'procedural-fallback';
  strictPlan.transportPreference = cleanTransport;
  strictPlan.journeyType = cleanJourneyType;
  strictPlan.includeIntercityInBudget = cleanIncludeIntercity;
  const finalizedStrict = finalizeItinerary({
    itinerary: strictPlan.itinerary,
    summary: strictPlan.summary,
    destination: geoCenter.normalized,
    duration: strictPlan.duration,
    travelers,
    travelerCount: count,
    preferredTier: strictTier,
    weatherSnapshot
  });
  strictPlan.itinerary = finalizedStrict.itinerary;
  strictPlan.summary = finalizedStrict.summary;
  strictPlan.accommodationRecommendations = buildAccommodationRecommendations({
    destination: geoCenter.normalized,
    country: geoCenter.country,
    planType: 'strict',
    preferredTier: strictTier,
    estimatedCost: strictPlan.estimatedCost,
    travelerCount: count,
    travelers,
    duration: strictPlan.duration,
    currency: currCode,
    dateMode: params.dateMode || null,
    startDate: params.startDate || null,
    endDate: params.endDate || null,
    itinerary: strictPlan.itinerary
  });

  enhancedPlan.source = cleanSource;
  enhancedPlan.generationSource = 'procedural-fallback';
  enhancedPlan.transportPreference = cleanTransport;
  enhancedPlan.journeyType = cleanJourneyType;
  enhancedPlan.includeIntercityInBudget = cleanIncludeIntercity;
  const finalizedEnhanced = finalizeItinerary({
    itinerary: enhancedPlan.itinerary,
    summary: enhancedPlan.summary,
    destination: geoCenter.normalized,
    duration: enhancedPlan.duration,
    travelers,
    travelerCount: count,
    preferredTier: enhancedTier,
    weatherSnapshot
  });
  enhancedPlan.itinerary = finalizedEnhanced.itinerary;
  enhancedPlan.summary = finalizedEnhanced.summary;
  enhancedPlan.accommodationRecommendations = buildAccommodationRecommendations({
    destination: geoCenter.normalized,
    country: geoCenter.country,
    planType: 'enhanced',
    preferredTier: enhancedTier,
    estimatedCost: enhancedPlan.estimatedCost,
    travelerCount: count,
    travelers,
    duration: enhancedPlan.duration,
    currency: currCode,
    dateMode: params.dateMode || null,
    startDate: params.startDate || null,
    endDate: params.endDate || null,
    itinerary: enhancedPlan.itinerary
  });

  return {
    source: cleanSource,
    destination: geoCenter.normalized,
    country: geoCenter.country,
    coordinates: { lat: geoCenter.lat, lng: geoCenter.lng },
    transportPreference: cleanTransport,
    journeyType: cleanJourneyType,
    includeIntercityInBudget: cleanIncludeIntercity,
    duration: strictPlan.duration,
    budget: strictPlan.budget,
    travelers,
    travelerCount: count,
    interests: strictPlan.interests,
    currency: currCode,
    currencySymbol: currSym,
    maxBudget: parsedMaxBudget,
    generationSource: 'procedural-fallback',
    groundingUsed: false,
    sources: [],
    strictPlan,
    enhancedPlan,
    upgradeDetails: {
      totalExtra,
      extraPerPerson,
      percentageIncrease,
      extraOverUserBudget,
      indicativeTarget,
      serviceImprovements: enhancedAllocation?.serviceImprovements || [],
      perks: (Array.isArray(enhancedAllocation?.serviceImprovements) && enhancedAllocation.serviceImprovements.length > 0)
        ? enhancedAllocation.serviceImprovements
        : (enhancedTier === 'luxury'
          ? [
              '5-star luxury resort / heritage palace accommodation',
              'Dedicated private AC chauffeur vehicle for all excursions',
              'Fine dining chef tastings & VIP skip-the-line private tours',
              'Curated sunset experiences & priority concierge access'
            ]
          : [
              'Dedicated private AC cab transfers for all daily excursions',
              'Upgraded 3-4 star boutique resort / heritage room stay',
              'Exclusive chef-curated dinner & regional specialty tastings',
              'Premium skip-the-line activity entries & guided experience'
            ])
    },
    summary: strictPlan.summary,
    estimatedCost: strictPlan.estimatedCost,
    accommodationRecommendations: strictPlan.accommodationRecommendations,
    weatherSnapshot: weatherSnapshot || null,
    packingChecklist: generatePackingChecklist({
      destination: geoCenter.normalized,
      country: geoCenter.country,
      duration: strictPlan.duration,
      travelers,
      travelerCount: count,
      interests,
      weather: weatherSnapshot,
      itinerary: strictPlan.itinerary
    }),
    itinerary: strictPlan.itinerary
  };
}

/**
 * Primary AI Trip Generation Function
 * Priority 1: Groq High-Speed LLM Generation (Dual Strict & Enhanced Plans)
 * Priority 2: Built-in Procedural Fallback Engine
 */
async function generateTripPlan(params) {
  const {
    source = null,
    destination,
    duration = params.duration || params.days || 3,
    budget = 'moderate',
    travelers = 'solo',
    travelerCount = 1,
    interests = [],
    currency = 'INR',
    maxBudget = null,
    startDate = null,
    endDate = null,
    dateMode = null,
    travelMonth = null,
    transportPreference = 'recommend',
    journeyType = 'round_trip',
    includeIntercityInBudget = false
  } = params;

  const daysCount = Math.min(Math.max(parseInt(duration, 10) || 3, 1), 14);
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  let geo = normalizeDestination(destination);
  if (!geo.resolved && destination && String(destination).trim()) {
    try {
      const dynLoc = await resolveLocationAsync(destination, params.geocodeOptions || {});
      if (dynLoc && dynLoc.status === 'resolved') {
        geo = {
          normalized: dynLoc.normalized,
          displayInput: String(destination).trim(),
          lat: dynLoc.lat,
          lng: dynLoc.lng,
          country: dynLoc.country || 'India',
          currency: dynLoc.country === 'India' ? 'INR' : 'USD',
          weatherQuery: dynLoc.state ? `${dynLoc.normalized},${dynLoc.state},${dynLoc.country || ''}` : dynLoc.normalized,
          resolved: true
        };
      }
    } catch {
      // Leave geo.resolved = false (null coordinates) rather than fabricating India-center coordinates
    }
  }
  const isUSD = currency === 'USD';
  const currCode = isUSD ? 'USD' : 'INR';
  const currSym = isUSD ? '$' : '₹';
  const parsedMaxBudget = parseOptionalMaxBudget(maxBudget);
  const { strictTier, enhancedTier } = resolvePlanTiers(budget);

  const journeyResolution = await resolveJourneyBudgetContextAsync({
    source,
    destination: geo.normalized,
    travelerCount: count,
    duration: daysCount,
    preferredTier: strictTier,
    currency: currCode,
    maxBudget: parsedMaxBudget,
    transportPreference,
    journeyType,
    includeIntercityInBudget: Boolean(includeIntercityInBudget),
    selfArrangedJourneyCost: params.selfArrangedJourneyCost,
    confirmPrepaidZeroJourney: Boolean(params.confirmPrepaidZeroJourney),
    destinationCoordinates: geo,
    geocodeOptions: params.geocodeOptions || {}
  });

  if (!journeyResolution.feasible) {
    return {
      infeasible: true,
      journeyValidationFailed: Boolean(journeyResolution.journeyValidationFailed),
      errorType: journeyResolution.errorType || (journeyResolution.journeyValidationFailed ? 'transport_estimate_unavailable' : 'budget_infeasible'),
      candidates: journeyResolution.candidates || null,
      reason: journeyResolution.reason,
      minimumFeasibleCost: journeyResolution.minimumFeasibleCost,
      minimumDestinationFeasibleCost: journeyResolution.minimumDestinationFeasibleCost ?? null,
      reservedJourneyCost: journeyResolution.reservedJourneyCost ?? null,
      shortfall: journeyResolution.shortfall,
      maxBudget: parsedMaxBudget,
      currency: currCode,
      currencySymbol: currSym,
      preferredTier: strictTier,
      source: source && typeof source === 'string' && source.trim() ? source.trim() : null,
      destination: geo.normalized,
      transportPreference: journeyResolution.selectedTransportMode || transportPreference,
      journeyType: journeyType || 'round_trip',
      includeIntercityInBudget: Boolean(includeIntercityInBudget),
      transportEstimate: journeyResolution.transportEstimate,
      strictPlan: null,
      enhancedPlan: null,
      adjustmentSuggestions: journeyResolution.adjustmentSuggestions || []
    };
  }

  const effectiveTransportPreference = journeyResolution.selectedTransportMode || transportPreference || 'recommend';
  const effectiveDestMaxBudget = journeyResolution.availableDestinationBudget;

  const adaptiveAllocation = allocateAdaptiveBudget({
    preferredTier: strictTier,
    maxBudget: effectiveDestMaxBudget,
    travelerCount: count,
    duration: daysCount,
    currency: currCode
  });

  // Fetch weather before itinerary synthesis so weather context can guide outdoor/indoor choices
  const weatherSnapshot = await getDestinationWeather(geo.normalized, {
    dateMode,
    startDate,
    endDate,
    travelMonth,
    duration: daysCount
  });
  const packingChecklist = generatePackingChecklist({
    destination: geo.normalized,
    country: geo.country,
    duration: daysCount,
    travelers,
    interests,
    weather: weatherSnapshot
  });

  if (!adaptiveAllocation.feasible) {
    const reserved = journeyResolution.reservedJourneyCost || 0;
    const combinedMin = reserved + adaptiveAllocation.minimumFeasibleCost;
    const combinedShortfall = parsedMaxBudget ? Math.max(combinedMin - Math.round(parsedMaxBudget), 0) : adaptiveAllocation.shortfall;
    return {
      infeasible: true,
      reason: adaptiveAllocation.compromises[0] || `Maximum budget is below minimum feasible cost (${formatCost(combinedMin, currCode)}).`,
      minimumFeasibleCost: combinedMin,
      minimumDestinationFeasibleCost: adaptiveAllocation.minimumFeasibleCost,
      reservedJourneyCost: reserved,
      shortfall: combinedShortfall,
      maxBudget: parsedMaxBudget,
      currency: currCode,
      currencySymbol: currSym,
      preferredTier: strictTier,
      transportPreference: effectiveTransportPreference,
      transportEstimate: journeyResolution.transportEstimate,
      includeIntercityInBudget: Boolean(includeIntercityInBudget),
      strictPlan: null,
      enhancedPlan: null,
      weatherSnapshot,
      packingChecklist,
      adjustmentSuggestions: [
        `Increase maximum budget to at least ${formatCost(combinedMin, currCode)}.`,
        `Reduce trip duration below ${daysCount} day(s).`,
        `Reduce traveler count below ${count} traveler(s).`
      ]
    };
  }

  const dayWeatherSummary = Array.isArray(weatherSnapshot?.tripWeather) && weatherSnapshot.tripWeather.length > 0
    ? '\n  Day-Wise Weather:\n' + weatherSnapshot.tripWeather.map((d) =>
        `  * Day ${d.day} (${d.date}): ${d.minTemp !== null ? `${d.minTemp}°C–${d.maxTemp}°C` : 'N/A'}, ${d.condition}${d.pop !== null ? `, max precip ${d.pop}%` : ''} [${d.dataClassification === 'forecast' ? 'Forecast' : d.dataClassification === 'seasonal_estimate' ? 'Seasonal Estimate - treat as uncertain' : 'Unavailable'}]`
      ).join('\n')
    : '';

  const weatherContextLine =
    weatherSnapshot?.weatherType === 'undecided'
      ? '- Weather Context: Travel dates are undecided; do NOT assume current weather, snow, or rainfall applies. For season-dependent activities (e.g., snowshoeing), phrase them conditionally with warmer-season alternatives (e.g., meadow walks).'
      : weatherSnapshot?.weatherType === 'seasonal-month'
      ? `- Weather Context (Seasonal Estimate for ${weatherSnapshot.travelMonth || 'selected month'} — uncertain planning guidance): ${weatherSnapshot.seasonalSummary?.temp || weatherSnapshot.temp}, ${weatherSnapshot.seasonalSummary?.condition || weatherSnapshot.condition}.`
      : weatherSnapshot
      ? `- Weather Context (${weatherSnapshot.weatherType || 'estimate'}): ${weatherSnapshot.temp}, ${weatherSnapshot.condition}. ${weatherSnapshot.advisory || ''}${dayWeatherSummary}\n  (Prefer indoor alternatives on rainy/severe days without exceeding budget.)`
      : '';

  const ctx = {
    geo,
    duration: daysCount,
    budget: strictTier,
    strictTier,
    enhancedTier,
    travelers,
    count,
    interests: Array.isArray(interests) ? interests : [interests],
    currCode,
    currSym,
    parsedMaxBudget,
    effectiveDestMaxBudget,
    adaptiveAllocation,
    journeyContext: journeyResolution.journeyContext,
    transportEstimate: journeyResolution.transportEstimate,
    weatherSnapshot,
    packingChecklist,
    source: source && typeof source === 'string' && source.trim() ? source.trim() : null,
    transportPreference: effectiveTransportPreference,
    journeyType: journeyType || 'round_trip',
    includeIntercityInBudget: Boolean(includeIntercityInBudget),
    dateMode: dateMode || null,
    startDate: startDate || null,
    endDate: endDate || null
  };

  const tierDescriptions = {
    budget: 'budget (affordable stays like hostels/homestays, authentic street food/dhabas, public transit/shared autos)',
    moderate: 'moderate (3-4 star boutique hotels/havelis, regional cafes/bistros, private app cabs/scooters)',
    luxury: 'luxury (5-star resorts/heritage palaces, fine dining, private AC chauffeur vehicle)'
  };

  // Check if Groq API Key is available
  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const model = getGroqModel();
      console.log(`[AI Service] Generating dual-tier trip plan for ${geo.normalized} with Groq (${model})...`);

      const allocationBlock = parsedMaxBudget
        ? `- Target Maximum Budget Ceiling: ${currSym}${parsedMaxBudget} TOTAL (HARD CONSTRAINT: totalEstimatedCost MUST NOT exceed ${currSym}${parsedMaxBudget})
- Authoritative Expense Allocation: Stay ${currSym}${adaptiveAllocation.components.stay} (${adaptiveAllocation.effectiveChoices.stay}), Food ${currSym}${adaptiveAllocation.components.food} (${adaptiveAllocation.effectiveChoices.food}), Transport ${currSym}${adaptiveAllocation.components.transport} (${adaptiveAllocation.effectiveChoices.transport})
- Remaining Activity Allowance: ${currSym}${adaptiveAllocation.remainingActivityAllowance} TOTAL across all ${daysCount} days${adaptiveAllocation.remainingActivityAllowance === 0 ? ' (choose ONLY Free / zero-cost activities)' : ''}`
        : '';

      // STAGE 1: Generate Strict / Primary Plan
      console.log(`[Groq AI] Initiating Stage 1/2: Synthesizing ${strictTier} Plan for ${geo.normalized} (${daysCount} days)...`);
      const strictPrompt = `You are an elite travel curator. Synthesize a ${strictTier}-tier travel plan for:
- Destination: ${geo.normalized} (${geo.country})
- Duration: ${daysCount} days
- Budget Tier: ${tierDescriptions[strictTier]}
- Travelers: ${travelers} (${count} ${count === 1 ? 'traveler' : 'travelers'})
- Interests: ${ctx.interests.join(', ')}
- Target Currency: ${currCode} (symbol: ${currSym})
- Accommodation Context: ${adaptiveAllocation.effectiveChoices.stay} stay tier, ${currSym}${adaptiveAllocation.components.stay} total stay allocation across ${Math.max(daysCount - 1, 1)} night(s) and ${Math.ceil(count / 2)} room(s).
${weatherContextLine ? `${weatherContextLine}\n` : ''}${allocationBlock}

Strict Requirements:
1. Provide EXACTLY ${daysCount} day objects in "itinerary" array (Day 1 through Day ${daysCount}).
2. For each day, provide ONLY the concise theme/highlight as "title" (e.g. "Heritage Old Town Walk"). Do NOT include "Day 1:" prefix.
3. Each day MUST have EXACTLY 3 distinct activities: "Morning", "Afternoon", and "Evening".
4. Keep activity descriptions and tips concise (1-2 punchy sentences) so the JSON is compact.
5. All activities MUST be geographically coherent per day (group nearby sights in the same zone/region to avoid unnecessary cross-city travel), geographically accurate for ${geo.normalized} (e.g., never suggest beaches/sea-views in landlocked cities), and respect local religious/cultural dress & photography rules.
6. Sequence Morning, Afternoon, and Evening activities logically for the time of day (no sunset activities in Morning, no sunrise/early-morning tips in Evening), keep a reasonable sightseeing workload, avoid repeating generic activities, and ensure each day title accurately reflects that day's scheduled activities.
7. Choose weather-appropriate activities and destination-appropriate local transportation; respect your effective service tiers and remaining activity allowance; do NOT invent unverified hotels, confirmed fares, opening hours, guaranteed events, exclusive darshan lounges, or private temple access.
8. Do NOT list ordinary daily meals or ordinary local transport (autos/cabs/buses) as separately priced activities—daily food and transport allowances are already budgeted separately.
9. Optionally include "accommodationAreas" (up to 3 neighborhoods/zones matching the ${adaptiveAllocation.effectiveChoices.stay} stay tier with "areaName", "suitability", "advantages" array — never invent hotel names, prices, or star ratings).
10. Output raw JSON only matching this schema:
{
  "summary": "2 sentence overview",
  "itinerary": [
    {
      "day": 1,
      "title": "Concise Highlight",
      "theme": "Day Theme",
      "activities": [
        {
          "time": "Morning",
          "title": "Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '10' : '250'}",
          "tips": "Practical tip"
        },
        {
          "time": "Afternoon",
          "title": "Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '15' : '400'}",
          "tips": "Practical tip"
        },
        {
          "time": "Evening",
          "title": "Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '12' : '300'}",
          "tips": "Practical tip"
        }
      ]
    }
  ]
}`;

      let strictParsed = null;
      let strictSource = 'procedural-fallback';
      try {
        const strictResponse = await callGroqChat({
          messages: [
            { role: 'system', content: 'You are an elite travel curator. Always output strictly valid JSON.' },
            { role: 'user', content: strictPrompt }
          ],
          temperature: 0.3,
          maxTokens: 3200
        });

        if (!strictResponse.parsed?.itinerary || !Array.isArray(strictResponse.parsed.itinerary) || strictResponse.parsed.itinerary.length !== daysCount) {
          throw new Error(`Stage 1 strictPlan generated ${strictResponse.parsed?.itinerary?.length || 0} days, expected ${daysCount}`);
        }
        console.log(`[Groq AI] Stage 1/2 complete. Strict plan generated successfully (${strictResponse.parsed.itinerary.length} days).`);
        strictParsed = strictResponse.parsed;
        strictSource = 'groq-standard';
      } catch (strictErr) {
        logAIError('Groq', getGroqModel(), strictErr);
        console.warn(`[Groq AI] Stage 1/2 strict plan failed (${strictErr.message}). Falling back for strict plan only.`);
      }

      let primaryValidated = null;
      if (strictParsed) {
        primaryValidated = validateAndOptimizeBudget({
          plan: strictParsed,
          tier: strictTier,
          maxBudget: parsedMaxBudget,
          travelerCount: count,
          duration: daysCount,
          currency: currCode,
          allocation: adaptiveAllocation,
          preferredTier: strictTier
        });
        if (parsedMaxBudget && primaryValidated?.max > parsedMaxBudget) {
          console.warn(`[AI Service] Strict AI plan total (${primaryValidated.max}) exceeded maxBudget (${parsedMaxBudget}). Engaging procedural fallback for strict plan...`);
          strictParsed = null;
          strictSource = 'procedural-fallback';
        }
      }

      if (!strictParsed) {
        const strictFallback = synthesizeItinerary({
          ...params,
          transportPreference: effectiveTransportPreference,
          adaptiveAllocation,
          journeyContext: journeyResolution.journeyContext,
          weatherSnapshot,
          packingChecklist
        });
        if (parsedMaxBudget && strictFallback?.strictPlan?.estimatedCost?.max > parsedMaxBudget) {
          return {
            constructionFailed: true,
            infeasible: false,
            reason: `Unable to construct a compliant itinerary within ${currSym}${parsedMaxBudget} despite budget-constrained optimization.`,
            maxBudget: parsedMaxBudget,
            currency: currCode,
            currencySymbol: currSym,
            strictPlan: null,
            enhancedPlan: null,
            weatherSnapshot,
            packingChecklist
          };
        }
        strictParsed = strictFallback.strictPlan;
        primaryValidated = strictFallback.strictPlan?.estimatedCost || primaryValidated;
        strictSource = 'procedural-fallback';
      }

      const preEnhancedAllocation = allocateSelectiveEnhancedBudget({
        primaryAllocation: adaptiveAllocation,
        primaryTotal: primaryValidated?.destinationEstimatedTotal ?? primaryValidated?.max ?? null,
        travelerCount: count,
        duration: daysCount,
        currency: currCode
      });
      if (!preEnhancedAllocation?.components || !Number.isFinite(preEnhancedAllocation.components.stay)) {
        throw new Error('Enhanced allocation is missing required components.stay');
      }
      ctx.enhancedAllocation = preEnhancedAllocation;

      // STAGE 2: Generate Selective Enhanced Plan
      const isDoubleLuxury = strictTier === 'luxury' && enhancedTier === 'luxury';
      const indicativeTarget = preEnhancedAllocation.indicativeTarget || (parsedMaxBudget ? Math.round(parsedMaxBudget * 1.45) : null);
      console.log(`[Groq AI] Initiating Stage 2/2: Synthesizing Selective Enhanced Plan for ${geo.normalized} (${daysCount} days)...`);
      const enhancedPrompt = `You are a selective luxury & comfort travel curator. Synthesize a practical, selectively upgraded travel plan for:
- Destination: ${geo.normalized} (${geo.country})
- Duration: ${daysCount} days
- Selected Service Levels: Accommodation: ${preEnhancedAllocation.effectiveChoices.stay}; Food: ${preEnhancedAllocation.effectiveChoices.food}; Transport: ${preEnhancedAllocation.effectiveChoices.transport}
- Target Activity Allowance: ~${currSym}${preEnhancedAllocation.enhancedActivityAllowance} TOTAL across all ${daysCount} days (keep activity costs realistic and near this allowance; do NOT add ultra-expensive helicopter/yacht/VIP packages)
- Travelers: ${travelers} (${count} ${count === 1 ? 'traveler' : 'travelers'})
- Interests: ${ctx.interests.join(', ')}
- Target Currency: ${currCode} (symbol: ${currSym})
- Accommodation Context: ${preEnhancedAllocation.effectiveChoices.stay} stay tier, ${currSym}${preEnhancedAllocation.components.stay} total stay allocation across ${Math.max(daysCount - 1, 1)} night(s) and ${Math.ceil(count / 2)} room(s).
${indicativeTarget ? `- Indicative Upgrade Budget Reference (soft target ~25-50% above primary, not a strict cap): ~${currSym}${indicativeTarget}` : ''}

Strict Requirements:
1. Provide EXACTLY ${daysCount} day objects in "itinerary" array (Day 1 through Day ${daysCount}).
2. For each day, provide ONLY the concise theme/highlight as "title" (e.g. "Private Sunrise Sail & Heritage Walk"). Do NOT include "Day 1:" prefix.
3. Each day MUST have EXACTLY 3 distinct upgraded activities: "Morning", "Afternoon", and "Evening".${isDoubleLuxury ? ' Choose genuinely premium, realistic experiences that elevate the standard luxury plan.' : ''}
4. Keep activity descriptions and tips concise (1-2 punchy sentences) so the JSON is compact.
5. All activities MUST be geographically coherent per day (group nearby sights in the same zone/region), geographically accurate for ${geo.normalized}, and respect local religious/cultural norms. Sequence Morning, Afternoon, and Evening activities logically, avoid repeating generic fillers, ensure day titles match scheduled activities, and use destination-appropriate transport. Do NOT invent unverified hotels, confirmed fares, opening hours, guaranteed events, private temple access, or exclusive darshan lounges.
6. Do NOT list ordinary daily meals or ordinary local transport as separately priced activities—daily food and transport allowances are already budgeted separately.
7. Optionally include "accommodationAreas" (up to 3 neighborhoods/zones matching the ${preEnhancedAllocation.effectiveChoices.stay} stay tier with "areaName", "suitability", "advantages" array — never invent hotel names, prices, or star ratings).
8. Output raw JSON only matching this schema:
{
  "summary": "2 sentence upgraded overview",
  "itinerary": [
    {
      "day": 1,
      "title": "Upgraded Highlight",
      "theme": "Day Theme",
      "activities": [
        {
          "time": "Morning",
          "title": "VIP Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '35' : '900'}",
          "tips": "Practical tip"
        },
        {
          "time": "Afternoon",
          "title": "VIP Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '50' : '1500'}",
          "tips": "Practical tip"
        },
        {
          "time": "Evening",
          "title": "VIP Landmark Name",
          "description": "Concise engaging description",
          "location": "Specific location or area",
          "estimatedCost": "${currSym}${isUSD ? '45' : '1200'}",
          "tips": "Practical tip"
        }
      ]
    }
  ],
  "upgradePerks": [
    "Dedicated private AC cab transfers for all daily excursions",
    "Upgraded boutique resort / heritage room stay",
    "Exclusive chef-curated dinner & regional specialty tastings",
    "Premium skip-the-line activity entries & guided experience"
  ]
}`;

      let enhancedParsed = null;
      let enhancedSource = 'procedural-fallback';
      try {
        const enhancedResponse = await callGroqChat({
          messages: [
            { role: 'system', content: 'You are an elite travel curator. Always output strictly valid JSON.' },
            { role: 'user', content: enhancedPrompt }
          ],
          temperature: 0.3,
          maxTokens: 3200
        });

        if (!enhancedResponse.parsed?.itinerary || !Array.isArray(enhancedResponse.parsed.itinerary) || enhancedResponse.parsed.itinerary.length !== daysCount) {
          throw new Error(`Stage 2 enhancedPlan generated ${enhancedResponse.parsed?.itinerary?.length || 0} days, expected ${daysCount}`);
        }
        console.log(`[Groq AI] Stage 2/2 complete. Enhanced plan generated successfully (${enhancedResponse.parsed.itinerary.length} days).`);
        enhancedParsed = enhancedResponse.parsed;
        enhancedSource = 'groq-standard';
      } catch (enhErr) {
        logAIError('Groq', getGroqModel(), enhErr);
        console.warn(`[Groq AI] Stage 2/2 enhanced plan failed (${enhErr.message}). Preserving strict plan and engaging procedural fallback for enhanced plan only.`);
        const enhFallback = synthesizeItinerary({
          ...params,
          transportPreference: effectiveTransportPreference,
          adaptiveAllocation,
          journeyContext: journeyResolution.journeyContext,
          weatherSnapshot,
          packingChecklist
        });
        enhancedParsed = enhFallback.enhancedPlan;
        enhancedSource = 'procedural-fallback';
      }

      if (strictSource === 'procedural-fallback' && enhancedSource === 'procedural-fallback') {
        throw new Error('Both Groq AI stages failed; falling through to full procedural fallback');
      }

      // Combine stages into canonical dual-plan payload
      const combinedPlan = {
        destination: geo.normalized,
        country: geo.country,
        currency: currCode,
        currencySymbol: currSym,
        duration: daysCount,
        budget: strictTier,
        travelers,
        travelerCount: count,
        interests: ctx.interests,
        maxBudget: parsedMaxBudget,
        strictPlan: {
          planType: 'strict',
          generationSource: strictSource,
          destination: geo.normalized,
          duration: daysCount,
          budget: strictTier,
          travelers,
          travelerCount: count,
          interests: ctx.interests,
          summary: strictParsed.summary || `A curated ${strictTier} exploration of ${geo.normalized}.`,
          accommodationAreas: Array.isArray(strictParsed.accommodationAreas) ? strictParsed.accommodationAreas : null,
          itinerary: strictParsed.itinerary
        },
        enhancedPlan: {
          planType: 'enhanced',
          generationSource: enhancedSource,
          destination: geo.normalized,
          duration: daysCount,
          budget: enhancedTier,
          travelers,
          travelerCount: count,
          interests: ctx.interests,
          summary: enhancedParsed.summary || `An upgraded ${enhancedTier} experience of ${geo.normalized}.`,
          accommodationAreas: Array.isArray(enhancedParsed.accommodationAreas) ? enhancedParsed.accommodationAreas : null,
          itinerary: enhancedParsed.itinerary
        },
        upgradeDetails: {
          perks: Array.isArray(enhancedParsed.upgradePerks) && enhancedParsed.upgradePerks.length > 0
            ? enhancedParsed.upgradePerks
            : [
                'Dedicated private AC cab transfers for all daily excursions',
                'Upgraded boutique resort / heritage room stay',
                'Exclusive chef-curated dinner & regional specialty tastings',
                'Premium skip-the-line activity entries & guided experience'
              ]
        }
      };

      const parsedPlan = parseAndValidateAIResponse(combinedPlan, ctx);
      if (parsedPlan) {
        parsedPlan.strictPlan.generationSource = strictSource;
        parsedPlan.enhancedPlan.generationSource = enhancedSource;
        parsedPlan.generationSource = (strictSource === 'groq-standard' && enhancedSource === 'groq-standard')
          ? 'groq-standard'
          : 'groq-partial-fallback';
        parsedPlan.transportEstimate = journeyResolution.transportEstimate;
        console.log(`[AI Service] Successfully synthesized ${daysCount}-day itinerary for ${geo.normalized} (strict=${strictSource}, enhanced=${enhancedSource}).`);
        console.log(`[AI Service] Final generation source: ${parsedPlan.generationSource}`);
        return parsedPlan;
      }
    } catch (err) {
      logAIError('Groq', getGroqModel(), err);
      console.warn(`[Groq AI] Schema validation: failed or AI pipeline error (${err.message}).`);
      console.warn('[AI Service] Engaging procedural fallback engine...');
    }
  } else {
    console.warn('[AI Service] GROQ_API_KEY is not configured in environment. Using procedural fallback engine.');
  }

  // Fallback: Built-in Procedural Dual Synthesis Engine
  console.log(`[AI Service] Using Procedural Synthesis Fallback Engine for ${destination}`);
  const proceduralResult = synthesizeItinerary({
    ...params,
    transportPreference: effectiveTransportPreference,
    adaptiveAllocation,
    journeyContext: journeyResolution.journeyContext
  });
  proceduralResult.transportEstimate = journeyResolution.transportEstimate;
  if (parsedMaxBudget && proceduralResult.strictPlan?.estimatedCost?.max > parsedMaxBudget) {
    return {
      constructionFailed: true,
      infeasible: false,
      reason: `Unable to construct a compliant ${daysCount}-day itinerary within ${currSym}${parsedMaxBudget} despite budget-constrained optimization.`,
      maxBudget: parsedMaxBudget,
      currency: currCode,
      currencySymbol: currSym,
      strictPlan: null,
      enhancedPlan: null,
      weatherSnapshot,
      packingChecklist
    };
  }
  proceduralResult.weatherSnapshot = weatherSnapshot;
  proceduralResult.packingChecklist = generatePackingChecklist({
    destination: geo.normalized,
    country: geo.country,
    duration: daysCount,
    travelers,
    interests: ctx.interests,
    weather: weatherSnapshot,
    itinerary: proceduralResult.strictPlan?.itinerary
  });
  proceduralResult.generationSource = 'procedural-fallback';
  proceduralResult.groundingUsed = false;
  proceduralResult.sources = [];
  console.log(`[AI Service] Final generation source: procedural-fallback`);
  return proceduralResult;
}

/**
 * Provider-neutral response validator & budget optimizer
 * Validates itinerary structure, checks day counts, attaches coordinates,
 * and runs independent mathematical budget validation.
 */
function parseAndValidateAIResponse(responseOrParsed, ctx) {
  let parsed;

  if (typeof responseOrParsed === 'string') {
    parsed = safeParseJSON(responseOrParsed);
  } else if (responseOrParsed && typeof responseOrParsed === 'object') {
    // If response object has .text property (legacy SDK object)
    if (responseOrParsed.text && typeof responseOrParsed.text === 'string') {
      parsed = safeParseJSON(responseOrParsed.text);
    } else {
      parsed = responseOrParsed;
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI response is missing required strictPlan or enhancedPlan object');
  }

  // Handle root wrappers (e.g. { tripPlan: { strictPlan, ... } } or { plan: { ... } })
  if (!parsed.strictPlan && !parsed.strict_plan) {
    for (const wrapperKey of ['tripPlan', 'travelPlan', 'plan', 'trip', 'data', 'itineraryPlan']) {
      if (parsed[wrapperKey] && typeof parsed[wrapperKey] === 'object' && (parsed[wrapperKey].strictPlan || parsed[wrapperKey].strict_plan)) {
        parsed = parsed[wrapperKey];
        break;
      }
    }
  }

  // Support snake_case keys if model produced snake_case
  if (!parsed.strictPlan && parsed.strict_plan) {
    parsed.strictPlan = parsed.strict_plan;
  }
  if (!parsed.enhancedPlan && parsed.enhanced_plan) {
    parsed.enhancedPlan = parsed.enhanced_plan;
  }

  if (!parsed.strictPlan || !parsed.enhancedPlan) {
    throw new Error('AI response is missing required strictPlan or enhancedPlan object');
  }

  // If plans were returned directly as day arrays, wrap into an object with itinerary property
  if (Array.isArray(parsed.strictPlan)) {
    parsed.strictPlan = { itinerary: parsed.strictPlan };
  }
  if (Array.isArray(parsed.enhancedPlan)) {
    parsed.enhancedPlan = { itinerary: parsed.enhancedPlan };
  }

  // Normalize alternative itinerary keys (e.g. days or schedule)
  ['strictPlan', 'enhancedPlan'].forEach((planKey) => {
    if (parsed[planKey] && !parsed[planKey].itinerary) {
      parsed[planKey].itinerary = parsed[planKey].days || parsed[planKey].schedule || parsed[planKey].dailyItinerary || null;
    }
  });

  if (!Array.isArray(parsed.strictPlan.itinerary) || !Array.isArray(parsed.enhancedPlan.itinerary)) {
    throw new Error('AI response itinerary must be an array for both strict and enhanced plans');
  }

  // Validate that the requested number of days was generated
  if (parsed.strictPlan.itinerary.length !== ctx.duration) {
    throw new Error(`AI generated ${parsed.strictPlan.itinerary.length} days in strictPlan, but requested ${ctx.duration} days`);
  }
  if (parsed.enhancedPlan.itinerary.length !== ctx.duration) {
    throw new Error(`AI generated ${parsed.enhancedPlan.itinerary.length} days in enhancedPlan, but requested ${ctx.duration} days`);
  }

  // Validate activities structure, clean titles, and attach geocoding coordinates
  ['strictPlan', 'enhancedPlan'].forEach((planKey) => {
    parsed[planKey].itinerary = parsed[planKey].itinerary.map((d, dayIdx) => {
      const cleanDayTitle = d.title
        ? d.title.replace(/^Day\s*\d+\s*:\s*/i, '').trim()
        : (d.theme || `Day ${dayIdx + 1}`);

      if (!Array.isArray(d.activities) || d.activities.length === 0) {
        throw new Error(`Day ${dayIdx + 1} of ${planKey} has no activities`);
      }

      const activities = d.activities.map((act) => {
        if (!act.title || !act.time || !act.description) {
          throw new Error(`Activity in Day ${dayIdx + 1} of ${planKey} is missing required title, time, or description`);
        }

        const coords = getActivityCoordinates(ctx.geo, dayIdx + 1, act.time);

        return {
          time: act.time,
          title: act.title,
          description: act.description,
          location: act.location || ctx.geo.normalized,
          estimatedCost: act.estimatedCost || 'Free',
          tips: act.tips || '',
          coordinates: coords
        };
      });

      return {
        day: dayIdx + 1,
        title: cleanDayTitle,
        theme: d.theme || cleanDayTitle,
        activities
      };
    });
  });

  console.log('[Groq AI] Schema validation: passed (both strictPlan and enhancedPlan verified).');

  const { strictTier, enhancedTier } = resolvePlanTiers(ctx.budget);
  const parsedMaxBudget = parseOptionalMaxBudget(
    ctx.parsedMaxBudget !== undefined ? ctx.parsedMaxBudget : parsed.maxBudget
  );

  parsed.strictPlan.planType = 'strict';
  parsed.strictPlan.source = ctx.source || null;
  parsed.strictPlan.destination = ctx.geo.normalized;
  parsed.strictPlan.duration = ctx.duration;
  parsed.strictPlan.budget = strictTier;
  parsed.strictPlan.travelers = ctx.travelers;
  parsed.strictPlan.travelerCount = ctx.count;
  parsed.strictPlan.transportPreference = ctx.transportPreference || 'recommend';
  parsed.strictPlan.journeyType = ctx.journeyType || 'round_trip';
  parsed.strictPlan.includeIntercityInBudget = Boolean(ctx.includeIntercityInBudget);

  parsed.enhancedPlan.planType = 'enhanced';
  parsed.enhancedPlan.source = ctx.source || null;
  parsed.enhancedPlan.destination = ctx.geo.normalized;
  parsed.enhancedPlan.duration = ctx.duration;
  parsed.enhancedPlan.budget = enhancedTier;
  parsed.enhancedPlan.travelers = ctx.travelers;
  parsed.enhancedPlan.travelerCount = ctx.count;
  parsed.enhancedPlan.transportPreference = ctx.transportPreference || 'recommend';
  parsed.enhancedPlan.journeyType = ctx.journeyType || 'round_trip';
  parsed.enhancedPlan.includeIntercityInBudget = Boolean(ctx.includeIntercityInBudget);

  // Execute independent budget validation on Strict Plan using destination maxBudget + journeyContext
  const validatedStrictCost = validateAndOptimizeBudget({
    plan: parsed.strictPlan,
    tier: strictTier,
    maxBudget: ctx.effectiveDestMaxBudget !== undefined ? ctx.effectiveDestMaxBudget : parsedMaxBudget,
    travelerCount: ctx.count,
    duration: ctx.duration,
    currency: ctx.currCode,
    allocation: ctx.adaptiveAllocation || null,
    preferredTier: strictTier,
    journeyContext: ctx.journeyContext || null
  });
  parsed.strictPlan.estimatedCost = validatedStrictCost;
  const finalizedStrictAI = finalizeItinerary({
    itinerary: parsed.strictPlan.itinerary,
    summary: parsed.strictPlan.summary,
    destination: ctx.geo.normalized,
    duration: ctx.duration,
    travelers: ctx.travelers,
    travelerCount: ctx.count,
    preferredTier: strictTier,
    weatherSnapshot: ctx.weatherSnapshot
  });
  parsed.strictPlan.itinerary = finalizedStrictAI.itinerary;
  parsed.strictPlan.summary = finalizedStrictAI.summary;
  parsed.strictPlan.accommodationRecommendations = buildAccommodationRecommendations({
    destination: ctx.geo.normalized,
    country: ctx.geo.country,
    planType: 'strict',
    preferredTier: strictTier,
    estimatedCost: validatedStrictCost,
    travelerCount: ctx.count,
    travelers: ctx.travelers,
    duration: ctx.duration,
    currency: ctx.currCode,
    dateMode: ctx.dateMode || null,
    startDate: ctx.startDate || null,
    endDate: ctx.endDate || null,
    itinerary: parsed.strictPlan.itinerary,
    aiAccommodationAreas: parsed.strictPlan.accommodationAreas || null
  });
  delete parsed.strictPlan.accommodationAreas;

  // Execute independent budget validation on Enhanced Plan as an optional upgraded experience (no hard ceiling)
  const enhancedAllocation = ctx.enhancedAllocation || allocateSelectiveEnhancedBudget({
    primaryAllocation: ctx.adaptiveAllocation || null,
    primaryTotal: validatedStrictCost?.destinationEstimatedTotal ?? validatedStrictCost?.max ?? null,
    travelerCount: ctx.count,
    duration: ctx.duration,
    currency: ctx.currCode
  });
  const validatedEnhancedCost = validateAndOptimizeBudget({
    plan: parsed.enhancedPlan,
    tier: enhancedTier,
    maxBudget: null,
    travelerCount: ctx.count,
    duration: ctx.duration,
    currency: ctx.currCode,
    allocation: enhancedAllocation,
    preferredTier: enhancedTier,
    journeyContext: ctx.journeyContext || null
  });
  parsed.enhancedPlan.estimatedCost = validatedEnhancedCost;
  const finalizedEnhancedAI = finalizeItinerary({
    itinerary: parsed.enhancedPlan.itinerary,
    summary: parsed.enhancedPlan.summary,
    destination: ctx.geo.normalized,
    duration: ctx.duration,
    travelers: ctx.travelers,
    travelerCount: ctx.count,
    preferredTier: enhancedTier,
    weatherSnapshot: ctx.weatherSnapshot
  });
  parsed.enhancedPlan.itinerary = finalizedEnhancedAI.itinerary;
  parsed.enhancedPlan.summary = finalizedEnhancedAI.summary;
  parsed.enhancedPlan.accommodationRecommendations = buildAccommodationRecommendations({
    destination: ctx.geo.normalized,
    country: ctx.geo.country,
    planType: 'enhanced',
    preferredTier: enhancedTier,
    estimatedCost: validatedEnhancedCost,
    travelerCount: ctx.count,
    travelers: ctx.travelers,
    duration: ctx.duration,
    currency: ctx.currCode,
    dateMode: ctx.dateMode || null,
    startDate: ctx.startDate || null,
    endDate: ctx.endDate || null,
    itinerary: parsed.enhancedPlan.itinerary,
    aiAccommodationAreas: parsed.enhancedPlan.accommodationAreas || null
  });
  delete parsed.enhancedPlan.accommodationAreas;

  const strictMax = validatedStrictCost?.max;
  const enhancedMax = validatedEnhancedCost?.max;
  const bothValid = Number.isFinite(strictMax) && Number.isFinite(enhancedMax);
  const totalExtra = bothValid ? Math.max(enhancedMax - strictMax, 0) : null;
  const extraPerPerson = totalExtra !== null && ctx.count > 0 ? Math.round(totalExtra / ctx.count) : null;
  const percentageIncrease = bothValid && strictMax > 0 ? Math.round(((enhancedMax - strictMax) / strictMax) * 100) : null;
  const extraOverUserBudget = Number.isFinite(enhancedMax) && Number.isFinite(parsedMaxBudget)
    ? Math.max(enhancedMax - parsedMaxBudget, 0)
    : null;
  const indicativeTarget = Number.isFinite(parsedMaxBudget) ? Math.round(parsedMaxBudget * 1.45) : null;

  parsed.upgradeDetails = {
    totalExtra,
    extraPerPerson,
    percentageIncrease,
    extraOverUserBudget,
    indicativeTarget,
    serviceImprovements: enhancedAllocation?.serviceImprovements || parsed.upgradeDetails?.perks || [],
    perks: parsed.upgradeDetails?.perks || (enhancedTier === 'luxury'
      ? [
          '5-star luxury resort / heritage palace accommodation',
          'Dedicated private AC chauffeur vehicle for all excursions',
          'Fine dining chef tastings & VIP skip-the-line private tours',
          'Curated sunset experiences & priority concierge access'
        ]
      : [
          'Dedicated private AC cab transfers for all daily excursions',
          'Upgraded 3-4 star boutique resort / heritage room stay',
          'Exclusive chef-curated dinner & regional specialty tastings',
          'Premium skip-the-line activity entries & guided experience'
        ])
  };

  parsed.source = ctx.source || null;
  parsed.destination = ctx.geo.normalized;
  parsed.country = ctx.geo.country;
  parsed.coordinates = { lat: ctx.geo.lat, lng: ctx.geo.lng };
  parsed.transportPreference = ctx.transportPreference || 'recommend';
  parsed.journeyType = ctx.journeyType || 'round_trip';
  parsed.includeIntercityInBudget = Boolean(ctx.includeIntercityInBudget);
  parsed.duration = ctx.duration;
  parsed.budget = strictTier;
  parsed.travelers = ctx.travelers;
  parsed.travelerCount = ctx.count;
  parsed.currency = ctx.currCode;
  parsed.currencySymbol = ctx.currSym;
  parsed.maxBudget = parsedMaxBudget;
  parsed.generationSource = 'groq-standard';
  parsed.groundingUsed = false;
  parsed.sources = [];
  parsed.weatherSnapshot = ctx.weatherSnapshot;
  parsed.packingChecklist = generatePackingChecklist({
    destination: ctx.geo.normalized,
    country: ctx.geo.country,
    duration: ctx.duration,
    travelers: ctx.travelers,
    travelerCount: ctx.count,
    interests: ctx.interests,
    weather: ctx.weatherSnapshot,
    itinerary: parsed.strictPlan.itinerary
  });
  parsed.summary = parsed.strictPlan.summary;
  parsed.estimatedCost = parsed.strictPlan.estimatedCost;
  parsed.accommodationRecommendations = parsed.strictPlan.accommodationRecommendations;
  parsed.itinerary = parsed.strictPlan.itinerary;

  return parsed;
}

// Backward-compatible alias for existing tests or imports
const parseAndValidateGeminiResponse = parseAndValidateAIResponse;

/**
 * Conversational Refinement Engine ("Refine My Trip")
 * Modifies an existing itinerary based on user natural language instruction
 * using Groq with procedural fallback, preserving effective tier, currency,
 * traveler count, duration, and maxBudget unless explicitly changed.
 */
async function refineTripPlan({ existingItinerary, instruction, destination, currency = null, maxBudget = null, existingChecklist = null, weatherSnapshot = null, journeyContext = null }) {
  const safeExisting = existingItinerary && typeof existingItinerary === 'object' ? existingItinerary : {};
  const geo = normalizeDestination(destination || safeExisting.destination);
  const rawCurrency = currency || safeExisting.estimatedCost?.currency || 'INR';
  const currCode = rawCurrency === 'USD' ? 'USD' : 'INR';
  const currSym = currCode === 'USD' ? '$' : '₹';

  const rawTier = String(safeExisting.budget || 'moderate').trim().toLowerCase();
  let effectiveTier = ['budget', 'moderate', 'luxury'].includes(rawTier) ? rawTier : 'moderate';

  // Honor explicit user tier-switch requests while preserving original tier otherwise
  if (/\b(switch|change|downgrade|move)\s+(?:to|into)\s+(budget|cheap)\b/i.test(instruction || '')) {
    effectiveTier = 'budget';
  } else if (/\b(switch|change|upgrade|move)\s+(?:to|into)\s+luxury\b/i.test(instruction || '')) {
    effectiveTier = 'luxury';
  } else if (/\b(switch|change|upgrade|downgrade|move)\s+(?:to|into)\s+moderate\b/i.test(instruction || '')) {
    effectiveTier = 'moderate';
  }

  const effectiveTravelerCount = Math.max(parseInt(safeExisting.travelerCount, 10) || 1, 1);
  const effectiveDuration = Math.max(
    parseInt(safeExisting.duration, 10) || (Array.isArray(safeExisting.itinerary) ? safeExisting.itinerary.length : 3) || 3,
    1
  );
  const effectiveMaxBudget = parseOptionalMaxBudget(
    maxBudget !== null && maxBudget !== undefined ? maxBudget : safeExisting.maxBudget
  );

  const effectiveJourneyContext = journeyContext || (safeExisting.includeIntercityInBudget && Number.isFinite(Number(safeExisting.estimatedCost?.reservedJourneyCost))
    ? {
        includeIntercityInBudget: true,
        originalMaxBudget: effectiveMaxBudget,
        reservedJourneyCost: Number(safeExisting.estimatedCost.reservedJourneyCost),
        journeyEstimatedMin: safeExisting.estimatedCost?.journeyEstimateRange?.min ?? Number(safeExisting.estimatedCost.reservedJourneyCost),
        journeyEstimatedMax: safeExisting.estimatedCost?.journeyEstimateRange?.max ?? Number(safeExisting.estimatedCost.reservedJourneyCost),
        journeyReferenceEstimate: safeExisting.estimatedCost?.journeyEstimateRange?.reference ?? Number(safeExisting.estimatedCost.reservedJourneyCost),
        journeyEstimateRange: safeExisting.estimatedCost?.journeyEstimateRange || null,
        transportPreference: safeExisting.transportPreference || 'recommend',
        journeyType: safeExisting.journeyType || 'round_trip',
        source: safeExisting.source || null
      }
    : null);
  const effectiveDestMaxBudget = effectiveJourneyContext?.includeIntercityInBudget && Number.isFinite(effectiveMaxBudget)
    ? Math.max(effectiveMaxBudget - (effectiveJourneyContext.reservedJourneyCost || 0), 0)
    : effectiveMaxBudget;
  const effectiveAllocation = effectiveDestMaxBudget
    ? allocateAdaptiveBudget({
        preferredTier: effectiveTier,
        maxBudget: effectiveDestMaxBudget,
        travelerCount: effectiveTravelerCount,
        duration: effectiveDuration,
        currency: currCode
      })
    : null;

  if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim() !== '') {
    try {
      const model = getGroqModel();
      console.log(`[Refinement] Refining ${effectiveTier} itinerary for ${geo.normalized} via Groq (${model})...`);

      const prompt = `You are an expert travel itinerary editor.
Current ${effectiveTier}-tier Itinerary for ${geo.normalized} (${effectiveTravelerCount} traveler(s), ${effectiveDuration} days, currency ${currCode}):
${JSON.stringify(safeExisting.itinerary || [])}

User Refinement Request: "${instruction}"

Instructions:
1. Update the itinerary based ONLY on the user's request (e.g. swap activity, change pace, make kid-friendly, add adventure, optimize budget).
2. Keep the same day structure and Morning/Afternoon/Evening slots, geographically coherent per day for ${geo.normalized}, time-slot appropriate (no sunset in morning, no sunrise in evening), no repetitive fillers, and do not invent unverified hotels, fares, opening hours, or exclusive access.
3. Do NOT list ordinary daily meals or ordinary local transport as separately priced activities.
4. Keep clean titles without "Day 1:" or "Morning:" prefixes, and ensure each day title matches its scheduled activities.
5. Output valid, raw JSON only matching this schema:
{
  "itinerary": [
    {
      "day": 1,
      "title": "Day Highlight / Theme",
      "theme": "Day Theme",
      "activities": [
        {
          "time": "Morning",
          "title": "Activity Name",
          "description": "Engaging description",
          "location": "Location",
          "estimatedCost": "${currSym}300",
          "tips": "Tip"
        }
      ]
    }
  ],
  "refinementSummary": "1 sentence describing what was modified"
}`;

      const aiResponse = await callGroqChat({
        messages: [
          { role: 'system', content: 'You are an expert travel editor. Always output strictly valid JSON.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        maxTokens: 4096
      });

      const parsed = aiResponse.parsed;

      if (parsed && Array.isArray(parsed.itinerary) && parsed.itinerary.length > 0) {
        parsed.itinerary = parsed.itinerary.map((d, dayIdx) => {
          const cleanDayTitle = d.title
            ? d.title.replace(/^Day\s*\d+\s*:\s*/i, '').trim()
            : (d.theme || `Day ${dayIdx + 1}`);
          const activities = Array.isArray(d.activities)
            ? d.activities.map((act) => ({
                ...act,
                location: act.location || geo.normalized,
                estimatedCost: act.estimatedCost || 'Free',
                tips: act.tips || '',
                coordinates: getActivityCoordinates(geo, dayIdx + 1, act.time)
              }))
            : [];
          return {
            day: dayIdx + 1,
            title: cleanDayTitle,
            theme: d.theme || cleanDayTitle,
            activities
          };
        });

        // Revalidate budget independently preserving effective tier, travelers, duration, and maxBudget
        const updatedCost = validateAndOptimizeBudget({
          plan: { itinerary: parsed.itinerary },
          tier: effectiveTier,
          maxBudget: effectiveDestMaxBudget,
          travelerCount: effectiveTravelerCount,
          duration: effectiveDuration,
          currency: currCode,
          allocation: effectiveAllocation,
          journeyContext: effectiveJourneyContext
        });

        const finalizedRefined = finalizeItinerary({
          itinerary: parsed.itinerary,
          summary: safeExisting.summary || '',
          destination: geo.normalized,
          duration: effectiveDuration,
          travelers: safeExisting.travelers || 'solo',
          travelerCount: effectiveTravelerCount,
          preferredTier: effectiveTier,
          weatherSnapshot
        });

        return {
          success: true,
          itinerary: finalizedRefined.itinerary,
          summary: finalizedRefined.summary,
          estimatedCost: updatedCost,
          accommodationRecommendations: buildAccommodationRecommendations({
            destination: geo.normalized,
            country: geo.country,
            planType: safeExisting.planType || 'strict',
            preferredTier: effectiveTier,
            estimatedCost: updatedCost,
            travelerCount: effectiveTravelerCount,
            travelers: safeExisting.travelers || 'solo',
            duration: effectiveDuration,
            currency: currCode,
            dateMode: safeExisting.dateMode || null,
            startDate: safeExisting.startDate || null,
            endDate: safeExisting.endDate || null,
            itinerary: finalizedRefined.itinerary
          }),
          packingChecklist: generatePackingChecklist({
            destination: geo.normalized,
            country: geo.country,
            duration: effectiveDuration,
            travelers: safeExisting.travelers || 'solo',
            travelerCount: effectiveTravelerCount,
            interests: safeExisting.interests || [],
            weather: weatherSnapshot,
            itinerary: finalizedRefined.itinerary,
            existingChecklist
          }),
          budget: effectiveTier,
          travelerCount: effectiveTravelerCount,
          duration: effectiveDuration,
          maxBudget: effectiveMaxBudget,
          refinementSummary: parsed.refinementSummary || 'Updated itinerary per your instructions.'
        };
      }
    } catch (err) {
      logAIError('Groq', getGroqModel(), err);
      console.warn('[Refinement] Groq refinement error, falling back to procedural refiner:', err.message);
    }
  }

  // Procedural Refinement Fallback
  const lowerInst = (instruction || '').toLowerCase();
  const modifiedItinerary = JSON.parse(JSON.stringify(safeExisting.itinerary || []));
  let note = 'Adjusted itinerary per your request.';

  if (lowerInst.includes('cheap') || lowerInst.includes('budget') || lowerInst.includes('less cost') || lowerInst.includes('reduce')) {
    note = 'Replaced paid activities with scenic walks, public viewpoints, and low-cost heritage entry.';
    modifiedItinerary.forEach((d) => {
      if (Array.isArray(d.activities)) {
        d.activities.forEach((a) => {
          a.estimatedCost = currCode === 'USD' ? '$5' : '₹100';
          if (!a.tips || !a.tips.includes('Free public viewing hours.')) {
            a.tips = (a.tips ? `${a.tips} • ` : '') + 'Free public viewing hours.';
          }
        });
      }
    });
  } else if (lowerInst.includes('adventure') || lowerInst.includes('thrill')) {
    note = 'Added outdoor adventure and nature hiking highlights.';
    if (modifiedItinerary[0]?.activities?.[1]) {
      modifiedItinerary[0].activities[1].title = 'Afternoon: Guided Nature & Adventure Trail';
      modifiedItinerary[0].activities[1].description = 'Scenic trail hiking and panoramic vantage point exploration.';
    }
  } else if (lowerInst.includes('relax') || lowerInst.includes('less tiring') || lowerInst.includes('chill')) {
    note = 'Replaced packed schedules with leisure cafe time and relaxing sunset promenades.';
    if (modifiedItinerary[0]?.activities?.[1]) {
      modifiedItinerary[0].activities[1].title = 'Afternoon: Leisure Cafe & Artisan Stroll';
      modifiedItinerary[0].activities[1].description = 'Slow-paced exploration with local chai and artisan crafts.';
    }
  }

  const finalDuration = modifiedItinerary.length > 0 ? modifiedItinerary.length : effectiveDuration;
  const updatedCost = validateAndOptimizeBudget({
    plan: { itinerary: modifiedItinerary },
    tier: effectiveTier,
    maxBudget: effectiveDestMaxBudget,
    travelerCount: effectiveTravelerCount,
    duration: finalDuration,
    currency: currCode,
    allocation: effectiveAllocation,
    journeyContext: effectiveJourneyContext
  });

  const finalizedFb = finalizeItinerary({
    itinerary: modifiedItinerary,
    summary: safeExisting.summary || '',
    destination: geo.normalized,
    duration: finalDuration,
    travelers: safeExisting.travelers || 'solo',
    travelerCount: effectiveTravelerCount,
    preferredTier: effectiveTier,
    weatherSnapshot
  });

  return {
    success: true,
    itinerary: finalizedFb.itinerary,
    summary: finalizedFb.summary,
    estimatedCost: updatedCost,
    accommodationRecommendations: buildAccommodationRecommendations({
      destination: geo.normalized,
      country: geo.country,
      planType: safeExisting.planType || 'strict',
      preferredTier: effectiveTier,
      estimatedCost: updatedCost,
      travelerCount: effectiveTravelerCount,
      travelers: safeExisting.travelers || 'solo',
      duration: finalDuration,
      currency: currCode,
      dateMode: safeExisting.dateMode || null,
      startDate: safeExisting.startDate || null,
      endDate: safeExisting.endDate || null,
      itinerary: finalizedFb.itinerary
    }),
    packingChecklist: generatePackingChecklist({
      destination: geo.normalized,
      country: geo.country,
      duration: finalDuration,
      travelers: safeExisting.travelers || 'solo',
      travelerCount: effectiveTravelerCount,
      interests: safeExisting.interests || [],
      weather: weatherSnapshot,
      itinerary: finalizedFb.itinerary,
      existingChecklist
    }),
    budget: effectiveTier,
    travelerCount: effectiveTravelerCount,
    duration: finalDuration,
    maxBudget: effectiveMaxBudget,
    refinementSummary: note
  };
}

module.exports = {
  generateTripPlan,
  refineTripPlan,
  synthesizeItinerary,
  parseAndValidateAIResponse,
  parseAndValidateGeminiResponse,
  callGroqChat,
  resolvePlanTiers,
  parseOptionalMaxBudget
};

