/**
 * Smart Multi-Day Weather-Aware Packing Checklist Generator (Module 5 — Stage 2)
 * Deterministically builds explainable, semantically deduplicated packing lists
 * across all trip days, travel-date modes, planned activities, duration, and group size.
 */

const PACKING_THRESHOLDS = {
  coldMaxC: 15,
  veryColdMaxC: 5,
  hotMinC: 30,
  rainPopMin: 40,
  windMinKmh: 30
};

/**
 * Aggregates day-wise weatherSnapshot into a structured multi-day profile.
 * Never fabricates missing measurements or uses unrelated currentWeather for undecided trips.
 */
function buildTripWeatherProfile(weather) {
  if (!weather || typeof weather !== 'object') {
    return {
      mode: 'unavailable',
      lowestMinTemp: null,
      highestMaxTemp: null,
      coldDays: [],
      veryColdDays: [],
      hotDays: [],
      rainDays: [],
      snowDays: [],
      windyDays: [],
      maxPop: null,
      forecastDays: [],
      seasonalDays: [],
      unavailableDays: [],
      hasSeasonalUncertainty: false,
      summaryNote: 'Weather data is unavailable; showing essential and activity-based recommendations.'
    };
  }

  const mode = weather.dateMode || (weather.weatherType === 'undecided' ? 'undecided' : weather.weatherType === 'seasonal-month' ? 'month' : 'exact');
  if (mode === 'undecided' || weather.weatherType === 'undecided') {
    return {
      mode: 'undecided',
      lowestMinTemp: null,
      highestMaxTemp: null,
      coldDays: [],
      veryColdDays: [],
      hotDays: [],
      rainDays: [],
      snowDays: [],
      windyDays: [],
      maxPop: null,
      forecastDays: [],
      seasonalDays: [],
      unavailableDays: [],
      hasSeasonalUncertainty: false,
      summaryNote: 'Weather-specific recommendations are unavailable until your travel dates or expected month are selected.'
    };
  }

  if (mode === 'month' || weather.weatherType === 'seasonal-month') {
    const sum = weather.seasonalSummary || {};
    const condText = `${sum.condition || weather.condition || ''} ${sum.advisory || weather.advisory || ''}`.toLowerCase();
    const nums = String(sum.temp || weather.temp || '').match(/-?\d+/g)?.map(Number) || [];
    const minT = nums.length > 0 ? Math.min(...nums) : null;
    const maxT = nums.length > 0 ? Math.max(...nums) : null;
    return {
      mode: 'month',
      travelMonth: weather.travelMonth || null,
      lowestMinTemp: minT,
      highestMaxTemp: maxT,
      coldDays: minT !== null && minT <= PACKING_THRESHOLDS.coldMaxC ? ['seasonal'] : [],
      veryColdDays: minT !== null && minT <= PACKING_THRESHOLDS.veryColdMaxC ? ['seasonal'] : [],
      hotDays: maxT !== null && maxT >= PACKING_THRESHOLDS.hotMinC ? ['seasonal'] : [],
      rainDays: /rain|shower|drizzle|monsoon|thunderstorm/i.test(condText) ? ['seasonal'] : [],
      snowDays: /snow/i.test(condText) ? ['seasonal'] : [],
      windyDays: [],
      maxPop: null,
      forecastDays: [],
      seasonalDays: ['seasonal'],
      unavailableDays: [],
      hasSeasonalUncertainty: true,
      summaryNote: `Seasonal guidance used for ${weather.travelMonth || 'your selected month'}; exact daily forecasts are not yet available.`
    };
  }

  const tripDays = Array.isArray(weather.tripWeather) ? weather.tripWeather : [];
  if (tripDays.length === 0) {
    // Legacy weather snapshot compatibility
    const condText = `${weather.condition || ''} ${weather.precipitation || ''} ${weather.advisory || ''}`.toLowerCase();
    const nums = String(weather.temp || '').match(/-?\d+/g)?.map(Number) || [];
    const minT = nums.length > 0 ? Math.min(...nums) : null;
    const maxT = nums.length > 0 ? Math.max(...nums) : null;
    return {
      mode: 'legacy',
      lowestMinTemp: minT,
      highestMaxTemp: maxT,
      coldDays: (minT !== null && minT <= PACKING_THRESHOLDS.coldMaxC) || /cold|alpine|brisk/i.test(condText) ? [1] : [],
      veryColdDays: minT !== null && minT <= PACKING_THRESHOLDS.veryColdMaxC ? [1] : [],
      hotDays: (maxT !== null && maxT >= PACKING_THRESHOLDS.hotMinC) || /hot|warm sun/i.test(condText) ? [1] : [],
      rainDays: /rain|shower|drizzle|monsoon|thunderstorm/i.test(condText) ? [1] : [],
      snowDays: /snow/i.test(condText) ? [1] : [],
      windyDays: [],
      maxPop: null,
      forecastDays: [],
      seasonalDays: [1],
      unavailableDays: [],
      hasSeasonalUncertainty: true,
      summaryNote: 'Based on stored weather snapshot.'
    };
  }

  const coldDays = [];
  const veryColdDays = [];
  const hotDays = [];
  const rainDays = [];
  const snowDays = [];
  const windyDays = [];
  const forecastDays = [];
  const seasonalDays = [];
  const unavailableDays = [];
  let lowestMinTemp = null;
  let highestMaxTemp = null;
  let maxPop = null;

  for (const d of tripDays) {
    const dayNum = d.day;
    if (d.dataClassification === 'forecast') forecastDays.push(dayNum);
    else if (d.dataClassification === 'seasonal_estimate') seasonalDays.push(dayNum);
    else unavailableDays.push(dayNum);

    if (typeof d.minTemp === 'number') {
      lowestMinTemp = lowestMinTemp === null ? d.minTemp : Math.min(lowestMinTemp, d.minTemp);
      if (d.minTemp <= PACKING_THRESHOLDS.coldMaxC) coldDays.push(dayNum);
      if (d.minTemp <= PACKING_THRESHOLDS.veryColdMaxC) veryColdDays.push(dayNum);
    }
    if (typeof d.maxTemp === 'number') {
      highestMaxTemp = highestMaxTemp === null ? d.maxTemp : Math.max(highestMaxTemp, d.maxTemp);
      if (d.maxTemp >= PACKING_THRESHOLDS.hotMinC) hotDays.push(dayNum);
    }
    if (typeof d.pop === 'number') {
      maxPop = maxPop === null ? d.pop : Math.max(maxPop, d.pop);
    }
    const cond = String(d.condition || '').toLowerCase();
    if (/rain|thunderstorm|drizzle|shower/.test(cond) || (typeof d.pop === 'number' && d.pop >= PACKING_THRESHOLDS.rainPopMin) || d.rainfall) {
      rainDays.push(dayNum);
    }
    if (/snow/.test(cond) || d.snowfall) {
      snowDays.push(dayNum);
    }
    if (typeof d.windSpeed === 'number' && d.windSpeed >= PACKING_THRESHOLDS.windMinKmh) {
      windyDays.push(dayNum);
    }
  }

  return {
    mode: 'exact',
    lowestMinTemp,
    highestMaxTemp,
    coldDays,
    veryColdDays,
    hotDays,
    rainDays,
    snowDays,
    windyDays,
    maxPop,
    forecastDays,
    seasonalDays,
    unavailableDays,
    hasSeasonalUncertainty: seasonalDays.length > 0,
    summaryNote:
      seasonalDays.length > 0 && forecastDays.length > 0
        ? `Forecast covers Days ${forecastDays.join(', ')}; seasonal guidance used for Days ${seasonalDays.join(', ')}.`
        : forecastDays.length > 0
        ? `Weather-tailored using forecast across ${forecastDays.length} trip day(s).`
        : 'Seasonal guidance used because trip dates are outside forecast coverage.'
  };
}

function mergePackingChecklist(existingChecklist = [], generatedChecklist = []) {
  const existingList = Array.isArray(existingChecklist) ? existingChecklist : [];
  const existingByCanonical = new Map();
  const existingById = new Map();
  const existingByText = new Map();
  const customItems = [];

  existingList.forEach((entry) => {
    if (!entry || !entry.item) return;
    const isChecked = Boolean(entry.completed || entry.checked);
    if (entry.canonicalId) existingByCanonical.set(entry.canonicalId, { ...entry, isChecked });
    if (entry.id) existingById.set(entry.id, { ...entry, isChecked });
    existingByText.set(String(entry.item).trim().toLowerCase(), { ...entry, isChecked });
    if (entry.isCustom || String(entry.id || '').startsWith('custom-')) {
      customItems.push({ ...entry, isCustom: true, completed: isChecked, checked: isChecked });
    }
  });

  const merged = generatedChecklist.map((g) => {
    const match =
      (g.canonicalId && existingByCanonical.get(g.canonicalId)) ||
      existingById.get(g.id) ||
      existingByText.get(String(g.item).trim().toLowerCase());
    const isChecked = match ? match.isChecked : false;
    return {
      ...g,
      quantity: match?.userQuantity ?? g.quantity,
      completed: isChecked,
      checked: isChecked
    };
  });

  const seenText = new Set(merged.map((m) => String(m.item).trim().toLowerCase()));
  customItems.forEach((c) => {
    const norm = String(c.item).trim().toLowerCase();
    if (!seenText.has(norm)) {
      seenText.add(norm);
      merged.push(c);
    }
  });

  return merged;
}

function formatDayList(days) {
  const nums = days.filter((d) => typeof d === 'number');
  if (nums.length === 0) return '';
  if (nums.length === 1) return `Day ${nums[0]}`;
  return `Days ${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}`;
}

function generatePackingChecklist({
  destination = '',
  country = '',
  duration = 3,
  travelers = 'solo',
  travelerCount = 1,
  interests = [],
  weather = null,
  itinerary = null,
  existingChecklist = null
}) {
  const interestList = Array.isArray(interests) ? interests : [];
  const days = Math.max(parseInt(duration, 10) || 3, 1);
  const count = Math.max(parseInt(travelerCount, 10) || 1, 1);
  const scope = count > 1 ? 'group' : 'per_person';

  const activityText = Array.isArray(itinerary)
    ? itinerary
        .flatMap((d) => (Array.isArray(d?.activities) ? d.activities : []))
        .map((a) => `${a?.title || ''} ${a?.description || ''}`)
        .join(' ')
        .toLowerCase()
    : '';

  const profile = buildTripWeatherProfile(weather);
  const itemMap = new Map();

  const addItem = ({
    id,
    canonicalId,
    item,
    category,
    quantity = 1,
    quantityScope = 'per_person',
    priority = 'recommended',
    reason,
    recommendedForDays = [],
    recommendationSource = 'essential'
  }) => {
    const key = canonicalId || item.trim().toLowerCase();
    if (itemMap.has(key)) {
      const existing = itemMap.get(key);
      if (reason && !existing.reasons.includes(reason)) existing.reasons.push(reason);
      for (const d of recommendedForDays) {
        if (typeof d === 'number' && !existing.recommendedForDays.includes(d)) {
          existing.recommendedForDays.push(d);
        }
      }
      if (priority === 'essential') existing.priority = 'essential';
      existing.quantity = Math.max(existing.quantity, quantity);
      return;
    }
    itemMap.set(key, {
      id,
      canonicalId: key,
      item,
      name: item,
      category,
      quantity,
      quantityScope,
      completed: false,
      checked: false,
      isCustom: false,
      priority,
      reasons: reason ? [reason] : [],
      recommendedForDays: recommendedForDays.filter((d) => typeof d === 'number'),
      recommendationSource
    });
  };

  // 1. Essentials & Duration-Aware Clothing
  addItem({ id: 'doc-1', canonicalId: 'gov_id', item: 'Government Photo ID / Passport', category: 'Documents', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'General travel essential.', recommendationSource: 'essential' });
  addItem({ id: 'doc-2', canonicalId: 'tickets', item: 'Travel Tickets & Stay Confirmations', category: 'Documents', quantity: 1, quantityScope: scope, priority: 'essential', reason: 'General travel essential.', recommendationSource: 'essential' });
  addItem({ id: 'elec-1', canonicalId: 'phone_charger', item: 'Smartphone & Charger', category: 'Electronics', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'General travel essential.', recommendationSource: 'essential' });
  addItem({ id: 'elec-2', canonicalId: 'power_bank', item: 'Power Bank (10,000–20,000 mAh)', category: 'Electronics', quantity: 1, quantityScope: scope, priority: 'recommended', reason: 'General travel essential.', recommendationSource: 'essential' });
  addItem({ id: 'toil-1', canonicalId: 'first_aid', item: 'Basic First Aid & Personal Medications', category: 'Toiletries', quantity: 1, quantityScope: scope, priority: 'essential', reason: 'General travel essential.', recommendationSource: 'essential' });
  addItem({ id: 'toil-2', canonicalId: 'toiletries_kit', item: 'Basic Toiletries & Personal Hygiene Kit', category: 'Toiletries', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'General travel essential.', recommendationSource: 'essential' });

  const outfitCount = Math.min(days, 7);
  addItem({ id: 'app-1', canonicalId: 'innerwear', item: 'Quick-Dry Innerwear Sets', category: 'Clothing', quantity: Math.min(days + 1, 8), quantityScope: 'per_person', priority: 'essential', reason: `Sized for ${days}-day trip.`, recommendationSource: 'essential' });
  addItem({ id: 'app-2', canonicalId: 'tops', item: 'Casual Shirts / Tops', category: 'Clothing', quantity: outfitCount, quantityScope: 'per_person', priority: 'essential', reason: days > 7 ? `Capped at ${outfitCount} with laundry reuse recommended.` : `Sized for ${days}-day trip.`, recommendationSource: 'essential' });
  addItem({ id: 'app-pants', canonicalId: 'trousers', item: 'Trousers / Travel Pants', category: 'Clothing', quantity: Math.min(Math.ceil(days / 2), 4), quantityScope: 'per_person', priority: 'essential', reason: `Sized for ${days}-day trip.`, recommendationSource: 'essential' });
  addItem({ id: 'app-socks', canonicalId: 'socks', item: 'Comfortable Socks', category: 'Clothing', quantity: outfitCount, quantityScope: 'per_person', priority: 'essential', reason: `Sized for ${days}-day trip.`, recommendationSource: 'essential' });
  addItem({ id: 'app-3', canonicalId: 'walking_shoes', item: 'Comfortable Walking Shoes', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'General sightseeing essential.', recommendationSource: 'essential' });

  if (days > 7) {
    addItem({ id: 'acc-laundry', canonicalId: 'laundry_bag', item: 'Travel Laundry Bag & Detergent Sheets', category: 'Accessories', quantity: 1, quantityScope: scope, priority: 'recommended', reason: `Recommended for clothing reuse on ${days}-day trip.`, recommendationSource: 'essential' });
  }

  // 2. Multi-Day Weather Rules (distinguishing forecast, seasonal, and mixed coverage)
  const formatWeatherReason = (daysArr, forecastMsg, mixedMsg, seasonalMsg) => {
    const hasForecast = daysArr.some((d) => profile.forecastDays.includes(d));
    const hasSeasonal = daysArr.some((d) => profile.seasonalDays.includes(d)) ||
      (profile.forecastDays.length === 0 && profile.seasonalDays.length > 0);
    if (hasForecast && !hasSeasonal) {
      return { reason: forecastMsg, source: 'weather_forecast', daysRef: daysArr };
    }
    if (hasForecast && hasSeasonal) {
      return {
        reason: mixedMsg,
        source: 'mixed_forecast_and_seasonal',
        daysRef: daysArr.filter((d) => profile.forecastDays.includes(d))
      };
    }
    return { reason: seasonalMsg, source: 'seasonal_guidance', daysRef: [] };
  };

  if (profile.rainDays.length > 0) {
    const dText = formatDayList(profile.rainDays);
    const wx = formatWeatherReason(
      profile.rainDays,
      `Rain forecast on ${dText}.`,
      `Rain expected on ${dText}, based on available forecasts and seasonal estimates.`,
      'Rain protection recommended based on typical seasonal conditions.'
    );
    addItem({ id: 'wx-rain-1', canonicalId: 'rain_protection', item: 'Compact Umbrella / Waterproof Raincoat', category: 'Gear', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
    addItem({ id: 'wx-rain-2', canonicalId: 'waterproof_pouch', item: 'Waterproof Bag / Electronics Rain Cover', category: 'Accessories', quantity: 1, quantityScope: scope, priority: 'recommended', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
  }

  if (profile.coldDays.length > 0) {
    const dText = formatDayList(profile.coldDays);
    const wx = formatWeatherReason(
      profile.coldDays,
      `Minimum forecast temperature of ${profile.lowestMinTemp}°C (${dText}).`,
      `Cool temperatures (around ${profile.lowestMinTemp}°C) expected on ${dText}, based on available forecasts and seasonal estimates.`,
      `Warm layers recommended based on typical seasonal temperatures (around ${profile.lowestMinTemp}°C).`
    );
    addItem({ id: 'wx-cold-1', canonicalId: 'warm_jacket', item: 'Warm Fleece / Insulated Jacket', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
  }

  if (profile.veryColdDays.length > 0 || profile.snowDays.length > 0) {
    const daysRef = [...new Set([...profile.veryColdDays, ...profile.snowDays])];
    const dText = formatDayList(daysRef);
    const wx = formatWeatherReason(
      daysRef,
      `Very cold / snow conditions forecast (${dText}).`,
      `Very cold / snow conditions expected (${dText}), based on available forecasts and seasonal estimates.`,
      'Very cold or snowy seasonal conditions typically expected.'
    );
    addItem({ id: 'wx-vcold-1', canonicalId: 'thermals', item: 'Thermal Base Layers (Top & Bottom)', category: 'Clothing', quantity: 2, quantityScope: 'per_person', priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
    addItem({ id: 'wx-vcold-2', canonicalId: 'winter_gloves_cap', item: 'Woolen Beanie & Insulated Gloves', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
  }

  if (profile.hotDays.length > 0) {
    const dText = formatDayList(profile.hotDays);
    const wx = formatWeatherReason(
      profile.hotDays,
      `High temperature forecast up to ${profile.highestMaxTemp}°C (${dText}).`,
      `Warm weather expected on ${dText} (up to ${profile.highestMaxTemp}°C), based on available forecasts and seasonal estimates.`,
      'Sun protection and breathable clothing recommended based on typical seasonal conditions.'
    );
    addItem({ id: 'wx-hot-1', canonicalId: 'sunscreen', item: 'SPF 50+ Sunscreen & Lip Balm', category: 'Toiletries', quantity: 1, quantityScope: scope, priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
    addItem({ id: 'wx-hot-2', canonicalId: 'sunglasses', item: 'UV Protection Sunglasses', category: 'Accessories', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
    addItem({ id: 'wx-hot-3', canonicalId: 'water_bottle', item: 'Reusable Water Bottle (1L)', category: 'Gear', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
  }

  if (profile.windyDays.length > 0) {
    const dText = formatDayList(profile.windyDays);
    const wx = formatWeatherReason(
      profile.windyDays,
      `Strong wind conditions forecast on ${dText}.`,
      `Breezy conditions expected on ${dText}, based on available forecasts and seasonal estimates.`,
      'Lightweight wind protection recommended based on typical seasonal conditions.'
    );
    addItem({ id: 'wx-wind-1', canonicalId: 'windbreaker', item: 'Lightweight Windbreaker', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: wx.reason, recommendedForDays: wx.daysRef, recommendationSource: wx.source });
  }

  // 3. Activity-Aware Rules (driven strictly by actual final itinerary activities, never stale interests or removed titles)
  if (/beach|swim|coast|shore|kayak|snorkel/i.test(activityText)) {
    addItem({ id: 'act-beach-1', canonicalId: 'swimwear', item: 'Quick-Dry Swimwear & Flip-Flops', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: 'Recommended for planned beach or water activities.', recommendationSource: 'planned_activity' });
    addItem({ id: 'act-beach-2', canonicalId: 'sunscreen', item: 'SPF 50+ Sunscreen & Lip Balm', category: 'Toiletries', quantity: 1, quantityScope: scope, priority: 'essential', reason: 'Recommended for planned beach activities.', recommendationSource: 'planned_activity' });
    addItem({ id: 'act-beach-3', canonicalId: 'sunglasses', item: 'UV Protection Sunglasses', category: 'Accessories', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: 'Recommended for planned beach activities.', recommendationSource: 'planned_activity' });
  }

  if (/trek|hike|trail|mountain\s*climb|rock\s*climb/i.test(activityText)) {
    addItem({ id: 'act-trek-1', canonicalId: 'trekking_shoes', item: 'High-Traction Trekking Shoes', category: 'Gear', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'Recommended for planned trekking/hiking activities.', recommendationSource: 'planned_activity' });
    addItem({ id: 'act-trek-2', canonicalId: 'daypack', item: 'Daypack Backpack (20–30L)', category: 'Gear', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: 'Recommended for planned outdoor trails.', recommendationSource: 'planned_activity' });
    addItem({ id: 'act-trek-3', canonicalId: 'water_bottle', item: 'Reusable Water Bottle (1L)', category: 'Gear', quantity: 1, quantityScope: 'per_person', priority: 'essential', reason: 'Recommended for planned trekking activities.', recommendationSource: 'planned_activity' });
  }

  if (/temple|ghat|mosque|church|shrine|monastery/i.test(activityText)) {
    addItem({ id: 'act-cult-1', canonicalId: 'modest_attire', item: 'Modest Attire & Scarf / Stole', category: 'Clothing', quantity: 1, quantityScope: 'per_person', priority: 'recommended', reason: 'Recommended for planned religious/cultural site visits.', recommendationSource: 'planned_activity' });
  }

  if (/photo|sunrise|sunset|viewpoint/i.test(activityText)) {
    addItem({ id: 'act-photo-1', canonicalId: 'power_bank', item: 'Power Bank (10,000–20,000 mAh)', category: 'Electronics', quantity: 1, quantityScope: scope, priority: 'recommended', reason: 'Useful for extended photography and sightseeing.', recommendationSource: 'planned_activity' });
  }

  const unique = Array.from(itemMap.values());
  return existingChecklist ? mergePackingChecklist(existingChecklist, unique) : unique;
}

module.exports = {
  PACKING_THRESHOLDS,
  buildTripWeatherProfile,
  generatePackingChecklist,
  mergePackingChecklist
};
