const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseAndValidateCost,
  parseCostString,
  allocateAdaptiveBudget,
  buildAllocationFromEffectiveChoices,
  calculateBudgetOnly
} = require('../services/budgetService');
const { recommendDestinationsHandler } = require('../controllers/searchController');

describe('Reconstructed Historical Regression & Canonical Budget Suite (R1-R15 Core)', () => {
  it('R-CUR: Currency mismatch detection rejects $100 as INR and ₹500 as USD', () => {
    assert.equal(parseCostString('$100', 'INR'), null);
    assert.equal(parseCostString('₹500', 'USD'), null);
    assert.equal(parseAndValidateCost('$100', 'INR').valid, false);
    assert.equal(parseAndValidateCost('₹500', 'USD').valid, false);
  });

  it('R-CANON: buildAllocationFromEffectiveChoices ignores tampered client component rates', () => {
    const modChoices = { stay: '3-star boutique / haveli', food: 'Regional cafes & bistros', transport: 'Private cabs / scooter rental' };
    const alloc = buildAllocationFromEffectiveChoices(
      modChoices,
      'INR',
      { stay: 800, food: 9999999, transport: 200, misc: 10, subtotal: 1000 },
      2,
      3
    );
    assert.equal(alloc.effectiveRates.stayPerRoomNight, 3500);
    assert.equal(alloc.effectiveRates.foodPerPersonDay, 1500);
    assert.equal(alloc.effectiveRates.transportPerGroupDay, 1600);
    assert.equal(alloc.effectiveRates.miscBufferRatio, 0.08);
  });

  it('R-FEAS: Strict infeasible budget detected and feasible adaptive allocation succeeds', () => {
    const inf = allocateAdaptiveBudget({ preferredTier: 'moderate', maxBudget: 500, travelerCount: 2, duration: 3, currency: 'INR' });
    assert.equal(inf.feasible, false);
    const ok = allocateAdaptiveBudget({ preferredTier: 'moderate', maxBudget: 25000, travelerCount: 2, duration: 3, currency: 'INR' });
    assert.equal(ok.feasible, true);
  });

  it('R-CALC: Authoritative calculation computes exact rooms, nights, and activity totals', () => {
    const res = calculateBudgetOnly({
      plan: { itinerary: [{ day: 1, activities: [{ title: 'Museum', estimatedCost: '₹500' }] }, { day: 2, activities: [] }, { day: 3, activities: [] }] },
      tier: 'moderate',
      maxBudget: 50000,
      travelerCount: 2,
      duration: 3,
      currency: 'INR'
    });
    assert.equal(res.components.stay, 7000);
    assert.equal(res.components.food, 9000);
    assert.equal(res.components.transport, 4800);
    assert.equal(res.components.activities, 500);
  });

  it('R-MONTH: Destination Explorer backend rejects past and invalid calendar months', async () => {
    const makeRes = () => ({ code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
    const rPast = makeRes();
    await recommendDestinationsHandler({ body: { travelMonth: '2020-01' } }, rPast);
    assert.equal(rPast.code, 400);

    const rBad = makeRes();
    await recommendDestinationsHandler({ body: { travelMonth: '2027-13' } }, rBad);
    assert.equal(rBad.code, 400);

    const rFuture = makeRes();
    await recommendDestinationsHandler({ body: { travelMonth: '2027-03', maxBudget: 25000, duration: 3, travelerCount: 2 } }, rFuture);
    assert.equal(rFuture.code, 200);
  });
});
