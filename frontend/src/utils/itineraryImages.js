/**
 * Representative Destination Images with Wikimedia Commons Attribution (Stage 7.5)
 * Never labels an unrelated image as a specific attraction.
 */

const DESTINATION_MEDIA = {
  goa: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Palolem_Beach%2C_Goa.jpg/640px-Palolem_Beach%2C_Goa.jpg',
    caption: 'Representative view of Goa coastline',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  },
  jaipur: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg/640px-East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg',
    caption: 'Representative view of Jaipur heritage architecture',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  },
  manali: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/03/Manali_City.jpg/640px-Manali_City.jpg',
    caption: 'Representative view of Manali valley',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  },
  varanasi: {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0e/Varanasi_ghats_at_dawn.jpg/640px-Varanasi_ghats_at_dawn.jpg',
    caption: 'Representative view of Varanasi riverfront ghats',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  }
};

export function getRepresentativeDestinationImage(destination = '') {
  const key = String(destination || '').trim().toLowerCase();
  const matchKey = Object.keys(DESTINATION_MEDIA).find((k) => key.includes(k));
  return matchKey ? DESTINATION_MEDIA[matchKey] : null;
}
