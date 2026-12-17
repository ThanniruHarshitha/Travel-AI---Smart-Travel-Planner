/**
 * Centralized Representative Destination Images (Stage 8.11)
 * Uses destination (never source city) and never labels an unrelated image as a specific attraction.
 */

const DESTINATION_MEDIA = {
  goa: {
    url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Goa coastline',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  jaipur: {
    url: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Jaipur heritage architecture',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  manali: {
    url: 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Manali valley',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  varanasi: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Dasaswamedh_ghat-varanasi_india-andres_larin.jpg/960px-Dasaswamedh_ghat-varanasi_india-andres_larin.jpg',
    caption: 'Representative view of Dashashwamedh Ghat, Varanasi',
    attribution: 'Wikimedia Commons (Saaremees)',
    license: 'CC BY-SA 4.0',
    isRepresentative: true
  },
  kerala: {
    url: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Kerala backwaters',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  ladakh: {
    url: 'https://images.unsplash.com/photo-1581793745862-99fde7fa73d2?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Ladakh mountains & lakes',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  udaipur: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Evening_view%2C_City_Palace%2C_Udaipur.jpg/960px-Evening_view%2C_City_Palace%2C_Udaipur.jpg',
    caption: 'Representative view of City Palace and Lake Pichola, Udaipur',
    attribution: 'Wikimedia Commons (Geri)',
    license: 'CC BY-SA 2.0',
    isRepresentative: true
  },
  paris: {
    url: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Paris',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  singapore: {
    url: 'https://images.unsplash.com/photo-1525625293386-3f8f99389edd?auto=format&fit=crop&w=900&q=80',
    caption: 'Representative view of Singapore skyline',
    attribution: 'Unsplash',
    license: 'Unsplash License',
    isRepresentative: true
  },
  srisailam: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Srisailam.jpg/500px-Srisailam.jpg',
    caption: 'Representative view of Srisailam',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  },
  tirupati: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Tirumala_090615.jpg/500px-Tirumala_090615.jpg',
    caption: 'Representative view of Tirumala / Tirupati',
    attribution: 'Wikimedia Commons',
    license: 'CC BY-SA',
    isRepresentative: true
  }
};

const DYNAMIC_MEDIA_CACHE = new Map();

export function getRepresentativeDestinationImage(destination = '') {
  const key = String(destination || '').trim().toLowerCase();
  if (!key) return null;
  const matchKey = Object.keys(DESTINATION_MEDIA).find((k) => key.includes(k));
  if (matchKey) return DESTINATION_MEDIA[matchKey];
  if (DYNAMIC_MEDIA_CACHE.has(key)) return DYNAMIC_MEDIA_CACHE.get(key);
  return null;
}

export async function resolveDestinationImageAsync(destination = '') {
  const clean = String(destination || '').trim();
  if (!clean) return null;
  const syncHit = getRepresentativeDestinationImage(clean);
  if (syncHit) return syncHit;

  const key = clean.toLowerCase();
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`,
      { signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined }
    );
    if (!res.ok) {
      DYNAMIC_MEDIA_CACHE.set(key, null);
      return null;
    }
    const data = await res.json();
    const thumb = data?.thumbnail?.source || null;
    if (!thumb || data?.type === 'disambiguation') {
      DYNAMIC_MEDIA_CACHE.set(key, null);
      return null;
    }
    const media = {
      url: thumb,
      caption: `Representative view of ${clean}`,
      attribution: 'Wikimedia Commons / Wikipedia',
      license: 'CC / Public',
      isRepresentative: true
    };
    DYNAMIC_MEDIA_CACHE.set(key, media);
    return media;
  } catch {
    return null;
  }
}
