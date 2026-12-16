/**
 * Deterministic & Context-Aware Accommodation Recommendation Service (Stage 6)
 *
 * - Derives numerical accommodation allocations strictly from budgetService.js
 *   components (never redefines room counts, night counts, or rates).
 * - Provides curated neighborhood strategies or generic fallback strategies
 *   without inventing hotel names, ratings, addresses, or confirmed prices.
 * - Generates date-aware external hotel discovery links (Google Hotels, Booking.com, MakeMyTrip).
 */

const STAY_LABEL_TO_TIER = {
  floor: 'floor',
  budget: 'budget',
  moderate: 'moderate',
  luxury: 'luxury',
  'essential budget guesthouse / hostel': 'floor',
  'hostel / homestay': 'budget',
  '3-star boutique / haveli': 'moderate',
  '5-star resort / heritage palace': 'luxury'
};

const { SERVICE_LABEL_TO_TIER, formatCost } = require('./budgetService');

const CURATED_AREAS = {
  goa: {
    budget: [
      { areaName: 'Anjuna & Vagator', region: 'North Goa', accommodationType: 'Hostels & Guesthouses', suitability: 'Popular with budget travelers and friends seeking social cafes and North Goa beach access.', advantages: ['Walkable beach lanes', 'Affordable scooter rentals nearby'] },
      { areaName: 'Arambol (North Goa)', region: 'North Goa', accommodationType: 'Basic Cottages & Homestays', suitability: 'Relaxed North Goa coastal stretch suited to longer low-cost stays.', advantages: ['Lower nightly rates', 'Quiet sunset shoreline'] },
      { areaName: 'Panaji & Fontainhas Edge', region: 'Central Goa', accommodationType: 'Budget Inns & Guesthouses', suitability: 'Central Goa transit hub connecting North and South Goa sightseeing efficiently.', advantages: ['Walkable Latin Quarter', 'Central bus & ferry access'] },
      { areaName: 'Palolem (South Goa)', region: 'South Goa', accommodationType: 'Beach Huts & Guesthouses', suitability: 'Calm South Goa bay setting ideal for relaxed solo or group stays.', advantages: ['Calm swimming bay', 'Compact walkable village'] }
    ],
    moderate: [
      { areaName: 'Candolim & Calangute Belt', region: 'North Goa', accommodationType: '3-Star Boutique Hotels & Resorts', suitability: 'Central North Goa base with balanced dining, beaches, and cab connectivity.', advantages: ['Easy North Goa access', 'Wide choice of mid-range stays'] },
      { areaName: 'Fontainhas (Panjim Heritage Quarter)', region: 'Central Goa', accommodationType: 'Heritage Guesthouses & Boutique Inns', suitability: 'Cultural Central Goa neighborhood suited for heritage-focused and multi-region itineraries.', advantages: ['Walkable Latin Quarter', 'Central transit hub'] },
      { areaName: 'Benaulim / Colva (South Goa)', region: 'South Goa', accommodationType: 'Mid-Range Coastal Resorts', suitability: 'Spacious, quieter South Goa coastal stays ideal for families and small groups.', advantages: ['Less crowded beaches', 'Family-friendly dining'] }
    ],
    luxury: [
      { areaName: 'Morjim & Ashwem Coast', region: 'North Goa', accommodationType: 'Luxury Boutique Beach Resorts', suitability: 'Upscale North Goa beachfront serenity with curated dining.', advantages: ['Quiet upscale coastline', 'High privacy'] },
      { areaName: 'Cavelossim & Mobor (South Goa)', region: 'South Goa', accommodationType: '5-Star Beachfront Resorts', suitability: 'Full-service South Goa resort belt suited for premium family and couple getaways.', advantages: ['Direct beach access', 'Resort-grade amenities'] },
      { areaName: 'Dona Paula / Panjim Waterfront', region: 'Central Goa', accommodationType: 'Luxury Heritage & Bay Resorts', suitability: 'Scenic Central Goa headland stays close to Panjim culture and dining.', advantages: ['Panoramic bay views', 'Short drive to Old Goa'] }
    ]
  },
  manali: {
    budget: [
      { areaName: 'Old Manali', accommodationType: 'Hostels & Riverside Homestays', suitability: 'Lively backpacker and friend-group hub with cafes and mountain trails.', advantages: ['Cafe culture', 'Walkable to Hadimba forest'] },
      { areaName: 'Vashisht Village', accommodationType: 'Budget Guesthouses & Homestays', suitability: 'Quiet hillside village near hot springs with economical stays.', advantages: ['Peaceful mountain views', 'Budget-friendly stays'] }
    ],
    moderate: [
      { areaName: 'Mall Road & Aleo', accommodationType: '3-Star Mountain Hotels', suitability: 'Convenient central base for families with easy access to shops and cabs.', advantages: ['Flat walkable access', 'Easy taxi pickup for Solang'] },
      { areaName: 'Naggar Road / Left Bank', accommodationType: 'Boutique Cottages & Mountain Lodges', suitability: 'Scenic valley stays away from central traffic, great for families.', advantages: ['Panoramic Beas views', 'Quieter evenings'] }
    ],
    luxury: [
      { areaName: 'Log Huts / Hadimba Forest Edge', accommodationType: 'Luxury Mountain Resorts & Chalets', suitability: 'Secluded cedar-forest retreats with premium comfort.', advantages: ['Forest surroundings', 'Spacious suites'] },
      { areaName: 'Prini / Naggar Valley', accommodationType: '5-Star Himalayan Spa Resorts', suitability: 'High-comfort valley resorts suited for relaxed luxury stays.', advantages: ['Unobstructed valley vistas', 'Chauffeur-friendly access'] }
    ]
  },
  jaipur: {
    budget: [
      { areaName: 'Bani Park', accommodationType: 'Heritage Homestays & Hostels', suitability: 'Leafy residential neighborhood near the railway station.', advantages: ['Quiet streets', 'Good transit links'] },
      { areaName: 'MI Road / Sindhi Camp', accommodationType: 'Budget City Hotels', suitability: 'Central transit corridor close to metro and markets.', advantages: ['Metro access', 'Budget dining nearby'] }
    ],
    moderate: [
      { areaName: 'C-Scheme & Civil Lines', accommodationType: '3-Star Boutique Hotels & Havelis', suitability: 'Upscale central district with cafes and easy access to old-city monuments.', advantages: ['Safe walkable avenues', 'Great dining options'] },
      { areaName: 'MI Road Heritage Pocket', accommodationType: 'Restored Haveli Hotels', suitability: 'Balanced proximity to Pink City bazaars and forts.', advantages: ['Short auto/cab rides to Hawa Mahal', 'Traditional architecture'] }
    ],
    luxury: [
      { areaName: 'Rambagh / Bhawani Singh Road', accommodationType: '5-Star Palace & Heritage Hotels', suitability: 'Royal heritage district with landmark palace hospitality.', advantages: ['Historic grounds', 'Central luxury'] },
      { areaName: 'Amer Road Foothills', accommodationType: 'Luxury Aravalli Resorts', suitability: 'Scenic fort-view retreats on the way to Amber Fort.', advantages: ['Aravalli views', 'Resort tranquility'] }
    ]
  },
  srisailam: {
    budget: [
      { areaName: 'Temple Corridor / Devasthanam Zone', accommodationType: 'Pilgrim Guesthouses & Basic Lodges', suitability: 'Closest practical stay area for early-morning darshan on foot.', advantages: ['Walkable to temple', 'Lowest local transit need'] },
      { areaName: 'Srisailam Town Main Road', accommodationType: 'Budget Family Lodges', suitability: 'Straightforward group and family stays near eateries.', advantages: ['Easy car parking', 'Proximity to bus stand'] }
    ],
    moderate: [
      { areaName: 'Srisailam Town / Dam View Approach', accommodationType: 'Mid-Range Resorts & Family Hotels', suitability: 'Comfortable rooms for families traveling by car.', advantages: ['Better parking & family rooms', 'Short drive to dam & ropeway'] }
    ]
  },
  paris: {
    budget: [
      { areaName: '11th Arrondissement (Bastille / Oberkampf)', accommodationType: 'Hostels & Compact Budget Hotels', suitability: 'Lively neighborhood with strong metro links and casual bistros.', advantages: ['Multiple metro lines', 'Lower nightly rates than 1st–7th'] },
      { areaName: 'Canal Saint-Martin (10th Arrondissement)', accommodationType: 'Budget Boutique Stays & Hostels', suitability: 'Walkable canal-side district near Gare du Nord.', advantages: ['Easy rail arrival', 'Youthful cafe scene'] }
    ],
    moderate: [
      { areaName: 'Le Marais (3rd / 4th Arrondissement)', accommodationType: '3-Star Boutique Hotels', suitability: 'Central, historic, and walkable to Notre-Dame and the Louvre.', advantages: ['Highly walkable', 'Classic Parisian streets'] },
      { areaName: 'Latin Quarter (5th Arrondissement)', accommodationType: 'Mid-Range Left Bank Hotels', suitability: 'Charming cultural district ideal for couples and families.', advantages: ['Near Seine & Luxembourg Gardens', 'Great transit'] }
    ],
    luxury: [
      { areaName: 'Saint-Germain-des-Prés (6th Arrondissement)', accommodationType: '5-Star Boutique Luxury Hotels', suitability: 'Refined Left Bank elegance near galleries and cafes.', advantages: ['Iconic Left Bank address', 'Quiet luxury'] },
      { areaName: '8th / 1st Arrondissement (Vendôme / Champs-Élysées)', accommodationType: '5-Star Palace Hotels', suitability: 'Flagship luxury stays near premier museums and boulevards.', advantages: ['Prime central prestige', 'Concierge access'] }
    ]
  }
};

function getAccommodationTypeLabel(tier, isIndia) {
  if (isIndia) {
    if (tier === 'floor') return 'Essential Budget Guesthouses & Basic Lodges';
    if (tier === 'budget') return 'Hostels, Homestays & Budget Guesthouses';
    if (tier === 'luxury') return '5-Star Resorts & Heritage Palaces';
    return '3-Star Boutique Hotels & Heritage Havelis';
  }
  if (tier === 'floor') return 'Essential Budget Hostels & Basic Guesthouses';
  if (tier === 'budget') return 'Hostels, Budget Hotels & Guesthouses';
  if (tier === 'luxury') return '5-Star Luxury Hotels & Resorts';
  return '3-Star Boutique & Mid-Range Hotels';
}

function buildGenericStrategies({ destination, tier, travelers, isIndia }) {
  const typeLabel = getAccommodationTypeLabel(tier, isIndia);
  const groupNote = travelers === 'family'
    ? 'Prioritize family-sized rooms, quiet streets, and easy cab/car access.'
    : travelers === 'couple'
    ? 'Prioritize walkable cultural neighborhoods or scenic surroundings.'
    : travelers === 'friends'
    ? 'Prioritize central neighborhoods with good transit and group dining.'
    : 'Prioritize safe, well-lit, transit-connected central areas.';

  return [
    {
      areaName: `Central ${destination} Transit & Main Hub`,
      accommodationType: typeLabel,
      suitability: `Convenient base minimizing local commute times. ${groupNote}`,
      advantages: ['Direct access to local transit & eateries', 'Saves daily local travel time']
    },
    {
      areaName: `Primary Sightseeing & Heritage Quarter (${destination})`,
      accommodationType: typeLabel,
      suitability: `Keeps you close to ${destination}'s core attractions for early-morning visits.`,
      advantages: ['Walkable to key landmarks', 'Easy midday rest breaks']
    },
    {
      areaName: `Quiet Residential / Scenic Perimeter`,
      accommodationType: typeLabel,
      suitability: 'Calmer evenings away from busy commercial roads while remaining a short cab ride out.',
      advantages: ['Quieter nights', 'Often better room space for the tier']
    }
  ];
}

function buildHotelDiscoveryLinks({ destination, country, dateMode, startDate, endDate, travelerCount, roomCount, currency }) {
  const destQuery = country && !destination.toLowerCase().includes(country.toLowerCase())
    ? `${destination}, ${country}`
    : destination;
  const hasExactDates = dateMode === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(String(startDate || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(endDate || ''));

  const googleParams = new URLSearchParams({
    q: hasExactDates ? `hotels in ${destQuery} from ${startDate} to ${endDate}` : `hotels in ${destQuery}`,
    curr: currency || 'INR'
  });

  const bookingParams = new URLSearchParams({
    ss: destQuery,
    group_adults: String(travelerCount),
    no_rooms: String(roomCount),
    selected_currency: currency || 'INR'
  });
  if (hasExactDates) {
    bookingParams.set('checkin', startDate);
    bookingParams.set('checkout', endDate);
  }

  const mmtParams = new URLSearchParams({
    city: destination,
    roomStayQualifier: `${travelerCount}e0e`
  });
  if (hasExactDates) {
    const [sy, sm, sd] = startDate.split('-');
    const [ey, em, ed] = endDate.split('-');
    mmtParams.set('checkin', `${sm}${sd}${sy}`);
    mmtParams.set('checkout', `${em}${ed}${ey}`);
  }

  return {
    googleHotels: `https://www.google.com/travel/search?${googleParams.toString()}`,
    bookingCom: `https://www.booking.com/searchresults.html?${bookingParams.toString()}`,
    makeMyTrip: `https://www.makemytrip.com/hotels/hotel-listing/?${mmtParams.toString()}`,
    hasExactDates
  };
}

function sanitizeAiAreas(aiAreas, fallbackType) {
  if (!Array.isArray(aiAreas) || aiAreas.length === 0) return [];
  return aiAreas
    .filter((a) => a && typeof a.areaName === 'string' && a.areaName.trim())
    .slice(0, 3)
    .map((a) => ({
      areaName: a.areaName.trim().slice(0, 80),
      accommodationType: typeof a.accommodationType === 'string' && a.accommodationType.trim()
        ? a.accommodationType.trim().slice(0, 80)
        : fallbackType,
      suitability: typeof a.suitability === 'string' && a.suitability.trim()
        ? a.suitability.trim().slice(0, 220)
        : 'Recommended area aligned with your itinerary and effective budget tier.',
      advantages: Array.isArray(a.advantages)
        ? a.advantages.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 80)).slice(0, 3)
        : []
    }));
}

/**
 * Builds authoritative Stage 6 accommodation recommendations from backend budget data.
 */
function buildAccommodationRecommendations({
  destination = 'Goa',
  country = 'India',
  planType = 'strict',
  preferredTier = 'moderate',
  estimatedCost = null,
  travelerCount = 1,
  travelers = 'solo',
  duration = 3,
  currency = 'INR',
  dateMode = 'undecided',
  startDate = null,
  endDate = null,
  itinerary = null,
  aiAccommodationAreas = null
} = {}) {
  const currCode = (estimatedCost?.currency || currency) === 'USD' ? 'USD' : 'INR';
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const days = Math.max(parseInt(duration, 10) || 1, 1);
  const roomCount = Math.ceil(count / 2);
  const nightCount = Math.max(days - 1, 1);

  const totalAccommodationBudget = Number.isFinite(Number(estimatedCost?.components?.stay))
    ? Math.round(Number(estimatedCost.components.stay))
    : 0;
  const budgetPerRoomPerNight = nightCount > 0 && roomCount > 0
    ? Math.round(totalAccommodationBudget / (roomCount * nightCount))
    : 0;
  const totalNightlyBudget = nightCount > 0
    ? Math.round(totalAccommodationBudget / nightCount)
    : 0;

  const stayLabel = estimatedCost?.effectiveChoices?.stay || '';
  const effectiveStayTier = STAY_LABEL_TO_TIER[String(stayLabel).toLowerCase()] ||
    (['floor', 'budget', 'moderate', 'luxury'].includes(preferredTier) ? preferredTier : 'moderate');

  const isIndia = String(country || 'India').toLowerCase() === 'india';
  const accommodationType = getAccommodationTypeLabel(effectiveStayTier, isIndia);
  const destKey = String(destination || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const curatedMap = CURATED_AREAS[destKey] || null;
  const curatedTierKey = effectiveStayTier === 'floor' ? 'budget' : effectiveStayTier;
  const curatedList = curatedMap ? (curatedMap[curatedTierKey] || curatedMap.moderate || curatedMap.budget || []) : [];

  const sanitizedAi = sanitizeAiAreas(aiAccommodationAreas, accommodationType);
  let suggestedAreas;
  let recommendationSource;
  let availabilityStatus;
  const limitations = [
    'Accommodation suggestions and nightly allocations are planning estimates only; specific property prices, ratings, and room availability are not guaranteed.'
  ];

  if (sanitizedAi.length > 0) {
    suggestedAreas = sanitizedAi;
    recommendationSource = 'groq_guided_budget_validated';
    availabilityStatus = 'advisory_ai_curated';
  } else if (curatedList.length > 0) {
    let prioritized = [...curatedList];
    const actLocations = Array.isArray(itinerary)
      ? itinerary
          .flatMap((d) => (Array.isArray(d?.activities) ? d.activities : []))
          .map((a) => `${a?.location || ''} ${a?.title || ''}`.toLowerCase())
      : [];

    if (actLocations.length > 0 && prioritized.some((c) => c.region)) {
      const regionCounts = {};
      actLocations.forEach((txt) => {
        if (/north goa|candolim|calangute|baga|anjuna|vagator|chapora|aguada|sinquerim|verem|reis magos/i.test(txt)) {
          regionCounts['North Goa'] = (regionCounts['North Goa'] || 0) + 1;
        } else if (/south goa|palolem|colva|benaulim|canacona|cabo de rama|cavelossim|mobor/i.test(txt)) {
          regionCounts['South Goa'] = (regionCounts['South Goa'] || 0) + 1;
        } else if (/central goa|panaji|panjim|fontainhas|old goa|miramar|dona paula|bom jesus/i.test(txt)) {
          regionCounts['Central Goa'] = (regionCounts['Central Goa'] || 0) + 1;
        }
      });

      const activeRegions = Object.keys(regionCounts).sort((a, b) => regionCounts[b] - regionCounts[a]);
      if (activeRegions.length > 0) {
        const dominant = activeRegions[0];
        prioritized.sort((a, b) => {
          const aScore = a.region === dominant ? 2 : (regionCounts[a.region] ? 1 : 0);
          const bScore = b.region === dominant ? 2 : (regionCounts[b.region] ? 1 : 0);
          return bScore - aScore;
        });
        if (activeRegions.length > 1) {
          limitations.push(`Itinerary spans multiple regions (${activeRegions.join(', ')}); staying centrally near Panaji/Candolim helps balance cross-region travel, whereas staying near ${dominant} minimizes daily transfers for most planned sights.`);
        }
      }
    }

    suggestedAreas = prioritized.slice(0, 3).map((item) => ({
      ...item,
      budgetGuidance: `Target ~${formatCost(budgetPerRoomPerNight, currCode)}/room/night (${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}, ${nightCount} ${nightCount === 1 ? 'night' : 'nights'}).`
    }));
    recommendationSource = 'deterministic_curated';
    availabilityStatus = 'advisory_curated';
  } else {
    suggestedAreas = buildGenericStrategies({ destination, tier: effectiveStayTier, travelers, isIndia }).map((item) => ({
      ...item,
      budgetGuidance: `Target ~${formatCost(budgetPerRoomPerNight, currCode)}/room/night (${roomCount} ${roomCount === 1 ? 'room' : 'rooms'}, ${nightCount} ${nightCount === 1 ? 'night' : 'nights'}).`
    }));
    recommendationSource = 'deterministic_generic_strategy';
    availabilityStatus = 'advisory_generic';
    limitations.push(`Curated neighborhood data is unavailable for ${destination}; general location strategies are provided without specific property claims.`);
  }

  if (days === 1) {
    limitations.push('One-day itinerary note: the budget engine reserves a 1-night stay baseline; adjust if returning the same day without overnight lodging.');
  }

  const discoveryLinks = buildHotelDiscoveryLinks({
    destination,
    country,
    dateMode,
    startDate,
    endDate,
    travelerCount: count,
    roomCount,
    currency: currCode
  });

  if (!discoveryLinks.hasExactDates) {
    limitations.push('Exact travel dates were not selected; enter check-in and check-out dates on the discovery site to view live rates.');
  }

  return {
    destination,
    country,
    currency: currCode,
    planType,
    preferredTier: estimatedCost?.preferredTier || preferredTier,
    effectiveStayTier,
    effectiveStayLabel: stayLabel || accommodationType,
    accommodationType,
    travelerCount: count,
    roomCount,
    nightCount,
    totalAccommodationBudget,
    budgetPerRoomPerNight,
    totalNightlyBudget,
    suggestedAreas,
    discoveryLinks,
    recommendationSource,
    availabilityStatus,
    limitations
  };
}

module.exports = {
  CURATED_AREAS,
  getAccommodationTypeLabel,
  buildHotelDiscoveryLinks,
  buildAccommodationRecommendations
};
