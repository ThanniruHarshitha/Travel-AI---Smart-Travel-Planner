# TravelAI v2.1 — Stage 9.1 Documentation Defect Register

- **Frozen Baseline:** `feature/integrated-travel-planning` · Commit `2f791209f0381b39a6c62f8045146bcea6f5aafa` · Tag `v2.1-stage8.12-freeze`
- **Audit Scope:** Every file path, REST endpoint, Socket.IO event, Mongoose schema field, mathematical constant, and test claim in the Stage 9 documentation.

---

## 1. Nonexistent / Misnamed Source Files Removed or Corrected

| ID | Incorrect Stage 9 Reference | Audit Result | Authoritative Frozen Reference | Disposition |
| :--- | :--- | :--- | :--- | :--- |
| **DEF-F01** | `GroupTrips.jsx` | Does not exist | `frontend/src/pages/GroupTrip.jsx` | Corrected |
| **DEF-F02** | `SubgroupPanel.jsx` | Does not exist | `frontend/src/components/GroupSubgroupPanel.jsx` | Corrected |
| **DEF-F03** | `AccommodationPanel.jsx` | Does not exist | `frontend/src/components/AccommodationRecommendations.jsx` | Corrected |
| **DEF-F04** | `weatherMonitorService.js` | Does not exist | `backend/services/adaptiveMonitorService.js` | Corrected |
| **DEF-F05** | `sosController.js` | Does not exist | `backend/controllers/groupTripController.js` + `backend/services/sosLocationService.js` | Corrected |
| **DEF-F06** | `socket/socketServer.js` | Does not exist | `backend/sockets/groupTripSocket.js` | Corrected |
| **DEF-F07** | `AdaptiveReplanBanner.jsx` | Does not exist | `frontend/src/components/AdaptiveTripAssistant.jsx` | Corrected |
| **DEF-F08** | `offlineSafetyService.js` | Does not exist | `frontend/src/utils/travelSafety.js` + `frontend/src/utils/emergencyContacts.js` + `frontend/src/components/SafetyLocalPulse.jsx` | Corrected |
| **DEF-F09** | `GroupChatPanel.jsx` | Does not exist | Group chat is not implemented in frozen v2.1 | Removed |
| **DEF-F10** | `GroupMapView.jsx` | Does not exist | Embedded Leaflet/SOS map inside `frontend/src/pages/GroupTrip.jsx` | Corrected |
| **DEF-F11** | `SOSPanel.jsx` | Does not exist | `frontend/src/pages/GroupTrip.jsx` + `frontend/src/components/SafetyLocalPulse.jsx` | Corrected |
| **DEF-F12** | `Profile.jsx` | Does not exist | `frontend/src/components/ProfileMenu.jsx` | Corrected |
| **DEF-F13** | `Navbar.jsx` | Does not exist | Navigation bar implemented in `frontend/src/App.jsx` + `frontend/src/components/ProfileMenu.jsx` | Corrected |
| **DEF-F14** | `exploreController.js` | Does not exist | `backend/controllers/searchController.js` | Corrected |
| **DEF-F15** | `exploreRoutes.js` | Does not exist | `backend/routes/searchRoutes.js` (`POST /api/search/destinations`) | Corrected |
| **DEF-F16** | `safetyRoutes.js` | Does not exist | `backend/routes/groupTripRoutes.js` (`safety-alerts` routes) | Corrected |
| **DEF-F17** | `sosRoutes.js` | Does not exist | `backend/routes/groupTripRoutes.js` + `backend/sockets/groupTripSocket.js` | Corrected |
| **DEF-F18** | `notificationController.js` | Does not exist | `backend/routes/notificationRoutes.js` (inline handlers) + `backend/services/notificationService.js` | Corrected |
| **DEF-F19** | `serpApiService.js` | Does not exist | `backend/services/travelSearchService.js` | Corrected |
| **DEF-F20** | `weatherRoutes.js` | Does not exist | `backend/server.js` (`app.get('/api/weather', getWeather)`) | Corrected |

---

## 2. API, Socket.IO & Database Schema Defects Corrected

| ID | Incorrect Stage 9 Claim | Authoritative Frozen Implementation | Disposition |
| :--- | :--- | :--- | :--- |
| **DEF-A01** | Claimed `52` REST endpoints including `/api/trips/switch-transport`, `/api/explore-destinations`, `/api/safety/*`, `/api/health` | Actual count is **`54` mounted REST endpoints** (`GET /`, `GET /api/weather`, `4` `/api/auth/*`, `9` `/api/trips/*`, `4` `/api/search/*`, `25` `/api/group-trips/*`, `5` `/api/adaptive/*`, `5` `/api/notifications/*`). None of `/switch-transport`, `/explore-destinations`, `/api/safety/*`, or `/api/health` exist. | Rebuilt `API_Inventory.json` & inline reference |
| **DEF-A02** | Claimed `7` Socket.IO events including `join_group`, `send_group_message`, `group_message`, `sos_location_update` | Actual count is **`9` Socket.IO events** across client/server: `group-trip:join`, `group-trip:leave`, `group-trip:safety-alert` (C→S & S→C), `group-trip:sos-location` (C→S & S→C), `group-trip:updated`, `group-trip:sos-status`, `notification:new`. No group chat event exists. | Corrected |
| **DEF-D01** | Claimed `Trip` stores `primaryPlan` & `enhancedPlan` nested inside one document | `Trip.js` stores a **single** itinerary per document (`planType: 'strict' | 'enhanced' | null`, `itinerary: [DayPlanSchema]`, `estimatedCost`, `upgradeDetails`). Primary & Enhanced plans are saved as separate `Trip` records. | Corrected |
| **DEF-D02** | Claimed `GroupTrip` stores `messages[]` | `GroupTrip.js` has no `messages[]` field; it stores `members`, `proposals`, `votes`, `safetyAlerts`, `changeRequests`, `subgroupPlans`, `adaptiveProposals`, `adaptiveAlerts`, `adaptiveRevisionHistory`. | Corrected |
| **DEF-C01** | Referenced nonexistent `Part XI` | Removed broken `Part XI` reference; verified sequential `PART I`–`PART X` + `APPENDICES`. | Corrected |
| **DEF-E01** | Listed `SERPAPI_KEY` | Actual environment variable in `backend/services/travelSearchService.js` is `SERPAPI_API_KEY`. | Corrected |

---

## 3. Mathematical & Algorithmic Defects Corrected

| ID | Incorrect Stage 9 Statement | Actual Frozen Implementation (`D:\TravelAI`) |
| :--- | :--- | :--- |
| **DEF-M01** | Fixed `5%` miscellaneous buffer | `TIER_RATES` (`budgetService.js:11-52`): `budget: 0.05`, `moderate: 0.08`, `luxury: 0.10`, `floor: 0.05`. `allocateAdaptiveBudget` takes `Math.min(...)`; `allocateSelectiveEnhancedBudget` takes `Math.max(...)`. |
| **DEF-M02** | 3-tier / fixed 64-candidate enumeration | `TIER_ORDER = ['luxury', 'moderate', 'budget', 'floor']` (4 tiers). Loops start at `startIdx = TIER_ORDER.indexOf(normTier)` up to `3`: `luxury` $\to 64$, `moderate` $\to 27$, `budget` $\to 8$ candidates. |
| **DEF-M03** | Omitted exact adaptive scoring & tie-breakers | `score = 100 - stepPenalty - transportImbalance + activityBonus`, with `stepPenalty = (sIdx-startIdx)*18 + (fIdx-startIdx)*16 + (tIdx-startIdx)*14`, `transportImbalance = Math.max(0, tIdx - Math.min(sIdx, fIdx) - 1)*12`, `activityBonus ∈ {+25, +5, -20}`. Tie-break: higher `score` $\to$ higher `actAllow` $\to$ lower `sIdx`. |
| **DEF-M04** | Claimed road detour factor `1.25` | `intercityTransportService.js:20`: `roadDetourFactor: 1.22`, `inrPerUsd: 84`. |
| **DEF-M05** | Omitted exact minor-unit reconciliation | `subgroupService.js:316-392`: `100` minor units per major unit, `Math.floor(total / count)` with `+1` minor unit to first `R` members, guaranteeing `Sum(MemberTotals) === GroupTotal`. |
| **DEF-M06** | Omitted exact compatibility & fairness weights | `COMPATIBILITY_WEIGHTS`: `0.50*interest + 0.20*budget + 0.15*pace + 0.15*mustVisit`, threshold `0.45`. `FAIRNESS_WEIGHTS`: `0.35*budget + 0.30*mustVisit + 0.20*pace + 0.15*dietary`. |
