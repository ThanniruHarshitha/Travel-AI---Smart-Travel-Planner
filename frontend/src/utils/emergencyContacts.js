/**
 * Verified Emergency Contact Directory & Unsupported-Country Fallback (Stage 7.4)
 */

const VERIFIED_CONTACTS = {
  india: {
    country: 'India',
    supported: true,
    source: 'India National Emergency Response System (NERS) & Ministry of Tourism',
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
    source: 'US Federal Emergency Communications (911)',
    contacts: [
      { label: 'Police / Fire / Medical', number: '911' }
    ]
  },
  singapore: {
    country: 'Singapore',
    supported: true,
    source: 'Singapore Civil Defence Force & Police Force',
    contacts: [
      { label: 'Police', number: '999' },
      { label: 'Ambulance / Fire', number: '995' }
    ]
  }
};

export function getEmergencyContactsForCountry(country = 'India') {
  const norm = String(country || '').trim().toLowerCase();
  if (norm === 'united states' || norm === 'us' || norm === 'usa') {
    return {
      ...VERIFIED_CONTACTS.usa,
      disclaimer: 'TravelAI does not dispatch emergency services. Dial local emergency numbers directly in an urgent situation.'
    };
  }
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
    contacts: [],
    fallbackMessage: `Verified country-specific emergency numbers are not stored for ${country || 'this destination'}. Consult official local government portals, your accommodation front desk, or your embassy for local emergency numbers.`,
    disclaimer: 'TravelAI does not dispatch emergency services and does not invent unverified emergency numbers.'
  };
}
