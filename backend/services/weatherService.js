/**
 * Weather & Travel Assistant Service (Module 4)
 * Provides separated Current Destination Weather and Day-Wise Trip Weather
 * using OpenWeatherMap API (current + 5-day/3-hour forecast) with destination-local
 * timezone aggregation and seasonal climatology fallback.
 */

const { normalizeDestination } = require('../utils/geoUtils');

const SEASONAL_CLIMATE = {
  manali: {
    temp: '14°C - 22°C',
    minTemp: 14,
    maxTemp: 22,
    condition: 'Cool & Pleasant',
    advisory: 'Mornings and nights get brisk; pack thermal base layers and windbreakers.',
    clothing: ['Thermal innerwear', 'Fleece jacket', 'Comfortable trekking boots', 'Woolen cap & gloves']
  },
  goa: {
    temp: '27°C - 33°C',
    minTemp: 27,
    maxTemp: 33,
    condition: 'Sunny Coastal Breeze',
    advisory: 'High UV index at noon; stay hydrated and apply SPF 50+ sunscreen.',
    clothing: ['Breathable cottons/linen', 'Swimwear & rash guards', 'UV sunglasses', 'Flip-flops & sandals']
  },
  kerala: {
    temp: '24°C - 31°C',
    minTemp: 24,
    maxTemp: 31,
    condition: 'Tropical Humid & Gentle Mist',
    advisory: 'Lush green conditions; carry a compact umbrella or rain poncho for backwaters.',
    clothing: ['Light airy clothes', 'Quick-dry sandals', 'Waterproof pouch for phones', 'Compact umbrella']
  },
  jaipur: {
    temp: '22°C - 34°C',
    minTemp: 22,
    maxTemp: 34,
    condition: 'Bright & Warm Sun',
    advisory: 'Dry heat during afternoon fort explorations; wear sunhats and carry electrolyte water.',
    clothing: ['Cotton shirts/kurtas', 'Wide-brim hat', 'Sunscreen', 'Walking sneakers for cobblestone ramps']
  },
  ladakh: {
    temp: '4°C - 16°C',
    minTemp: 4,
    maxTemp: 16,
    condition: 'Crisp High-Altitude Alpine',
    advisory: 'Thin oxygen and strong sun; mandatory 24-hr rest on arrival for acclimatization.',
    clothing: ['Heavy down jacket', 'Woolen socks', 'Polarized sunglasses', 'Moisturizer & lip balm']
  },
  varanasi: {
    temp: '23°C - 32°C',
    minTemp: 23,
    maxTemp: 32,
    condition: 'Warm Riverine Breeze',
    advisory: 'Comfortable weather for early morning Ganga boat rides and evening Maha Aarti.',
    clothing: ['Modest traditional cotton wear', 'Slip-on footwear for ghats', 'Scarf/stole', 'Mosquito repellent']
  },
  tokyo: {
    temp: '16°C - 23°C',
    minTemp: 16,
    maxTemp: 23,
    condition: 'Clear & Temperate',
    advisory: 'Comfortable urban walking weather; metro stations involve significant walking.',
    clothing: ['Smart casual layers', 'High-mileage walking shoes', 'Light trench coat', 'Coin pouch']
  },
  paris: {
    temp: '12°C - 20°C',
    minTemp: 12,
    maxTemp: 20,
    condition: 'Mild with Occasional Drizzle',
    advisory: 'Variable European skies; layer up with a stylish cardigan or waterproof jacket.',
    clothing: ['Versatile layers', 'Comfortable leather walking shoes', 'Scarf', 'Compact umbrella']
  }
};

// Month-specific seasonal climatology (1 = Jan ... 12 = Dec)
// Source: Typical historical monthly averages (Météo-France / WMO normal ranges, rounded °C).
// Clearly labeled as seasonal estimates, never daily forecasts.
const MONTHLY_CLIMATE = {
  paris: {
    1:  { minTemp: 2,  maxTemp: 7,  temp: '2°C - 7°C',   condition: 'Cold Winter', advisory: 'Chilly winter weather in Paris; pack a warm coat, scarf, gloves, and layers.' },
    2:  { minTemp: 3,  maxTemp: 8,  temp: '3°C - 8°C',   condition: 'Cold & Crisp', advisory: 'Pack warm layers and water-resistant walking shoes.' },
    3:  { minTemp: 5,  maxTemp: 12, temp: '5°C - 12°C',  condition: 'Cool Early Spring', advisory: 'Light layers and a medium jacket recommended.' },
    4:  { minTemp: 8,  maxTemp: 16, temp: '8°C - 16°C',  condition: 'Mild Spring', advisory: 'Pleasant walking weather; bring a light jacket.' },
    5:  { minTemp: 11, maxTemp: 20, temp: '11°C - 20°C', condition: 'Pleasant Spring', advisory: 'Comfortable layers and sunglasses recommended.' },
    6:  { minTemp: 14, maxTemp: 23, temp: '14°C - 23°C', condition: 'Warm Early Summer', advisory: 'Light clothing with an evening layer.' },
    7:  { minTemp: 16, maxTemp: 25, temp: '16°C - 25°C', condition: 'Warm Summer', advisory: 'Breathable clothing, sunglasses, and water bottle.' },
    8:  { minTemp: 16, maxTemp: 25, temp: '16°C - 25°C', condition: 'Warm Summer', advisory: 'Breathable clothing and sun protection.' },
    9:  { minTemp: 13, maxTemp: 21, temp: '13°C - 21°C', condition: 'Mild Early Autumn', advisory: 'Light layers for cooler evenings.' },
    10: { minTemp: 10, maxTemp: 16, temp: '10°C - 16°C', condition: 'Cool Autumn', advisory: 'Bring a light coat or cardigan and compact umbrella.' },
    11: { minTemp: 6,  maxTemp: 10, temp: '6°C - 10°C',  condition: 'Chilly Late Autumn', advisory: 'Warm jacket, scarf, and layers recommended.' },
    12: { minTemp: 3,  maxTemp: 8,  temp: '3°C - 8°C',   condition: 'Cold Winter', advisory: 'Chilly December weather in Paris; pack a warm coat, scarf, gloves, and layers.' }
  }
};

function getSeasonalForDate(cityKey, dateObj, fallbackSeasonal) {
  const monthNum = dateObj.getUTCMonth() + 1;
  const monthly = MONTHLY_CLIMATE[cityKey]?.[monthNum];
  if (monthly) {
    return {
      ...monthly,
      clothing: fallbackSeasonal?.clothing || ['Warm coat', 'Layered clothing', 'Scarf & gloves'],
      climateSource: 'monthly-climatology'
    };
  }
  return fallbackSeasonal || null;
}

const SIGNIFICANT_CONDITION_PRIORITY = ['Thunderstorm', 'Snow', 'Rain', 'Drizzle', 'Squall', 'Tornado', 'Mist', 'Fog', 'Haze', 'Clouds', 'Clear'];

function pickRepresentativeCondition(intervals) {
  if (!Array.isArray(intervals) || intervals.length === 0) {
    return { condition: null, description: null, icon: null };
  }
  for (const priority of SIGNIFICANT_CONDITION_PRIORITY) {
    const match = intervals.find((it) => it.weather?.[0]?.main === priority);
    if (match) {
      return {
        condition: match.weather[0].main,
        description: match.weather[0].description || match.weather[0].main,
        icon: match.weather[0].icon || null
      };
    }
  }
  const first = intervals[0].weather?.[0] || {};
  return {
    condition: first.main || null,
    description: first.description || first.main || null,
    icon: first.icon || null
  };
}

function toLocalDateStr(unixSec, tzOffsetSec = 0) {
  const d = new Date((unixSec + tzOffsetSec) * 1000);
  return d.toISOString().slice(0, 10);
}

function aggregateForecastByLocalDate(list, tzOffsetSec = 0) {
  const byDate = {};
  for (const item of list) {
    if (!item || typeof item.dt !== 'number') continue;
    const dateKey = toLocalDateStr(item.dt, tzOffsetSec);
    if (!byDate[dateKey]) byDate[dateKey] = [];
    byDate[dateKey].push(item);
  }
  return byDate;
}

/**
 * Fetch separated Current Destination Weather and Day-Wise Trip Weather.
 */
async function getDestinationWeather(destinationName, { dateMode = null, startDate = null, endDate = null, travelMonth = null, duration = 3, fetchImpl = fetch } = {}) {
  const norm = normalizeDestination(destinationName);
  const cityKey = norm.normalized.toLowerCase();
  const weatherQuery = norm.weatherQuery || norm.normalized;
  const retrievedAt = new Date().toISOString();
  const daysCount = Math.min(Math.max(parseInt(duration, 10) || 3, 1), 14);

  const effectiveMode =
    dateMode === 'exact' || dateMode === 'month' || dateMode === 'undecided'
      ? dateMode
      : (startDate ? 'exact' : travelMonth ? 'month' : 'undecided');

  const start = effectiveMode === 'exact' && startDate && !Number.isNaN(new Date(startDate).getTime())
    ? new Date(startDate)
    : null;
  const startDateStr = start ? start.toISOString().slice(0, 10) : null;

  let currentWeather = null;
  let forecastByDate = {};
  let tzOffsetSec = 0;

  const apiKey = process.env.WEATHER_API_KEY && process.env.WEATHER_API_KEY.trim();
  if (apiKey && weatherQuery) {
    try {
      const currentUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(weatherQuery)}&appid=${apiKey}&units=metric`;
      const cRes = await fetchImpl(currentUrl, { signal: AbortSignal.timeout(5000) });
      if (cRes.ok) {
        const cData = await cRes.json();
        tzOffsetSec = cData.timezone || 0;
        currentWeather = {
          destination: norm.normalized,
          temp: cData.main?.temp !== undefined ? Math.round(cData.main.temp) : null,
          feelsLike: cData.main?.feels_like !== undefined ? Math.round(cData.main.feels_like) : null,
          condition: cData.weather?.[0]?.main || null,
          description: cData.weather?.[0]?.description || null,
          icon: cData.weather?.[0]?.icon || null,
          humidity: cData.main?.humidity ?? null,
          windSpeed: cData.wind?.speed !== undefined ? Math.round(cData.wind.speed * 3.6) : null,
          observationTimestamp: cData.dt ? new Date(cData.dt * 1000).toISOString() : retrievedAt,
          source: 'openweathermap-current'
        };
      }
    } catch (err) {
      console.warn(`[Weather Service] Current weather fetch failed for ${norm.normalized}: ${err.message}`);
    }

    if (effectiveMode === 'exact') {
      try {
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(weatherQuery)}&appid=${apiKey}&units=metric`;
        const fRes = await fetchImpl(forecastUrl, { signal: AbortSignal.timeout(5000) });
        if (fRes.ok) {
          const fData = await fRes.json();
          tzOffsetSec = fData.city?.timezone ?? tzOffsetSec;
          const list = Array.isArray(fData.list) ? fData.list : [];
          forecastByDate = aggregateForecastByLocalDate(list, tzOffsetSec);
        }
      } catch (err) {
        console.warn(`[Weather Service] Forecast fetch failed for ${norm.normalized}: ${err.message}`);
      }
    }
  }

  const seasonal = SEASONAL_CLIMATE[cityKey] || null;
  const tripWeather = [];
  let forecastDaysCount = 0;
  let seasonalDaysCount = 0;

  if (effectiveMode === 'exact' && start) {
    for (let i = 0; i < daysCount; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const dateStr = d.toISOString().slice(0, 10);
    const intervals = forecastByDate[dateStr];

    if (Array.isArray(intervals) && intervals.length > 0) {
      forecastDaysCount++;
      const temps = intervals
        .map((it) => [it.main?.temp_min, it.main?.temp_max, it.main?.temp])
        .flat()
        .filter((v) => typeof v === 'number');
      const minTemp = temps.length > 0 ? Math.round(Math.min(...temps)) : null;
      const maxTemp = temps.length > 0 ? Math.round(Math.max(...temps)) : null;
      const { condition, description, icon } = pickRepresentativeCondition(intervals);
      const pops = intervals.map((it) => it.pop).filter((v) => typeof v === 'number');
      const pop = pops.length > 0 ? Math.round(Math.max(...pops) * 100) : null;
      const hums = intervals.map((it) => it.main?.humidity).filter((v) => typeof v === 'number');
      const humidity = hums.length > 0 ? Math.round(hums.reduce((a, b) => a + b, 0) / hums.length) : null;
      const winds = intervals.map((it) => it.wind?.speed).filter((v) => typeof v === 'number');
      const windSpeed = winds.length > 0 ? Math.round((winds.reduce((a, b) => a + b, 0) / winds.length) * 3.6) : null;
      const rainMm = intervals.reduce((sum, it) => sum + (it.rain?.['3h'] || 0), 0);
      const snowMm = intervals.reduce((sum, it) => sum + (it.snow?.['3h'] || 0), 0);

      tripWeather.push({
        day: i + 1,
        date: dateStr,
        minTemp,
        maxTemp,
        condition,
        description,
        icon,
        pop,
        rainfall: rainMm > 0 ? `${rainMm.toFixed(1)} mm` : null,
        snowfall: snowMm > 0 ? `${snowMm.toFixed(1)} mm` : null,
        humidity,
        windSpeed,
        isPartial: intervals.length < 4,
        dataClassification: 'forecast',
        source: 'openweathermap-forecast'
      });
    } else {
      const daySeasonal = getSeasonalForDate(cityKey, d, seasonal);
      if (daySeasonal) {
        seasonalDaysCount++;
        tripWeather.push({
          day: i + 1,
          date: dateStr,
          minTemp: daySeasonal.minTemp,
          maxTemp: daySeasonal.maxTemp,
          condition: daySeasonal.condition,
          description: 'Typical seasonal climate estimate (monthly average)',
          icon: null,
          pop: null,
          rainfall: null,
          snowfall: null,
          humidity: null,
          windSpeed: null,
          isPartial: false,
          dataClassification: 'seasonal_estimate',
          source: daySeasonal.climateSource || 'seasonal-climatology'
        });
      } else {
        tripWeather.push({
          day: i + 1,
          date: dateStr,
          minTemp: null,
          maxTemp: null,
          condition: 'Unavailable',
          description: 'Weather data unavailable for this date',
          icon: null,
          pop: null,
          rainfall: null,
          snowfall: null,
          humidity: null,
          windSpeed: null,
          isPartial: false,
          dataClassification: 'unavailable',
          source: 'unavailable'
        });
      }
    }
  }
  }

  const weatherType =
    effectiveMode === 'undecided'
      ? 'undecided'
      : effectiveMode === 'month'
      ? 'seasonal-month'
      : forecastDaysCount > 0
      ? 'forecast'
      : currentWeather
      ? 'current'
      : 'seasonal-estimate';

  const coverageNote =
    effectiveMode === 'undecided'
      ? 'Your travel dates are not finalized. Select your travel dates or expected travel month to receive relevant weather guidance.'
      : effectiveMode === 'month'
      ? `Showing typical seasonal climate guidance for ${travelMonth || 'your selected month'}. Actual forecasts will become available within 5 days of departure.`
      : forecastDaysCount === daysCount
      ? `5-day OpenWeatherMap forecast covers all ${daysCount} trip days.`
      : forecastDaysCount > 0
      ? `OpenWeatherMap forecast covers ${forecastDaysCount} of ${daysCount} trip days; remaining days ${seasonalDaysCount > 0 ? 'use seasonal estimates' : 'are unavailable'}.`
      : seasonalDaysCount > 0
      ? `Trip dates (${startDateStr}) are outside the 5-day OpenWeatherMap forecast window; showing seasonal guidance.`
      : `Weather forecast and seasonal guidance are currently unavailable for ${norm.normalized} (${startDateStr || 'selected dates'}).`;

  // Legacy-compatible top-level summary fields
  const firstDay = tripWeather[0] || {};
  const legacyTemp =
    currentWeather?.temp !== null && currentWeather?.temp !== undefined
      ? `${currentWeather.temp}°C`
      : seasonal?.temp ||
        (firstDay.minTemp !== null && firstDay.minTemp !== undefined && firstDay.maxTemp !== null && firstDay.maxTemp !== undefined
          ? `${firstDay.minTemp}°C - ${firstDay.maxTemp}°C`
          : 'Unavailable');

  return {
    destination: norm.normalized,
    dateMode: effectiveMode,
    travelMonth: effectiveMode === 'month' ? travelMonth : null,
    currentWeather,
    tripWeather,
    seasonalSummary: seasonal ? { temp: seasonal.temp, condition: seasonal.condition, advisory: seasonal.advisory } : null,
    temp: legacyTemp,
    condition: currentWeather?.condition || seasonal?.condition || firstDay.condition || 'Unavailable',
    precipitation: firstDay.pop !== null && firstDay.pop !== undefined ? `Up to ${firstDay.pop}% chance of precipitation` : null,
    humidity: currentWeather?.humidity !== null && currentWeather?.humidity !== undefined ? `${currentWeather.humidity}%` : null,
    wind: currentWeather?.windSpeed !== null && currentWeather?.windSpeed !== undefined ? `${currentWeather.windSpeed} km/h` : null,
    advisory: seasonal?.advisory || 'Check local weather updates closer to departure.',
    clothing: seasonal?.clothing || ['Breathable layers', 'Comfortable walking shoes'],
    source: currentWeather || forecastDaysCount > 0 ? 'live-api' : 'seasonal-fallback',
    weatherType,
    coverageNote,
    retrievedAt
  };
}

module.exports = {
  getDestinationWeather,
  aggregateForecastByLocalDate,
  pickRepresentativeCondition
};
