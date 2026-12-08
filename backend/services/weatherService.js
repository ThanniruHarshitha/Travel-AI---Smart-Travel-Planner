/**
 * Weather & Travel Assistant Service (Module 4)
 * Provides current weather, 5-day forecast, seasonal advisories, and clothing tips.
 * Supports OpenWeatherMap API with automatic intelligent seasonal climatology fallback.
 */

const { normalizeDestination } = require('../utils/geoUtils');

// Seasonal climatology database for key destinations
const SEASONAL_CLIMATE = {
  manali: {
    temp: '14°C - 22°C',
    condition: 'Cool & Pleasant',
    precipitation: '15% chance of light rain',
    advisory: 'Mornings and nights get brisk; pack thermal base layers and windbreakers.',
    clothing: ['Thermal innerwear', 'Fleece jacket', 'Comfortable trekking boots', 'Woolen cap & gloves']
  },
  goa: {
    temp: '27°C - 33°C',
    condition: 'Sunny Coastal Breeze',
    precipitation: '10% chance of isolated shower',
    advisory: 'High UV index at noon; stay hydrated and apply SPF 50+ sunscreen.',
    clothing: ['Breathable cottons/linen', 'Swimwear & rash guards', 'UV sunglasses', 'Flip-flops & sandals']
  },
  kerala: {
    temp: '24°C - 31°C',
    condition: 'Tropical Humid & Gentle Mist',
    precipitation: '35% chance of evening rain',
    advisory: 'Lush green conditions; carry a compact umbrella or rain poncho for backwaters.',
    clothing: ['Light airy clothes', 'Quick-dry sandals', 'Waterproof pouch for phones', 'Compact umbrella']
  },
  jaipur: {
    temp: '22°C - 34°C',
    condition: 'Bright & Warm Sun',
    precipitation: '5% chance of rain',
    advisory: 'Dry heat during afternoon fort explorations; wear sunhats and carry electrolyte water.',
    clothing: ['Cotton shirts/kurtas', 'Wide-brim hat', 'Sunscreen', 'Walking sneakers for cobblestone ramps']
  },
  ladakh: {
    temp: '4°C - 16°C',
    condition: 'Crisp High-Altitude Alpine',
    precipitation: 'Low precipitation',
    advisory: 'Thin oxygen and strong sun; mandatory 24-hr rest on arrival for acclimatization.',
    clothing: ['Heavy down jacket', 'Woolen socks', 'Polarized sunglasses', 'Moisturizer & lip balm']
  },
  varanasi: {
    temp: '23°C - 32°C',
    condition: 'Warm Riverine Breeze',
    precipitation: '10% chance of showers',
    advisory: 'Comfortable weather for early morning Ganga boat rides and evening Maha Aarti.',
    clothing: ['Modest traditional cotton wear', 'Slip-on footwear for ghats', 'Scarf/stole', 'Mosquito repellent']
  },
  tokyo: {
    temp: '16°C - 23°C',
    condition: 'Clear & Temperate',
    precipitation: '20% chance of showers',
    advisory: 'Comfortable urban walking weather; metro stations involve significant walking.',
    clothing: ['Smart casual layers', 'High-mileage walking shoes', 'Light trench coat', 'Coin pouch']
  },
  paris: {
    temp: '12°C - 20°C',
    condition: 'Mild with Occasional Drizzle',
    precipitation: '30% chance of light showers',
    advisory: 'Variable European skies; layer up with a stylish cardigan or waterproof jacket.',
    clothing: ['Versatile layers', 'Comfortable leather walking shoes', 'Scarf', 'Compact umbrella']
  }
};

/**
 * Fetch weather for a destination, supporting current weather, 5-day OpenWeatherMap
 * forecast when startDate is within the 5-day window, and seasonal climatology fallback.
 */
async function getDestinationWeather(destinationName, { startDate = null, endDate = null, duration = 3 } = {}) {
  const norm = normalizeDestination(destinationName);
  const cityKey = norm.normalized.toLowerCase();
  const retrievedAt = new Date().toISOString();

  let parsedStart = null;
  if (startDate) {
    const d = new Date(startDate);
    if (!Number.isNaN(d.getTime())) parsedStart = d;
  }

  const now = new Date();
  const fiveDaysFromNow = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
  const isWithinForecastWindow = parsedStart ? (parsedStart >= new Date(now.getTime() - 24 * 60 * 60 * 1000) && parsedStart <= fiveDaysFromNow) : false;
  const isBeyondForecastWindow = parsedStart ? parsedStart > fiveDaysFromNow : false;

  // Try OpenWeatherMap API if API key is present and dates are not beyond 5-day forecast window
  if (process.env.WEATHER_API_KEY && process.env.WEATHER_API_KEY.trim() !== '' && !isBeyondForecastWindow) {
    const apiKey = process.env.WEATHER_API_KEY.trim();
    try {
      if (isWithinForecastWindow) {
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(norm.normalized)}&appid=${apiKey}&units=metric`;
        const fRes = await fetch(forecastUrl);
        if (fRes.ok) {
          const fData = await fRes.json();
          const list = Array.isArray(fData.list) ? fData.list : [];
          const endLimit = endDate && !Number.isNaN(new Date(endDate).getTime())
            ? new Date(endDate)
            : new Date(parsedStart.getTime() + (Math.max(parseInt(duration, 10) || 3, 1) - 1) * 24 * 60 * 60 * 1000);
          const matching = list.filter((item) => {
            const dt = new Date(item.dt * 1000);
            return dt >= new Date(parsedStart.toDateString()) && dt <= new Date(endLimit.getTime() + 24 * 60 * 60 * 1000);
          });
          const sample = matching.length > 0 ? matching : list.slice(0, 8);
          if (sample.length > 0) {
            const temps = sample.map((s) => s.main?.temp).filter((t) => typeof t === 'number');
            const minT = Math.round(Math.min(...temps));
            const maxT = Math.round(Math.max(...temps));
            const hasRain = sample.some((s) => /rain|drizzle|thunderstorm/i.test(s.weather?.[0]?.main || ''));
            const forecastDates = Array.from(new Set(sample.map((s) => new Date(s.dt * 1000).toISOString().slice(0, 10))));
            return {
              source: 'live-api',
              weatherType: 'forecast',
              destination: norm.normalized,
              retrievedAt,
              forecastDates,
              coverageNote: `5-day OpenWeatherMap forecast covering ${forecastDates[0]} to ${forecastDates[forecastDates.length - 1]}.`,
              temp: minT === maxT ? `${minT}°C` : `${minT}°C - ${maxT}°C`,
              condition: sample[0].weather?.[0]?.description || 'Forecast available',
              precipitation: hasRain ? 'Rain expected during forecast window' : 'Low rain probability',
              advisory: hasRain ? 'Rain is forecasted during your travel dates. Pack waterproof gear.' : (maxT > 33 ? 'Warm temperatures forecasted; plan outdoor visits in morning/evening.' : 'Favorable forecast for outdoor sightseeing.'),
              clothing: minT < 15 ? ['Warm layers', 'Jacket', 'Walking shoes'] : hasRain ? ['Raincoat or umbrella', 'Quick-dry footwear', 'Breathable cottons'] : ['Breathable cottons', 'Sunglasses', 'Sun protection']
            };
          }
        }
      } else {
        const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(norm.normalized)}&appid=${apiKey}&units=metric`;
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          return {
            source: 'live-api',
            weatherType: 'current',
            destination: norm.normalized,
            retrievedAt,
            forecastDates: [],
            coverageNote: 'Current live weather observation (not a future date forecast).',
            temp: `${Math.round(data.main.temp)}°C`,
            feelsLike: `${Math.round(data.main.feels_like)}°C`,
            condition: data.weather?.[0]?.description || 'Clear skies',
            humidity: `${data.main.humidity}%`,
            wind: `${Math.round(data.wind.speed * 3.6)} km/h`,
            advisory: data.main.temp > 33 ? 'High temperatures expected. Schedule outdoor visits in morning/evening.' : 'Pleasant weather for outdoor sightseeing.',
            clothing: data.main.temp < 15 ? ['Warm woolen layers', 'Jacket', 'Comfortable walking shoes'] : ['Breathable cottons', 'Sunglasses', 'Sun protection']
          };
        }
      }
    } catch (err) {
      console.warn('Weather API call failed, falling back to seasonal climatology:', err.message);
    }
  }

  // Fallback to rich seasonal climatology
  let climate = SEASONAL_CLIMATE[cityKey];
  if (!climate) {
    for (const [key, val] of Object.entries(SEASONAL_CLIMATE)) {
      if (cityKey.includes(key) || key.includes(cityKey)) {
        climate = val;
        break;
      }
    }
  }

  if (!climate) {
    climate = {
      temp: '22°C - 30°C',
      condition: 'Pleasant & Moderate',
      precipitation: '20% chance of showers',
      advisory: 'Generally good weather for traveling. Carry water and comfortable walking footwear.',
      clothing: ['Comfortable casual cottons', 'Sun protection', 'Walking shoes', 'Light layer for evenings']
    };
  }

  return {
    source: 'seasonal-climatology',
    weatherType: 'seasonal-estimate',
    destination: norm.normalized,
    retrievedAt,
    forecastDates: [],
    coverageNote: isBeyondForecastWindow
      ? 'Travel dates are beyond the 5-day live forecast window; showing estimated seasonal guidance.'
      : 'Estimated seasonal guidance (live weather API unavailable or not configured).',
    temp: climate.temp,
    condition: climate.condition,
    precipitation: climate.precipitation,
    advisory: climate.advisory,
    clothing: climate.clothing
  };
}

module.exports = {
  getDestinationWeather
};
