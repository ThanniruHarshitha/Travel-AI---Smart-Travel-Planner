/**
 * Reproducible Stage 8.12 Live Express + MongoDB Integration Harness
 * Usage: NODE_ENV=test node backend/test/stage812_integration_harness.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const express = require('express');
const http = require('http');

const User = require('../models/User');
const GroupTrip = require('../models/GroupTrip');
const Trip = require('../models/Trip');
const Notification = require('../models/Notification');
const groupTripRoutes = require('../routes/groupTripRoutes');
const notificationRoutes = require('../routes/notificationRoutes');
const { runAdaptiveMonitorCycle, clearMonitorCaches } = require('../services/adaptiveMonitorService');

async function runHarness() {
  await mongoose.connect(process.env.MONGODB_URI);
  const app = express();
  app.use(express.json());
  app.use('/api/group-trips', groupTripRoutes);
  app.use('/api/notifications', notificationRoutes);
  const srv = http.createServer(app);
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const createdUsers = [];
  let grpId = null;
  let tripId = null;

  try {
    const suffix = Date.now();
    for (let i = 1; i <= 4; i += 1) {
      const u = await User.create({ name: `S812QA${i}`, email: `s812qa_${i}_${suffix}@example.com`, password: 'Password123!' });
      createdUsers.push(u);
    }
    const tokens = createdUsers.map((u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '1h' }));
    const h = (i) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[i]}` });

    const cr = await fetch(`${base}/api/group-trips`, {
      method: 'POST', headers: h(0),
      body: JSON.stringify({ name: 'Stage 8.12 QA Goa', destination: 'Goa', duration: 3, budget: 'moderate', currency: 'INR' })
    }).then((r) => r.json());
    grpId = cr.data._id;
    for (let i = 1; i < 4; i += 1) {
      await fetch(`${base}/api/group-trips/join`, { method: 'POST', headers: h(i), body: JSON.stringify({ inviteCode: cr.data.inviteCode }) });
    }

    const grpDoc = await GroupTrip.findById(grpId);
    grpDoc.proposals.recommended = {
      summary: 'Goa 3-day test',
      estimatedCost: { perPerson: 12000, max: 48000 },
      itinerary: [
        { day: 1, activities: [{ id: 'd1-1', time: 'Morning', title: 'Fort Aguada', description: 'Fort', location: 'Goa', estimatedCost: 'Free', votes: [] }] },
        { day: 2, activities: [{ id: 'd2-1', time: 'Morning', title: 'Baga Trek', description: 'Trek', location: 'Goa', estimatedCost: 'Free', votes: [{ user: createdUsers[0]._id, vote: 'upvote' }] }, { id: 'd2-2', time: 'Afternoon', title: 'Goa Museum', description: 'Museum', location: 'Panaji', estimatedCost: 'Free', votes: [] }] },
        { day: 3, activities: [{ id: 'd3-1', time: 'Morning', title: 'Beach Walk', description: 'Walk', location: 'Goa', estimatedCost: 'Free', votes: [] }] }
      ]
    };
    grpDoc.activeProposalKey = 'recommended';
    await grpDoc.save();

    const chg = await fetch(`${base}/api/group-trips/${grpId}/change-requests`, {
      method: 'POST', headers: h(1),
      body: JSON.stringify({ targetDay: 2, requestType: 'prefer_rest', preferredPace: 'relaxed', reason: 'Rest' })
    });
    const sgRes = await fetch(`${base}/api/group-trips/${grpId}/subgroups/suggest`, {
      method: 'POST', headers: h(0), body: JSON.stringify({ day: 2 })
    }).then((r) => r.json());
    const sgPlanId = sgRes.subgroupPlan.id;
    const respRes = await fetch(`${base}/api/group-trips/${grpId}/subgroups/${sgPlanId}/respond`, {
      method: 'POST', headers: h(1), body: JSON.stringify({ status: 'accepted' })
    });
    const appSg = await fetch(`${base}/api/group-trips/${grpId}/subgroups/${sgPlanId}/approve`, {
      method: 'POST', headers: h(0)
    });
    console.log('INT_SUBGROUP:', chg.status === 201, Boolean(sgPlanId), respRes.status === 200, appSg.status === 200);

    const propRes = await fetch(`${base}/api/group-trips/${grpId}/adaptive-propose`, {
      method: 'POST', headers: h(0), body: JSON.stringify({ affectedDays: [2], disruptionSummary: 'Rain' })
    }).then((r) => r.json());
    const appAdp = await fetch(`${base}/api/group-trips/${grpId}/adaptive-approve/${propRes.proposal.proposalId}`, {
      method: 'POST', headers: h(0)
    }).then((r) => r.json());
    console.log('INT_GROUP_ADAPTIVE:', Boolean(propRes.proposal?.proposalId), appAdp.data?.itineraryVersion === 2);

    const notifs = await fetch(`${base}/api/notifications`, { headers: h(1) }).then((r) => r.json());
    const firstId = notifs.data?.items?.[0]?._id;
    const crossRead = await fetch(`${base}/api/notifications/${firstId}/read`, { method: 'POST', headers: h(2) });
    const ownRead = await fetch(`${base}/api/notifications/${firstId}/read`, { method: 'POST', headers: h(1) });
    console.log('INT_NOTIFICATIONS:', notifs.data?.unreadCount > 0, crossRead.status === 404, ownRead.status === 200);

    const tempTrip = await Trip.create({
      user: createdUsers[0]._id, destination: 'Manali', duration: 3, dateMode: 'exact',
      startDate: '2026-12-20', endDate: '2026-12-22', budget: 'moderate',
      estimatedCost: { min: 10000, max: 12000, currency: 'INR' },
      weatherSnapshot: { tripWeather: [{ day: 2, date: '2026-12-21', condition: 'Clear', pop: 10, maxTemp: 18, isSeasonalEstimate: false }] },
      itinerary: [
        { day: 1, title: 'D1', activities: [{ title: 'Mall Road', description: 'Walk', time: 'Morning', estimatedCost: 'Free' }] },
        { day: 2, title: 'D2', activities: [{ title: 'Solang Valley Trek', description: 'Trek', time: 'Morning', estimatedCost: 'Free' }] },
        { day: 3, title: 'D3', activities: [{ title: 'Old Manali', description: 'Cafes', time: 'Morning', estimatedCost: 'Free' }] }
      ]
    });
    tripId = tempTrip._id;
    clearMonitorCaches();
    const mon = await runAdaptiveMonitorCycle({
      force: true, limit: 5,
      weatherFetcher: async () => ({ tripWeather: [{ day: 2, date: '2026-12-21', condition: 'Thunderstorm', pop: 90, maxTemp: 12, isSeasonalEstimate: false }] })
    });
    const updatedTrip = await Trip.findById(tripId);
    console.log('INT_MONITOR:', mon.checkedTrips >= 1, updatedTrip.adaptiveAlerts.length >= 1, updatedTrip.adaptiveProposals.length >= 1);
  } finally {
    if (grpId) await GroupTrip.deleteOne({ _id: grpId });
    if (tripId) await Trip.deleteOne({ _id: tripId });
    if (createdUsers.length) {
      const uids = createdUsers.map((u) => u._id);
      await Notification.deleteMany({ user: { $in: uids } });
      await User.deleteMany({ _id: { $in: uids } });
    }
    srv.close();
    await mongoose.disconnect();
  }
}

runHarness().catch((err) => {
  console.error(err);
  process.exit(1);
});
