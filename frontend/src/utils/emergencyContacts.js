/**
 * Verified Emergency Contact Directory & Unsupported-Country Fallback (Stage 7.4)
 */

const VERIFIED_CONTACTS = {
  india: {
    country: 'India',
    supported: true,
    source: 'India National Emergency Response System (112.gov.in)',
    sourceUrl: 'https://112.gov.in/',
    contacts: [
      { label: 'All-in-One Emergency (ERSS)', number: '112' },
      { label: 'Police', number: '100' },
      { label: 'Ambulance', number: '108' },
      { label: 'Fire', number: '101' },
      { label: 'Tourist Helpline (24x7)', number: '1363' },
      { label: 'Women Helpline', number: '1091' }
    ]
  },
  france: {
    country: 'France',
    supported: true,
    source: 'European Union 112 & French Public Emergency Services',
    sourceUrl: 'https://digital-strategy.ec.europa.eu/en/policies/112',
    contacts: [
      { label: 'European Emergency', number: '112' },
      { label: 'Medical Emergency (SAMU)', number: '15' },
      { label: 'Police', number: '17' },
      { label: 'Fire Brigade', number: '18' }
    ]
  },
  usa: {
    country: 'United States',
    supported: true,
    source: 'US Federal Emergency Communications (911.gov)',
    sourceUrl: 'https://www.911.gov/',
    contacts: [
      { label: 'Police / Fire / Medical', number: '911' }
    ]
  },
  singapore: {
    country: 'Singapore',
    supported: true,
    source: 'Singapore Police Force & SCDF',
    sourceUrl: 'https://www.police.gov.sg/',
    contacts: [
      { label: 'Police', number: '999' },
      { label: 'Ambulance / Fire', number: '995' }
    ]
  },
  uk: {
    country: 'United Kingdom',
    supported: true,
    source: 'UK Government Emergency Services (gov.uk)',
    sourceUrl: 'https://www.gov.uk/guidance/999-and-112-the-uks-national-emergency-numbers',
    contacts: [
      { label: 'Police / Ambulance / Fire', number: '999' },
      { label: 'European Emergency', number: '112' }
    ]
  },
  japan: {
    country: 'Japan',
    supported: true,
    source: 'JNTO & Fire and Disaster Management Agency',
    sourceUrl: 'https://www.japan.travel/en/plan/emergencies/',
    contacts: [
      { label: 'Police', number: '110' },
      { label: 'Ambulance / Fire', number: '119' }
    ]
  },
  uae: {
    country: 'United Arab Emirates',
    supported: true,
    source: 'Official UAE Government Portal (u.ae)',
    sourceUrl: 'https://u.ae/en/information-and-services/justice-safety-and-the-law/handling-emergencies',
    contacts: [
      { label: 'Police', number: '999' },
      { label: 'Ambulance', number: '998' },
      { label: 'Fire', number: '997' }
    ]
  },
  thailand: {
    country: 'Thailand',
    supported: true,
    source: 'Tourism Authority of Thailand',
    sourceUrl: 'https://www.tourismthailand.org/Plan-Your-Trip/Emergency-Numbers',
    contacts: [
      { label: 'Tourist Police', number: '1155' },
      { label: 'Police', number: '191' },
      { label: 'Medical Emergency', number: '1669' }
    ]
  },
  indonesia: {
    country: 'Indonesia',
    supported: true,
    source: 'Ministry of Tourism Indonesia',
    sourceUrl: 'https://www.indonesia.travel/gb/en/general-information/emergency-numbers',
    contacts: [
      { label: 'National Emergency', number: '112' },
      { label: 'Police', number: '110' },
      { label: 'Ambulance', number: '118' }
    ]
  },
  nepal: {
    country: 'Nepal',
    supported: true,
    source: 'Nepal Police & Tourist Police',
    sourceUrl: 'https://www.nepalpolice.gov.np/',
    contacts: [
      { label: 'Police', number: '100' },
      { label: 'Tourist Police', number: '1144' },
      { label: 'Ambulance', number: '102' }
    ]
  },
  australia: {
    country: 'Australia',
    supported: true,
    source: 'Australian Government Triple Zero',
    sourceUrl: 'https://www.triplezero.gov.au/',
    contacts: [
      { label: 'Police / Fire / Ambulance', number: '000' }
    ]
  },
  canada: {
    country: 'Canada',
    supported: true,
    source: 'CRTC Emergency Services',
    sourceUrl: 'https://crtc.gc.ca/eng/phone/911.htm',
    contacts: [
      { label: 'Police / Fire / Medical', number: '911' }
    ]
  },
  switzerland: {
    country: 'Switzerland',
    supported: true,
    source: 'Swiss Authorities Online (ch.ch)',
    sourceUrl: 'https://www.ch.ch/en/safety-and-justice/emergency-numbers',
    contacts: [
      { label: 'European Emergency', number: '112' },
      { label: 'Police', number: '117' },
      { label: 'Fire', number: '118' },
      { label: 'Ambulance', number: '144' }
    ]
  },
  italy: {
    country: 'Italy',
    supported: true,
    source: 'European Union 112',
    sourceUrl: 'https://digital-strategy.ec.europa.eu/en/policies/112',
    contacts: [{ label: 'European Emergency', number: '112' }]
  },
  spain: {
    country: 'Spain',
    supported: true,
    source: 'European Union 112',
    sourceUrl: 'https://digital-strategy.ec.europa.eu/en/policies/112',
    contacts: [{ label: 'European Emergency', number: '112' }]
  },
  germany: {
    country: 'Germany',
    supported: true,
    source: 'European Union 112',
    sourceUrl: 'https://digital-strategy.ec.europa.eu/en/policies/112',
    contacts: [
      { label: 'European Emergency / Fire / Medical', number: '112' },
      { label: 'Police', number: '110' }
    ]
  }
};

const COUNTRY_ALIASES = {
  'united states': 'usa',
  'us': 'usa',
  'united kingdom': 'uk',
  'great britain': 'uk',
  'england': 'uk',
  'united arab emirates': 'uae'
};

export function getEmergencyContactsForCountry(country = 'India') {
  const raw = String(country || '').trim().toLowerCase();
  const norm = COUNTRY_ALIASES[raw] || raw;
  if (VERIFIED_CONTACTS[norm]) {
    return {
      ...VERIFIED_CONTACTS[norm],
      disclaimer: 'TravelAI does not dispatch emergency services. Dial local emergency numbers directly in an urgent situation.'
    };
  }

  return {
    country: country || 'Selected Destination',
    supported: false,
    source: 'Official local government & embassy directory required',
    sourceUrl: null,
    contacts: [],
    fallbackMessage: `Verified country-specific emergency numbers are not stored for ${country || 'this destination'}. Consult official local government portals, your accommodation front desk, or your embassy for local emergency numbers.`,
    disclaimer: 'TravelAI does not dispatch emergency services and does not invent unverified emergency numbers.'
  };
}
