const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  jaccardSimilarity,
  computePairwiseCompatibility,
  formDeterministicSubgroups,
  buildFallbackSubgroupActivities,
  reconcileSubgroupBudgets
} = require('../services/subgroupService');

const makeId = () => new mongoose.Types.ObjectId().toString();

describe('Stage 8.12.2-5 Subgroup Formation & Reconciliation Tests (GRP01-GRP14)', () => {
  const u1 = makeId();
  const u2 = makeId();
  const u3 = makeId();
  const u4 = makeId();

  const members = [
    { user: u1, name: 'Aarav', role: 'organizer', preferences: { budgetCap: 15000, pace: 'active', interests: ['Adventure', 'Hiking'], mustVisit: ['Dudhsagar'] } },
    { user: u2, name: 'Vikram', role: 'member', preferences: { budgetCap: 15000, pace: 'active', interests: ['Trekking', 'Adventure'], mustVisit: ['Dudhsagar'] } },
    { user: u3, name: 'Meera', role: 'member', preferences: { budgetCap: 14000, pace: 'relaxed', interests: ['Heritage', 'Photography'], mustVisit: ['Fontainhas'] } },
    { user: u4, name: 'Riya', role: 'member', preferences: { budgetCap: 14000, pace: 'relaxed', interests: ['Beaches', 'Relaxation', 'Heritage'], mustVisit: ['Fontainhas'] } }
  ];

  it('GRP01: Similar interests produce deterministic compatible subgroup suggestions', () => {
    const sgs = formDeterministicSubgroups({ members, changeRequests: [], targetDay: 2 });
    assert.equal(sgs.length, 2);
    const allAssigned = sgs.flatMap((s) => s.memberIds);
    assert.equal(allAssigned.length, 4);
    assert.equal(new Set(allAssigned).size, 4);
  });

  it('GRP02: Incompatible hard constraints prevent invalid grouping', () => {
    const comp = computePairwiseCompatibility(
      members[0],
      members[2],
      { requestType: 'adventure', preferredPace: 'active' },
      { requestType: 'accessibility', preferredPace: 'relaxed' }
    );
    assert.equal(comp.compatible, false);
  });

  it('GRP03: Empty preference sets are NOT treated as strong compatibility', () => {
    assert.equal(jaccardSimilarity([], []), 0);
  });

  it('GRP06 & GRP07 & GRP08: Non-overlapping assignments, every participant covered, regroup included', () => {
    const sgs = formDeterministicSubgroups({ members, changeRequests: [], targetDay: 2 });
    const seen = new Set();
    for (const sg of sgs) {
      for (const id of sg.memberIds) {
        assert.equal(seen.has(id), false);
        seen.add(id);
      }
      const acts = buildFallbackSubgroupActivities({ destination: 'Goa', subgroup: sg, currency: 'INR' });
      assert.ok(acts.length >= 1);
    }
    assert.equal(seen.size, 4);
  });

  it('GRP09 & GRP10 & GRP11 & GRP12: Shared expenses not double-counted, Sum(MemberTotals) === GroupTotal, cap enforcement & extra split transport', () => {
    const sgs = formDeterministicSubgroups({ members, changeRequests: [], targetDay: 2 });
    sgs.forEach((sg) => {
      sg.activities = buildFallbackSubgroupActivities({ destination: 'Goa', subgroup: sg, currency: 'INR' });
    });

    const groupTrip = {
      duration: 3,
      currency: 'INR',
      budget: 'moderate',
      members
    };
    const proposal = { estimatedCost: { intercityCost: 0 }, itinerary: [] };

    const rec = reconcileSubgroupBudgets({ groupTrip, proposal, subgroups: sgs, commonBefore: [], commonAfter: [] });
    const sumMembers = Number(rec.memberTotals.reduce((s, m) => s + m.total, 0).toFixed(2));
    assert.equal(sumMembers, rec.groupTotal);
    assert.ok(rec.extraSplitTransportMajor > 0);
    assert.equal(rec.allWithinCap, true);

    // Tight cap (9000) triggers cap violation
    const tightMembers = members.map((m, idx) => idx === 3 ? { ...m, preferences: { ...m.preferences, budgetCap: 9000 } } : m);
    const recTight = reconcileSubgroupBudgets({ groupTrip: { ...groupTrip, members: tightMembers }, proposal, subgroups: sgs, commonBefore: [], commonAfter: [] });
    assert.equal(recTight.allWithinCap, false);
  });
});
