const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const {
  buildPrivacySafePushPayload,
  sendWebPushToUser,
  getPublicVapidKey
} = require('../services/notificationService');

describe('Stage 8.12.8 Notification & Web Push Privacy Tests (NTF01-NTF12)', () => {
  it('NTF09: Missing VAPID configuration produces graceful fallback without throwing', async () => {
    const prevPub = process.env.VAPID_PUBLIC_KEY;
    const prevPriv = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    assert.equal(getPublicVapidKey(), null);
    const res = await sendWebPushToUser(new mongoose.Types.ObjectId(), {
      _id: new mongoose.Types.ObjectId(),
      category: 'weather_change',
      title: 'Rain Alert',
      body: 'Rain forecast'
    });
    assert.equal(res.skipped, true);

    if (prevPub) process.env.VAPID_PUBLIC_KEY = prevPub;
    if (prevPriv) process.env.VAPID_PRIVATE_KEY = prevPriv;
  });

  it('NTF11: Web Push payload for SOS never exposes precise coordinates or sensitive emergency text', () => {
    const raw = buildPrivacySafePushPayload({
      _id: new mongoose.Types.ObjectId(),
      category: 'sos_alert',
      title: 'SOS at 15.5553, 73.7517',
      body: 'Secret medical emergency details at 15.5553, 73.7517',
      linkPath: '/group-trips?id=123'
    });
    const parsed = JSON.parse(raw);
    assert.equal(parsed.title, 'TravelAI Group Safety Update');
    assert.ok(!raw.includes('15.5553'));
    assert.ok(!raw.includes('73.7517'));
    assert.ok(!raw.includes('Secret medical'));
  });

  it('NTF10: Expired (410) Web Push subscriptions are safely removed by sendWebPushToUser', async () => {
    const prevPub = process.env.VAPID_PUBLIC_KEY;
    const prevPriv = process.env.VAPID_PRIVATE_KEY;
    const webpush = require('web-push');
    const keys = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    const PushSubscription = require('../models/PushSubscription');
    const origFind = PushSubscription.find;
    const origDel = PushSubscription.deleteOne;
    let deletedId = null;
    PushSubscription.find = async () => [{ _id: 'sub-410', endpoint: 'https://push.example/gone', keys: { p256dh: 'k1', auth: 'k2' } }];
    PushSubscription.deleteOne = async ({ _id }) => { deletedId = _id; return { deletedCount: 1 }; };

    const res = await sendWebPushToUser(
      new mongoose.Types.ObjectId(),
      { _id: new mongoose.Types.ObjectId(), category: 'weather_change', title: 'Test', body: 'Test' },
      async () => { const err = new Error('Gone'); err.statusCode = 410; throw err; }
    );
    assert.equal(res.removed, 1);
    assert.equal(deletedId, 'sub-410');

    PushSubscription.find = origFind;
    PushSubscription.deleteOne = origDel;
    if (prevPub) process.env.VAPID_PUBLIC_KEY = prevPub; else delete process.env.VAPID_PUBLIC_KEY;
    if (prevPriv) process.env.VAPID_PRIVATE_KEY = prevPriv; else delete process.env.VAPID_PRIVATE_KEY;
  });
});
