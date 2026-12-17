# TravelAI — Stage 8.12 Privacy & Security Report

1. **SOS Coordinate Privacy & Lifecycle (`sosLocationService.js`, `groupTripSocket.js`):**
   - Explicit opt-in required for GPS; SOS succeeds even when permission is denied.
   - Only the latest coordinate/accuracy/timestamp is stored (no continuous movement trail).
   - Server enforces sender ownership (`alert.user === userId`), group membership, active status, 60-minute expiry (`410`), and short coordinate retention (`coordinateExpiresAt` redacts `coordinates` to `null` and sets `coordinatesRedacted: true`).
   - Web Push payloads for `sos_alert` (`buildPrivacySafePushPayload`) never include coordinates or sensitive emergency descriptions.
2. **Authorization & Room Isolation:**
   - Socket user rooms (`user:<userId>`) are bound strictly from verified JWT `socket.data.userId`, never client-supplied IDs.
   - Notification read/mark-all/unsubscribe endpoints enforce `user: req.user._id` ownership.
   - Group adaptive approvals, subgroup approvals, and SOS stop/resolve/renew enforce organizer/sender ownership.
3. **Dependency Audit (`npm audit --omit=dev`):**
   - `web-push` introduced 0 vulnerabilities.
   - 2 pre-existing critical `mongodb` driver advisories remain under `mongoose@8.24.15` (documented; no breaking Mongoose 9 upgrade performed).
4. **Secret Management:**
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` added as placeholders only in `.env.example` and `backend/.env.example`.
