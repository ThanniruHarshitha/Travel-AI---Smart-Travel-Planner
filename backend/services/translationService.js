const crypto = require('crypto');
const { callGroqChat } = require('./aiService');

const LANGUAGE_NAMES = {
  en: 'English',
  hi: 'Hindi',
  te: 'Telugu'
};

const translationCache = new Map();

/**
 * Presentation-only itinerary translation.
 * Strictly preserves all numerical expenses, currencies, dates, coordinates, IDs, and schema.
 */
async function translateItineraryPresentation({
  itinerary = [],
  summary = '',
  targetLanguage = 'en'
} = {}) {
  const lang = ['en', 'hi', 'te'].includes(targetLanguage) ? targetLanguage : 'en';
  const safeDays = Array.isArray(itinerary) ? itinerary : [];

  if (lang === 'en' || safeDays.length === 0) {
    return {
      language: lang,
      summary,
      itinerary: safeDays,
      translated: false,
      fallbackUsed: false
    };
  }

  const compactInput = {
    summary: String(summary || ''),
    days: safeDays.map((d) => ({
      day: d.day,
      title: String(d.title || ''),
      activities: (Array.isArray(d.activities) ? d.activities : []).map((a) => ({
        title: String(a.title || ''),
        description: String(a.description || ''),
        tips: String(a.tips || ''),
        location: String(a.location || '')
      }))
    }))
  };

  const cacheKey = `${lang}:${crypto.createHash('sha256').update(JSON.stringify(compactInput)).digest('hex')}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY.trim() === '') {
    return {
      language: lang,
      summary,
      itinerary: safeDays,
      translated: false,
      fallbackUsed: true,
      message: 'Dynamic itinerary translation is unavailable without an AI provider; showing original English itinerary text.'
    };
  }

  try {
    const langName = LANGUAGE_NAMES[lang];
    const prompt = `Translate ONLY the human-readable travel text fields into ${langName}. Keep proper place names accurate, do NOT translate numbers or currency values, and return the EXACT same JSON structure:
${JSON.stringify(compactInput)}`;

    const res = await callGroqChat({
      messages: [
        { role: 'system', content: `You are a precise travel translator for ${langName}. Output raw JSON only matching the input schema.` },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2,
      maxTokens: 3200
    });

    const parsed = res.parsed;
    if (!parsed || !Array.isArray(parsed.days) || parsed.days.length !== safeDays.length) {
      throw new Error('Translation schema mismatch');
    }

    // Reconstruct strictly from original objects so NO numeric/coordinate/ID/cost fields can ever change
    const translatedDays = safeDays.map((origDay, dIdx) => {
      const trDay = parsed.days[dIdx] || {};
      const origActs = Array.isArray(origDay.activities) ? origDay.activities : [];
      const trActs = Array.isArray(trDay.activities) ? trDay.activities : [];
      return {
        ...origDay,
        title: typeof trDay.title === 'string' && trDay.title.trim() ? trDay.title.trim() : origDay.title,
        theme: typeof trDay.title === 'string' && trDay.title.trim() ? trDay.title.trim() : origDay.theme,
        activities: origActs.map((origAct, aIdx) => {
          const trAct = trActs[aIdx] || {};
          return {
            ...origAct,
            title: typeof trAct.title === 'string' && trAct.title.trim() ? trAct.title.trim() : origAct.title,
            description: typeof trAct.description === 'string' && trAct.description.trim() ? trAct.description.trim() : origAct.description,
            tips: typeof trAct.tips === 'string' ? trAct.tips : origAct.tips,
            location: typeof trAct.location === 'string' && trAct.location.trim() ? trAct.location.trim() : origAct.location
          };
        })
      };
    });

    const result = {
      language: lang,
      summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : summary,
      itinerary: translatedDays,
      translated: true,
      fallbackUsed: false
    };

    if (translationCache.size > 50) {
      const firstKey = translationCache.keys().next().value;
      translationCache.delete(firstKey);
    }
    translationCache.set(cacheKey, result);
    return result;
  } catch {
    return {
      language: lang,
      summary,
      itinerary: safeDays,
      translated: false,
      fallbackUsed: true,
      message: 'Dynamic translation failed; displaying original itinerary with all costs and details intact.'
    };
  }
}

module.exports = {
  translateItineraryPresentation
};
