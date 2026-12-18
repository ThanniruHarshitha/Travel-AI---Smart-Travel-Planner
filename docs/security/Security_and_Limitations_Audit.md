# TravelAI — Security & Limitations Audit

## Implemented Security & Privacy Controls
- **Authentication:** `bcryptjs` password hashing, JWT `Bearer` tokens (`jsonwebtoken`) verified in `authMiddleware.js::protect` and `groupTripSocket.js` handshake.
- **Authorization & Room Isolation:** Trip ownership (`trip.user`), group membership/organizer checks (`isMemberOf`, `isOrganizerOf`), user-room isolation (`user:${socket.data.userId}`), notification ownership (`user: req.user._id`), and SOS sender ownership (`alert.user === userId`).
- **Financial Integrity:** `budgetService.js` ignores client-supplied totals and component rates (`buildAllocationFromEffectiveChoices`), enforcing server-derived `TIER_RATES` and `MIN_FLOOR_RATES`.
- **Location & Push Privacy:** Opt-in GPS only; latest coordinate stored (no trail); 60-min SOS expiry; `coordinateExpiresAt` redaction; privacy-safe push payloads (`buildPrivacySafePushPayload`) omit coordinates and medical text; PDF exports omit invite codes and SOS coordinates.

## Documented Limitations
1. 2 pre-existing critical `mongodb` driver advisories under `mongoose@8.24.15` (no breaking Mongoose 9 upgrade performed).
2. External Overpass hospital lookup blocked in this environment (Google Maps/OSM external fallback verified).
3. Closed-tab Web Push OS delivery `BLOCKED` in headless Chromium without live VAPID keys.
4. Single-instance in-process weather scheduler (`isRunning` + MongoDB `dedupeKey`).
5. Heuristic transport/accommodation estimates and approximate attraction coordinates.
6. TravelAI does not dispatch emergency services or guarantee cellular coverage.
