const COUNTRY_ALIASES = {
  India: [
    'India', 'Bharat', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
    'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
    'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
    'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
    'Uttarakhand', 'West Bengal', 'Chandigarh', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Puducherry'
  ],
  Australia: ['Australia'],
  'United States': ['United States', 'United States of America', 'USA', 'U.S.A.'],
  Canada: ['Canada'],
  'United Kingdom': ['United Kingdom', 'UK', 'U.K.', 'Great Britain', 'England', 'Scotland', 'Wales'],
  France: ['France'],
  Germany: ['Germany'],
  Japan: ['Japan'],
  Singapore: ['Singapore'],
  'United Arab Emirates': ['United Arab Emirates', 'UAE', 'Dubai'],
  Nepal: ['Nepal'],
  'Sri Lanka': ['Sri Lanka', 'Ceylon'],
  Thailand: ['Thailand'],
  Indonesia: ['Indonesia'],
  Italy: ['Italy'],
  Spain: ['Spain'],
  Switzerland: ['Switzerland']
};

const CITY_COUNTRIES = {
  Ahmedabad: 'India',
  Amritsar: 'India',
  Bengaluru: 'India',
  Bangalore: 'India',
  Bhopal: 'India',
  Bhubaneswar: 'India',
  Chandigarh: 'India',
  Chennai: 'India',
  Delhi: 'India',
  Goa: 'India',
  Guwahati: 'India',
  Hyderabad: 'India',
  Indore: 'India',
  Jaipur: 'India',
  Kochi: 'India',
  Kolkata: 'India',
  Lucknow: 'India',
  Madurai: 'India',
  Manali: 'India',
  Mumbai: 'India',
  Mysuru: 'India',
  NewDelhi: 'India',
  Patna: 'India',
  Pune: 'India',
  Rishikesh: 'India',
  Shimla: 'India',
  Srinagar: 'India',
  Srisailam: 'India',
  Tirupati: 'India',
  Tirupathi: 'India',
  Udaipur: 'India',
  Varanasi: 'India',
  Visakhapatnam: 'India',
  Bangkok: 'Thailand',
  Colombo: 'Sri Lanka',
  Dubai: 'United Arab Emirates',
  Kathmandu: 'Nepal',
  London: 'United Kingdom',
  NewYork: 'United States',
  Paris: 'France',
  Singapore: 'Singapore',
  Sydney: 'Australia',
  Tokyo: 'Japan',
  Toronto: 'Canada',
  Zurich: 'Switzerland'
};

const ISLAND_TERRITORIES = new Set([
  'andaman', 'andaman islands', 'andaman and nicobar islands', 'port blair',
  'lakshadweep', 'agatti', 'kavaratti'
]);

const normalizeLocation = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const containsPhrase = (location, alias) => {
  const normalizedAlias = normalizeLocation(alias);
  return normalizedAlias && ` ${location} `.includes(` ${normalizedAlias} `);
};

const countryNameIndex = new Map();
for (const [country, aliases] of Object.entries(COUNTRY_ALIASES)) {
  for (const alias of aliases) countryNameIndex.set(normalizeLocation(alias), country);
}

export function getKnownLocationCountry(value) {
  const location = normalizeLocation(value);
  if (!location) return null;

  for (const [alias, country] of countryNameIndex.entries()) {
    if (containsPhrase(location, alias)) return country;
  }

  for (const [city, country] of Object.entries(CITY_COUNTRIES)) {
    if (containsPhrase(location, city.replace(/([a-z])([A-Z])/g, '$1 $2'))) return country;
  }

  return null;
}

export function isIndiaSupportedTransportRoute(origin, destination) {
  const normOrigin = normalizeLocation(origin);
  const normDest = normalizeLocation(destination);

  for (const island of ISLAND_TERRITORIES) {
    if (` ${normOrigin} `.includes(` ${island} `) || ` ${normDest} `.includes(` ${island} `)) {
      return {
        supported: false,
        originCountry: 'India',
        destinationCountry: 'India',
        reason: 'Direct overland train/bus routes are not available for island territories.'
      };
    }
  }

  const originCountry = getKnownLocationCountry(origin);
  const destinationCountry = getKnownLocationCountry(destination);
  const supported = Boolean(originCountry === 'India' && destinationCountry === 'India');

  return {
    supported,
    originCountry,
    destinationCountry,
    reason: supported
      ? null
      : 'Direct Indian rail/bus discovery is only supported for verified mainland India corridors.'
  };
}
