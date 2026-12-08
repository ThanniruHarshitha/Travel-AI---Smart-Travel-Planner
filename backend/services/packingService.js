/**
 * Smart Packing Checklist Generator (Module 5)
 * Deterministically constructs categorized packing lists based on destination,
 * duration, weather, interests, and planned itinerary activities,
 * while preserving completion state and custom user items.
 */

function mergePackingChecklist(existingChecklist = [], generatedChecklist = []) {
  const existingList = Array.isArray(existingChecklist) ? existingChecklist : [];
  const completedById = new Set();
  const completedByText = new Set();
  const customItems = [];

  existingList.forEach((entry) => {
    if (!entry || !entry.item) return;
    if (entry.completed) {
      if (entry.id) completedById.add(entry.id);
      completedByText.add(String(entry.item).trim().toLowerCase());
    }
    if (String(entry.id || '').startsWith('custom-')) {
      customItems.push(entry);
    }
  });

  const merged = generatedChecklist.map((g) => ({
    ...g,
    completed: completedById.has(g.id) || completedByText.has(String(g.item).trim().toLowerCase())
  }));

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

function generatePackingChecklist({
  destination = '',
  country = '',
  duration = 3,
  travelers = 'solo',
  interests = [],
  weather = null,
  itinerary = null,
  existingChecklist = null
}) {
  const destLower = `${destination || ''} ${country || ''}`.toLowerCase();
  const interestList = Array.isArray(interests) ? interests : [];
  const days = Math.max(parseInt(duration, 10) || 3, 1);

  const activityText = Array.isArray(itinerary)
    ? itinerary
        .flatMap((d) => (Array.isArray(d?.activities) ? d.activities : []))
        .map((a) => `${a?.title || ''} ${a?.description || ''}`)
        .join(' ')
        .toLowerCase()
    : '';

  const checklist = [
    // 1. Documents & Money
    { id: 'doc-1', item: 'Government Photo ID / Passport & Aadhaar', category: 'Documents', completed: false },
    { id: 'doc-2', item: 'Flight / Train / Bus e-Tickets & Hotel Confirmations', category: 'Documents', completed: false },
    { id: 'doc-3', item: 'UPI-enabled Phone & Emergency Cash (₹1,500 - ₹3,000)', category: 'Documents', completed: false },
    { id: 'doc-4', item: 'Debit / Credit Cards (Enable contactless & travel mode)', category: 'Documents', completed: false },

    // 2. Electronics & Gadgets
    { id: 'elec-1', item: 'Smartphone & Fast Charger', category: 'Electronics', completed: false },
    { id: 'elec-2', item: 'High-Capacity Power Bank (10,000 - 20,000 mAh)', category: 'Electronics', completed: false },
    { id: 'elec-3', item: 'Earphones / Noise-canceling headphones', category: 'Electronics', completed: false },

    // 3. Toiletries & Medical
    { id: 'toil-1', item: 'Travel-size Toothbrush, Toothpaste & Floss', category: 'Toiletries', completed: false },
    { id: 'toil-2', item: 'SPF 50+ Broad Spectrum Sunscreen & Lip Balm', category: 'Toiletries', completed: false },
    { id: 'toil-3', item: 'Basic First Aid & Meds (Paracetamol, Antacid, Band-aids, ORS)', category: 'Toiletries', completed: false },
    { id: 'toil-4', item: 'Hand Sanitizer & Pocket Wet Wipes', category: 'Toiletries', completed: false },

    // 4. Apparel (Standard based on days)
    { id: 'app-1', item: `${days + 1} Sets of Innerwear & Quick-Dry Undergarments`, category: 'Clothing', completed: false },
    { id: 'app-2', item: `${Math.min(days, 7)} Casual T-Shirts / Shirts / Tops`, category: 'Clothing', completed: false },
    { id: 'app-3', item: 'Comfortable Jeans / Chinos / Trek Pants (2 pairs)', category: 'Clothing', completed: false },
    { id: 'app-4', item: 'Worn-in walking sneakers / sports shoes', category: 'Clothing', completed: false },
    { id: 'app-5', item: 'Sleepwear / Loungewear', category: 'Clothing', completed: false }
  ];

  // Weather-driven deterministic rules (only when weather data is available)
  if (weather && typeof weather === 'object') {
    const condText = `${weather.condition || ''} ${weather.precipitation || ''} ${weather.advisory || ''}`.toLowerCase();
    const tempNums = String(weather.temp || '').match(/-?\d+/g)?.map(Number) || [];
    const minTemp = tempNums.length > 0 ? Math.min(...tempNums) : null;
    const maxTemp = tempNums.length > 0 ? Math.max(...tempNums) : null;

    if (/rain|shower|drizzle|monsoon|thunderstorm/i.test(condText)) {
      checklist.push(
        { id: 'wx-rain-1', item: 'Compact Umbrella or Waterproof Raincoat / Poncho', category: 'Gear', completed: false },
        { id: 'wx-rain-2', item: 'Waterproof Bag / Rain Cover for Electronics', category: 'Accessories', completed: false }
      );
    }
    if ((minTemp !== null && minTemp <= 15) || /cold|alpine|snow|brisk/i.test(condText)) {
      checklist.push(
        { id: 'wx-cold-1', item: 'Thermal Base Layers & Warm Fleece / Jacket', category: 'Clothing', completed: false },
        { id: 'wx-cold-2', item: 'Woolen Beanie & Insulated Gloves', category: 'Clothing', completed: false }
      );
    }
    if ((maxTemp !== null && maxTemp >= 30) || /hot|warm sun|high uv/i.test(condText)) {
      checklist.push(
        { id: 'wx-hot-1', item: 'Wide-Brim Sun Hat / Cap & UV Sunglasses', category: 'Accessories', completed: false },
        { id: 'wx-hot-2', item: 'Reusable Insulated Water Bottle (1L)', category: 'Gear', completed: false }
      );
    }
  }

  // Mountain / Cold destinations
  if (destLower.includes('manali') || destLower.includes('ladakh') || destLower.includes('leh') || destLower.includes('shimla') || destLower.includes('darjeeling')) {
    checklist.push(
      { id: 'spec-cold-1', item: 'Thermal Base Layers (top & bottom)', category: 'Clothing', completed: false },
      { id: 'spec-cold-2', item: 'Fleece Pullover & Windproof Outer Jacket', category: 'Clothing', completed: false },
      { id: 'spec-cold-3', item: 'Woolen Beanie / Balaclava & Insulated Gloves', category: 'Clothing', completed: false },
      { id: 'spec-cold-4', item: 'Heavy Woolen Socks (2-3 pairs)', category: 'Clothing', completed: false },
      { id: 'spec-cold-5', item: 'High-Altitude Cold Cream & Extra Moisturizer', category: 'Toiletries', completed: false }
    );
  }

  // Beach / Coastal destinations or beach activities
  if (destLower.includes('goa') || destLower.includes('gokarna') || destLower.includes('kerala') || destLower.includes('pondicherry') || destLower.includes('bali') || /beach|swim|snorkel|kayak|coast/i.test(activityText)) {
    checklist.push(
      { id: 'spec-beach-1', item: 'Quick-dry Swimwear / Boardshorts / Rash guard', category: 'Clothing', completed: false },
      { id: 'spec-beach-2', item: 'UV Polarized Sunglasses', category: 'Accessories', completed: false },
      { id: 'spec-beach-3', item: 'Waterproof phone dry bag / pouch', category: 'Accessories', completed: false },
      { id: 'spec-beach-4', item: 'Flip-flops / Water sandals', category: 'Clothing', completed: false },
      { id: 'spec-beach-5', item: 'Microfiber quick-dry beach towel', category: 'Accessories', completed: false }
    );
  }

  // Cultural & Heritage / Temples
  if (destLower.includes('varanasi') || destLower.includes('jaipur') || destLower.includes('udaipur') || interestList.some(i => /culture|temple|history/i.test(i)) || /temple|ghat|mosque|cathedral/i.test(activityText)) {
    checklist.push(
      { id: 'spec-cult-1', item: 'Modest temple attire (shoulders & knees covered)', category: 'Clothing', completed: false },
      { id: 'spec-cult-2', item: 'Cotton Scarf / Stole / Dupatta for temple entries', category: 'Clothing', completed: false },
      { id: 'spec-cult-3', item: 'Easy slip-on shoes / sandals (easy removal at ghats/temples)', category: 'Clothing', completed: false }
    );
  }

  // Adventure & Trekking
  if (interestList.some(i => /adventure|trek|nature/i.test(i)) || /trek|hike|waterfall|trail|camping/i.test(activityText)) {
    checklist.push(
      { id: 'spec-adv-1', item: 'High-traction trekking shoes with ankle support', category: 'Gear', completed: false },
      { id: 'spec-adv-2', item: 'Daypack backpack (20-30L) with rain cover', category: 'Gear', completed: false },
      { id: 'spec-adv-3', item: 'Reusable insulated water bottle & energy bars', category: 'Gear', completed: false }
    );
  }

  // Deduplicate generated items by normalized item name
  const unique = [];
  const seen = new Set();
  checklist.forEach((entry) => {
    const norm = entry.item.trim().toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      unique.push(entry);
    }
  });

  return existingChecklist ? mergePackingChecklist(existingChecklist, unique) : unique;
}

module.exports = {
  generatePackingChecklist,
  mergePackingChecklist
};
