/**
 * Smart Packing Checklist Generator (Module 5)
 * Dynamically constructs categorized packing lists based on destination, duration, weather, and interests.
 */

function generatePackingChecklist({
  destination = '',
  duration = 3,
  travelers = 'solo',
  interests = [],
  weather = null
}) {
  const destLower = (destination || '').toLowerCase();
  const interestList = Array.isArray(interests) ? interests : [];
  const days = Math.max(parseInt(duration, 10) || 3, 1);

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
    { id: 'app-2', item: `${Math.min(days, 5)} Casual T-Shirts / Shirts / Tops`, category: 'Clothing', completed: false },
    { id: 'app-3', item: 'Comfortable Jeans / Chinos / Trek Pants (2 pairs)', category: 'Clothing', completed: false },
    { id: 'app-4', item: 'Worn-in walking sneakers / sports shoes', category: 'Clothing', completed: false },
    { id: 'app-5', item: 'Sleepwear / Loungewear', category: 'Clothing', completed: false }
  ];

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

  // Beach / Coastal destinations
  if (destLower.includes('goa') || destLower.includes('gokarna') || destLower.includes('kerala') || destLower.includes('pondicherry') || destLower.includes('bali')) {
    checklist.push(
      { id: 'spec-beach-1', item: 'Quick-dry Swimwear / Boardshorts / Rash guard', category: 'Clothing', completed: false },
      { id: 'spec-beach-2', item: 'UV Polarized Sunglasses', category: 'Accessories', completed: false },
      { id: 'spec-beach-3', item: 'Waterproof phone dry bag / pouch', category: 'Accessories', completed: false },
      { id: 'spec-beach-4', item: 'Flip-flops / Water sandals', category: 'Clothing', completed: false },
      { id: 'spec-beach-5', item: 'Microfiber quick-dry beach towel', category: 'Accessories', completed: false }
    );
  }

  // Cultural & Heritage / Temples
  if (destLower.includes('varanasi') || destLower.includes('jaipur') || destLower.includes('udaipur') || interestList.some(i => /culture|temple|history/i.test(i))) {
    checklist.push(
      { id: 'spec-cult-1', item: 'Modest temple attire (shoulders & knees covered)', category: 'Clothing', completed: false },
      { id: 'spec-cult-2', item: 'Cotton Scarf / Stole / Dupatta for temple entries', category: 'Clothing', completed: false },
      { id: 'spec-cult-3', item: 'Easy slip-on shoes / sandals (easy removal at ghats/temples)', category: 'Clothing', completed: false }
    );
  }

  // Adventure & Trekking
  if (interestList.some(i => /adventure|trek|nature/i.test(i))) {
    checklist.push(
      { id: 'spec-adv-1', item: 'High-traction trekking shoes with ankle support', category: 'Gear', completed: false },
      { id: 'spec-adv-2', item: 'Daypack backpack (20-30L) with rain cover', category: 'Gear', completed: false },
      { id: 'spec-adv-3', item: 'Reusable insulated water bottle & energy bars', category: 'Gear', completed: false }
    );
  }

  return checklist;
}

module.exports = {
  generatePackingChecklist
};
