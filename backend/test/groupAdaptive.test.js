const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  mergeAdaptiveGroupItinerary,
  createGroupAdaptiveProposal,
  approveGroupAdaptiveProposal
} = require('../services/groupAdaptiveService');

const makeId = () => new mongoose.Types.ObjectId().toString();

describe('Stage 8.12.6 Group Adaptive Replanning Tests (ADP01-ADP10)', () => {
  const orgId = makeId();
  const memId = makeId();

  function makeGroup() {
    return {
      _id: makeId(),
      destination: 'Goa',
      duration: 3,
      currency: 'INR',
      budget: 'moderate',
      activeProposalKey: 'recommended',
      itineraryVersion: 1,
      completedDays: [1],
      members: [
        { user: orgId, name: 'Aarav', role: 'organizer', preferences: { budgetCap: 50000, interests: ['Beaches'] } },
        { user: memId, name: 'Diya', role: 'member', preferences: { budgetCap: 50000, interests: ['Culture'] } }
      ],
      proposals: {
        recommended: {
          estimatedCost: { perPerson: 15000, max: 30000 },
          itinerary: [
            { day: 1, activities: [{ id: 'act-d1-1', time: 'Morning', title: 'Fort Aguada', location: 'North Goa', estimatedCost: 'Free', votes: [{ user: orgId, vote: 'upvote' }] }] },
            { day: 2, activities: [{ id: 'act-d2-1', time: 'Morning', title: 'Baga Beach Trek', location: 'Baga', estimatedCost: 'Free', votes: [{ user: orgId, vote: 'upvote' }] }, { id: 'act-d2-2', time: 'Afternoon', title: 'Goa State Museum', location: 'Panaji', estimatedCost: 'Free', votes: [{ user: memId, vote: 'upvote' }] }] },
            { day: 3, activities: [{ id: 'act-d3-1', time: 'Morning', title: 'Local Market', location: 'Mapusa', estimatedCost: 'Free', votes: [] }] }
          ]
        }
      },
      subgroupPlans: [],
      adaptiveProposals: [],
      adaptiveRevisionHistory: []
    };
  }

  it('ADP01: Completed day activities cannot be modified', () => {
    const grp = makeGroup();
    const orig = grp.proposals.recommended.itinerary;
    const tampered = JSON.parse(JSON.stringify(orig));
    tampered[0].activities[0].title = 'Changed Day 1';
    assert.throws(() => mergeAdaptiveGroupItinerary(orig, tampered, [1]), /Completed Day 1/);
  });

  it('ADP02, ADP03, ADP04: Preserves unaffected IDs & votes, invalidates votes only on materially changed activities', () => {
    const grp = makeGroup();
    const proposal = createGroupAdaptiveProposal({
      groupTrip: grp,
      affectedDays: [2],
      disruptionSummary: 'Heavy rain at Baga Beach'
    });
    assert.ok(proposal);
    // act-d2-2 (Goa State Museum, indoor) is unchanged => preserves ID & Diya's vote
    const d2Museum = proposal.revisedItinerary[1].activities.find((a) => a.title === 'Goa State Museum');
    assert.equal(d2Museum.id, 'act-d2-2');
    assert.equal(d2Museum.votes.length, 1);
    // act-d2-1 (Baga Beach Trek) was replaced => old vote invalidated
    assert.ok(proposal.votesInvalidatedActivityIds.includes('act-d2-1'));
  });

  it('ADP07, ADP08, ADP09, ADP10: Rejects unauthorized approval, stale proposals, replay, and records revision history', () => {
    const grp = makeGroup();
    const proposal = createGroupAdaptiveProposal({ groupTrip: grp, affectedDays: [2], disruptionSummary: 'Rain' });
    grp.adaptiveProposals.push(proposal);

    assert.throws(() => approveGroupAdaptiveProposal({ groupTrip: grp, proposalId: proposal.proposalId, userId: memId, isOrganizer: false }), /Only the group organizer/);

    const ok = approveGroupAdaptiveProposal({ groupTrip: grp, proposalId: proposal.proposalId, userId: orgId, isOrganizer: true });
    assert.equal(ok.proposal.status, 'approved');
    assert.equal(grp.itineraryVersion, 2);
    assert.equal(grp.adaptiveRevisionHistory.length, 1);

    // Replay rejected
    assert.throws(() => approveGroupAdaptiveProposal({ groupTrip: grp, proposalId: proposal.proposalId, userId: orgId, isOrganizer: true }), /replay rejected/);

    // Stale version rejected
    const staleProp = { ...proposal, proposalId: 'stale-1', status: 'pending', baseItineraryVersion: 1 };
    grp.adaptiveProposals.push(staleProp);
    assert.throws(() => approveGroupAdaptiveProposal({ groupTrip: grp, proposalId: 'stale-1', userId: orgId, isOrganizer: true }), /Stale proposal/);
  });

  it('ADP05 & ADP06: Preserves unaffected subgroup assignments and revalidates subgroup budget caps on approval', () => {
    const grp = makeGroup();
    grp.subgroupPlans = [
      { day: 3, status: 'approved', subgroups: [{ subgroupId: 'sg-d3', memberIds: [orgId, memId], activities: [] }], reconciliation: { allWithinCap: true } }
    ];
    const proposal = createGroupAdaptiveProposal({ groupTrip: grp, affectedDays: [2], disruptionSummary: 'Rain on Day 2' });
    grp.adaptiveProposals.push(proposal);
    const ok = approveGroupAdaptiveProposal({ groupTrip: grp, proposalId: proposal.proposalId, userId: orgId, isOrganizer: true });
    assert.equal(ok.fairness.hasHardConstraintViolation, false);
    assert.equal(grp.subgroupPlans[0].day, 3);
    assert.equal(grp.subgroupPlans[0].subgroups[0].subgroupId, 'sg-d3');
  });
});
