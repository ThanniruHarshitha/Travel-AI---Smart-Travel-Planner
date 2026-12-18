import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const require = createRequire(import.meta.url);
const budgetService = require(path.join(ROOT, 'backend', 'services', 'budgetService.js'));
const subgroupService = require(path.join(ROOT, 'backend', 'services', 'subgroupService.js'));

const allocA = budgetService.allocateAdaptiveBudget({
  preferredTier: 'moderate',
  maxBudget: 50000,
  travelerCount: 4,
  duration: 4,
  currency: 'INR'
});
console.log('EXAMPLE_A:', JSON.stringify({
  stayTier: allocA.stayTier,
  foodTier: allocA.foodTier,
  transportTier: allocA.transportTier,
  components: allocA.components,
  remainingActivityAllowance: allocA.remainingActivityAllowance
}));

const enhB = budgetService.allocateSelectiveEnhancedBudget({
  primaryAllocation: allocA,
  primaryTotal: 49056,
  travelerCount: 4,
  duration: 4,
  currency: 'INR'
});
const luxEssential = 82000;
const luxAct = 10824;
const luxSub = luxEssential + luxAct;
const luxMisc = Math.round(luxSub * 0.10);
console.log('EXAMPLE_B_SELECTED:', JSON.stringify({
  stayTier: enhB.stayTier,
  foodTier: enhB.foodTier,
  transportTier: enhB.transportTier,
  indicativeTarget: enhB.indicativeTarget,
  enhancedActivityAllowance: enhB.enhancedActivityAllowance
}));
console.log('EXAMPLE_B_LUX_BUDGET_MOD:', { luxEssential, luxAct, luxSub, luxMisc, finalTotal: luxSub + luxMisc });

const members = [
  { user: 'U1', name: 'Aarav', preferences: { interests: ['beaches', 'food'], budgetCap: 15000, pace: 'balanced', mustVisit: ['Baga'] } },
  { user: 'U2', name: 'Bhavna', preferences: { interests: ['beaches', 'food'], budgetCap: 15000, pace: 'balanced', mustVisit: ['Baga'] } },
  { user: 'U3', name: 'Charan', preferences: { interests: ['heritage', 'culture'], budgetCap: 14000, pace: 'balanced', mustVisit: ['Aguada'] } },
  { user: 'U4', name: 'Divya', preferences: { interests: ['heritage', 'culture'], budgetCap: 14000, pace: 'balanced', mustVisit: ['Aguada'] } },
  { user: 'U5', name: 'Esha', preferences: { interests: ['relaxation'], budgetCap: 12000, pace: 'relaxed', mustVisit: [] } },
  { user: 'U6', name: 'Farhan', preferences: { interests: ['adventure'], budgetCap: 16000, pace: 'active', mustVisit: [] } }
];
const changeRequests = [
  { user: 'U5', targetDay: 2, status: 'pending', requestType: 'prefer_rest', preferredInterests: ['relaxation'], preferredPace: 'relaxed' }
];
const subgroups = subgroupService.formDeterministicSubgroups({ members, changeRequests, targetDay: 2 });
subgroups.forEach((sg, idx) => {
  sg.activities = [{ title: `SG ${idx + 1} Activity`, estimatedCost: idx === 0 ? '₹500' : idx === 1 ? '₹400' : idx === 2 ? 'Free' : '₹800' }];
});
const recon = subgroupService.reconcileSubgroupBudgets({
  groupTrip: { members, currency: 'INR', budget: 'moderate', duration: 3 },
  proposal: { estimatedCost: { intercityCost: 0 }, itinerary: [] },
  subgroups,
  commonBefore: [{ title: 'Morning Walk', estimatedCost: 'Free' }],
  commonAfter: [{ title: 'Evening Sunset', estimatedCost: 'Free' }]
});
const totalSubgroupActivities = subgroups.reduce((s, g) => s + g.subgroupActivityCost, 0);
const totalMisc = recon.memberTotals.reduce((s, m) => s + m.miscCost, 0);
console.log('EXAMPLE_C_TOTALS:', {
  stay: recon.sharedBreakdown.stay,
  food: recon.sharedBreakdown.food,
  baseLocalTransport: recon.sharedBreakdown.baseLocalTransport,
  subgroupActivities: totalSubgroupActivities,
  additionalSubgroupTransport: recon.extraSplitTransportMajor,
  misc: totalMisc,
  groupTotal: recon.groupTotal
});
