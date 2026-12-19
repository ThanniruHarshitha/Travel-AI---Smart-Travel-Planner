const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  allocateAdaptiveBudget,
  allocateSelectiveEnhancedBudget,
  validateAndOptimizeBudget,
  calculateBudgetOnly,
  buildAllocationFromEffectiveChoices,
  resolveJourneyBudgetContext
} = require('../services/budgetService');
const { finalizeItinerary } = require('../services/itineraryFinalizer');
const { reconcileSubgroupBudgets } = require('../services/subgroupService');
const { refineTripPlan } = require('../services/aiService');

describe('Phase 2.2 Financial Lifecycle & Misc Buffer Regression Suite (FL01-FL16)', () => {
  const mixedStrictChoices = {
    stay: 'Hostel / Homestay', // budget: 0.05
    food: 'Regional Cafes & Bistros', // moderate: 0.08
    transport: 'Private Cabs / Scooter Rental' // moderate: 0.08
  };

  it('FL01-FL02: Exact INR 19,500 near-ceiling mixed-tier strict fixture preserves 0.05 misc and 19,425 total across reconstruction', () => {
    const alloc = allocateAdaptiveBudget({ preferredTier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR' });
    assert.equal(alloc.effectiveRates.miscBufferRatio, 0.05);
    const itin = [{ day: 1, activities: [{ title: 'Balloon', estimatedCost: '₹2,500' }] }, { day: 2, activities: [] }, { day: 3, activities: [] }, { day: 4, activities: [] }];
    const initial = validateAndOptimizeBudget({ plan: { itinerary: itin }, tier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR', optimize: true, allocation: alloc });
    assert.equal(initial.components.total, 19425);
    assert.equal(initial.isBudgetFeasible, true);

    const recon = buildAllocationFromEffectiveChoices(initial.effectiveChoices, 'INR', initial.components, 1, 4, { planType: 'strict' });
    assert.equal(recon.effectiveRates.miscBufferRatio, 0.05);
    const recalc = calculateBudgetOnly({ plan: { itinerary: itin }, tier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR', allocation: recon });
    assert.equal(recalc.components.total, 19425);
    assert.equal(recalc.isBudgetFeasible, true);
  });

  it('FL03: Uniform-tier strict plan retains uniform buffer ratio (0.08)', () => {
    const alloc = buildAllocationFromEffectiveChoices({
      stay: '3-star boutique / haveli',
      food: 'Regional cafes & bistros',
      transport: 'Private cabs / scooter rental'
    }, 'INR', null, 2, 3, { planType: 'strict' });
    assert.equal(alloc.effectiveRates.miscBufferRatio, 0.08);
  });

  it('FL04: Enhanced plan with differing component buffer ratios retains Math.max policy', () => {
    const enh = allocateSelectiveEnhancedBudget({
      primaryAllocation: { stayTier: 'budget', foodTier: 'moderate', transportTier: 'moderate' },
      primaryTotal: 18060,
      travelerCount: 1,
      duration: 4,
      currency: 'INR'
    });
    const reconEnh = buildAllocationFromEffectiveChoices(enh.effectiveChoices, 'INR', enh.components, 1, 4, { planType: 'enhanced' });
    assert.equal(reconEnh.effectiveRates.miscBufferRatio, enh.effectiveRates.miscBufferRatio);

    const mixedEnh = buildAllocationFromEffectiveChoices(mixedStrictChoices, 'INR', null, 1, 4, { planType: 'enhanced' });
    assert.equal(mixedEnh.effectiveRates.miscBufferRatio, 0.08);
  });

  it('FL05: USD mixed-tier strict vs enhanced reconstruction', () => {
    const strictUsd = buildAllocationFromEffectiveChoices(mixedStrictChoices, 'USD', null, 1, 4, { planType: 'strict' });
    const enhUsd = buildAllocationFromEffectiveChoices(mixedStrictChoices, 'USD', null, 1, 4, { planType: 'enhanced' });
    assert.equal(strictUsd.effectiveRates.miscBufferRatio, 0.05);
    assert.equal(enhUsd.effectiveRates.miscBufferRatio, 0.08);
  });

  it('FL06-FL07: Exact budget-boundary equality passes; +1 unit above budget is flagged infeasible (not silently clamped)', () => {
    // 1 pax, 2d, floor: stay=600, food=700, trans=500 -> sub=1800, misc=90 -> 1890
    const alloc = allocateAdaptiveBudget({ preferredTier: 'budget', maxBudget: 1890, travelerCount: 1, duration: 2, currency: 'INR' });
    const eq = calculateBudgetOnly({ plan: { itinerary: [{ day: 1, activities: [] }, { day: 2, activities: [] }] }, tier: 'budget', maxBudget: 1890, travelerCount: 1, duration: 2, currency: 'INR', allocation: alloc });
    assert.equal(eq.components.total, 1890);
    assert.equal(eq.isBudgetFeasible, true);

    const over = calculateBudgetOnly({ plan: { itinerary: [{ day: 1, activities: [{ title: 'Museum', estimatedCost: '₹1' }] }, { day: 2, activities: [] }] }, tier: 'budget', maxBudget: 1890, travelerCount: 1, duration: 2, currency: 'INR', allocation: alloc });
    assert.equal(over.components.total, 1891);
    assert.equal(over.isBudgetFeasible, false);
    assert.equal(over.budgetShortfall, 1);
  });

  it('FL08-FL10: Unchanged recalculation, changed activity recalculation, and save/retrieval JSON round-trip', () => {
    const itin = [{ day: 1, activities: [{ title: 'Fort', estimatedCost: '₹500' }] }, { day: 2, activities: [] }, { day: 3, activities: [] }, { day: 4, activities: [] }];
    const alloc = buildAllocationFromEffectiveChoices(mixedStrictChoices, 'INR', null, 1, 4, { planType: 'strict' });
    const base = calculateBudgetOnly({ plan: { itinerary: itin }, tier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR', allocation: alloc });
    const saved = JSON.parse(JSON.stringify(base));
    const retrievedAlloc = buildAllocationFromEffectiveChoices(saved.effectiveChoices, 'INR', saved.components, 1, 4, { planType: 'strict' });
    const retrieved = calculateBudgetOnly({ plan: { itinerary: itin }, tier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR', allocation: retrievedAlloc });
    assert.equal(retrieved.components.total, base.components.total);

    const editedItin = [{ day: 1, activities: [{ title: 'Fort', estimatedCost: '₹1,000' }] }, { day: 2, activities: [] }, { day: 3, activities: [] }, { day: 4, activities: [] }];
    const changed = calculateBudgetOnly({ plan: { itinerary: editedItin }, tier: 'moderate', maxBudget: 19500, travelerCount: 1, duration: 4, currency: 'INR', allocation: retrievedAlloc });
    assert.equal(changed.components.total, 17850); // (16000+1000)*1.05
  });

  it('FL11-FL12: Financially unchanged vs changed procedural refinement (GROQ_API_KEY unset in isolated check)', async () => {
    const prevKey = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    try {
      const existing = {
        destination: 'Jaipur',
        duration: 4,
        budget: 'moderate',
        planType: 'strict',
        travelerCount: 1,
        currency: 'INR',
        maxBudget: 19500,
        itinerary: [{ day: 1, activities: [{ time: 'Morning', title: 'Fort', estimatedCost: '₹500' }] }, { day: 2, activities: [] }, { day: 3, activities: [] }, { day: 4, activities: [] }]
      };
      const unchanged = await refineTripPlan({ existingItinerary: existing, instruction: 'adjust wording slightly' });
      assert.equal(unchanged.estimatedCost.components.total, 17325); // (16000+500)*1.05

      const cheaper = await refineTripPlan({ existingItinerary: existing, instruction: 'make it cheap budget' });
      assert.equal(cheaper.estimatedCost.components.total, 16905); // (16000+100)*1.05
    } finally {
      if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey;
    }
  });

  it('FL13: Destination-only and complete-journey accounting preserve strict policy', () => {
    const jCtx = resolveJourneyBudgetContext({ source: 'Hyderabad', destination: 'Goa', travelerCount: 2, duration: 4, preferredTier: 'moderate', currency: 'INR', maxBudget: 35000, transportPreference: 'train', journeyType: 'round_trip', includeIntercityInBudget: true });
    assert.equal(jCtx.feasible, true);
    const alloc = allocateAdaptiveBudget({ preferredTier: 'moderate', maxBudget: jCtx.availableDestinationBudget, travelerCount: 2, duration: 4, currency: 'INR' });
    const calc = calculateBudgetOnly({ plan: { itinerary: [] }, tier: 'moderate', maxBudget: jCtx.availableDestinationBudget, travelerCount: 2, duration: 4, currency: 'INR', allocation: alloc, journeyContext: jCtx.journeyContext });
    assert.equal(calc.budgetScope, 'complete_journey');
    assert.equal(calc.components.intercity, jCtx.reservedJourneyCost);
  });

  it('FL14: Legacy itinerary reconstruction (omitted options) defaults safely to strict Math.min policy', () => {
    const legacy = buildAllocationFromEffectiveChoices(mixedStrictChoices, 'INR', { misc: 800, subtotal: 16000 }, 1, 4);
    assert.equal(legacy.effectiveRates.miscBufferRatio, 0.05);
  });

  it('FL15: Group financial recalculation maintains zero minor-unit drift', () => {
    const rec = reconcileSubgroupBudgets({
      groupTrip: { duration: 3, currency: 'INR', budget: 'moderate', members: [{ user: 'u1', name: 'A', preferences: {} }, { user: 'u2', name: 'B', preferences: {} }, { user: 'u3', name: 'C', preferences: {} }] },
      proposal: { itinerary: [], estimatedCost: { intercityCost: 0 } },
      subgroups: [{ memberIds: ['u1', 'u2'] }, { memberIds: ['u3'] }]
    });
    const sum = Number(rec.memberTotals.reduce((s, m) => s + m.total, 0).toFixed(2));
    assert.equal(sum, rec.groupTotal);
  });

  it('FL16: Invalid or manipulated client financial metadata (client misc ratio / tampered rates) is ignored', () => {
    const tampered = buildAllocationFromEffectiveChoices(
      mixedStrictChoices,
      'INR',
      { stay: 1, food: 1, transport: 1, misc: 1, miscBufferRatio: 0.99 },
      1,
      4,
      { planType: 'strict', miscBufferRatio: 0.99 }
    );
    assert.equal(tampered.effectiveRates.stayPerRoomNight, 1200);
    assert.equal(tampered.effectiveRates.miscBufferRatio, 0.05);
  });
});
