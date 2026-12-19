# TravelAI — AI-Powered Smart Travel Planner

**System Architecture, Algorithms, Implementation, Validation and Research Methodology**  
**Version:** v2.1.2 · **Branch:** `main` · **Release Tag:** `v2.1.2` (correcting financial lifecycle consistency over `v2.1.1`)

---

## PART I — PROJECT FOUNDATION

### 1.1 Executive Summary

**TravelAI — AI-Powered Smart Travel Planner** is a standalone, full-stack intelligent travel planning, deterministic budget optimization, and collaborative group coordination platform built with **React 19 + Vite 8**, **Node.js + Express 4**, **MongoDB Atlas + Mongoose**, **Groq LLM (`openai/gpt-oss-120b` primary / `openai/gpt-oss-20b` retry)**, **Socket.IO**, **OpenWeatherMap**, and **Leaflet + OpenStreetMap**.

The central engineering motivation of TravelAI is that generative Large Language Models (LLMs) are well suited for semantic itinerary synthesis (selecting landmarks, sequencing Morning/Afternoon/Evening themes, and writing contextual tips), whereas deterministic code is better suited for arithmetic and constraint enforcement. As an engineering safeguard against common failure modes observed in unconstrained LLM text generation (such as omitted lodging/meal baselines, mixed currencies, or unverified attraction costs), TravelAI adopts a **hybrid LLM + deterministic architecture**: the LLM (backed by a deterministic procedural fallback) proposes day-wise sightseeing activities, while an authoritative backend financial engine (`backend/services/budgetService.js`) independently enforces feasibility gating, mixed-tier expense allocation, currency-safe cost parsing, ordinary meal/transit double-counting prevention, intercity transportation reservation, and server-side tamper resistance.

Beyond single-user itinerary generation, TravelAI v2.1 integrates source-to-destination intercity journey estimation (`intercityTransportService.js`, `locationResolutionService.js`), budget-aware accommodation neighborhood strategies (`accommodationService.js`), three-mode day-wise weather intelligence (`weatherService.js`), multi-day weather- and activity-aware packing checklists (`packingService.js`), conversational refinement, inline activity editing with automatic recalculation, collaborative group trips (`2..12` members) with deterministic greedy subgroup partitioning with complete-linkage compatibility constraints and minor-unit expense reconciliation (`groupTripService.js`, `subgroupService.js`), proactive weather-disruption monitoring (`adaptiveMonitorService.js`, `adaptiveReplanService.js`, `groupAdaptiveService.js`), persistent notifications with optional Web Push (`notificationService.js`, `public/sw.js`), and consent-bounded live SOS location sharing (`sosLocationService.js`, `groupTripSocket.js`).

### 1.2 Motivation and Problems Addressed

Conventional digital trip planning often requires travelers to coordinate across multiple separate tools: route/fare aggregators for intercity transit, hotel portals for lodging, weather websites for forecasts, spreadsheets for group cost splitting, and chat threads for consensus building. Whenever a constraint changes—such as adding a traveler, tightening the budget ceiling, or encountering adverse weather—downstream totals often have to be recomputed manually.

Similarly, unconstrained single-prompt generative AI outputs can exhibit four practical failure modes in travel budgeting unless paired with deterministic validation:

1. **Financial Omissions and Arithmetic Drift:** Free-form text generation may sum only ticketed attraction fees while omitting room-nights, daily meals, or local transit, yielding incomplete totals.
2. **Infeasible Budget Neglect:** Without pre-generation floor analysis, a language model can generate a multi-day itinerary even when the user's maximum budget cannot cover baseline lodging and meals.
3. **Collaborative Group Friction:** Multi-traveler groups exhibit heterogeneous budgets, paces (`relaxed`, `balanced`, `active`), dietary constraints, and activity interests; reconciling these manually without double-counting shared lodging is error-prone.
4. **Static Planning Under Real-World Disruption:** Static one-shot itineraries do not track forecast changes across upcoming days, protect already-completed trip days from accidental modification, or preserve member votes on unchanged activities during weather-triggered revisions.

### 1.3 Objectives, Requirements, Scope, and Design Principles

- **Primary Objectives:** (1) Enforce strict deterministic estimate compliance for validated primary (`strict`) plans within configured budget ceilings; (2) support complete source-to-destination journey budgeting across Flight, Train, Bus, Car, and self-arranged modes; (3) reconcile shared and subgroup expenses across group members down to integer minor units; (4) adapt upcoming days to weather disruptions while locking completed days; and (5) provide consent-bounded, privacy-preserving group SOS location sharing.
- **Functional Requirements:** `FR-AUTH` (JWT registration, login, and profile preferences), `FR-NLP` (client-side natural-language trip extraction), `FR-AI` (dual-plan strict and selective enhanced generation with retry and procedural fallback), `FR-BUD` (feasibility analysis, 4-tier adaptive allocation, currency validation, and server-side recalculation), `FR-TRN` (intercity cost estimation and interactive mode switching), `FR-ACC` (stay-tier neighborhood strategies), `FR-WTH` (exact, month, and undecided weather modes plus multi-day packing), `FR-EXP` (11-destination recommendation explorer), `FR-GRP` (invites, voting, mediation, subgroups, and reconciliation), `FR-ADP` (weather monitor, notifications, and versioned adaptive revisions), and `FR-SOS` (Socket.IO SOS alerts and offline emergency directories).
- **Non-Functional Requirements:** Authoritative server-side financial state, JWT + resource-ownership + room-membership authorization, bounded $O(N^2)$ subgroup partitioning ($N \le 12$), external HTTP timeouts (`5000–8000 ms`), and responsive layout verified down to `390px` mobile viewports.
- **Distinction Between AI Recommendations and Deterministic Validation:** AI-generated attraction names, descriptions, tips, and estimated ticket prices are advisory suggestions that require independent user verification. Deterministic calculations in `budgetService.js` and `intercityTransportService.js` guarantee **internal estimate compliance** against TravelAI's canonical planning tables (`TIER_RATES`, `MIN_FLOOR_RATES`, `RATE_ASSUMPTIONS`), **not** guaranteed real-world vendor pricing or live seat/room availability.

---

## PART II — SYSTEM ARCHITECTURE

### 2.1 Overall Three-Tier & Service-Oriented Architecture

TravelAI is structured as a three-tier web application with strict separation between presentation state, deterministic domain logic, and external/persistence providers:

1. **Presentation Layer (`frontend/src/`):** A React 19 Single-Page Application (SPA) built with Vite `8.4.4` (`1,864` compiled modules). It manages client-side routing (`App.jsx`), authentication state (`AuthContext.jsx`), localization (`LanguageContext.jsx`), deterministic NLP prompt parsing (`promptParser.js`), Leaflet + keyless OpenStreetMap visualization (`ItineraryMap.jsx`), print-friendly PDF layout (`PrintableItinerary.jsx`), and real-time Socket.IO listeners (`GroupTrip.jsx`, `NotificationBell.jsx`).
2. **Application & Deterministic Service Layer (`backend/`):** An Express 4 REST API (`54` mounted endpoints across `server.js` and `6` route modules) paired with an authenticated Socket.IO server (`groupTripSocket.js`), `4` controllers, `authMiddleware.js`, and `18` single-responsibility domain services.
3. **Persistence & External Provider Layer:** MongoDB Atlas via Mongoose (`5` models: `User`, `Trip`, `GroupTrip`, `Notification`, `PushSubscription`), Groq API (`groq-sdk`), OpenWeatherMap (current weather, 5-day/3-hour forecast, and geocoding), optional SerpApi (`SERPAPI_API_KEY` in `travelSearchService.js`), and optional VAPID Web Push (`web-push`).

![Figure 1: High-Level System Architecture](diagrams/rendered/01_high_level_system_architecture.svg)

*Figure 1 depicts the high-level three-tier architecture. The React 19 client communicates with the Express 4.22.3 + Socket.IO 4.8.4 backend over REST (`Bearer JWT`) and authenticated WebSockets. Within the backend, requests flow through route guards into controllers and the 18 domain services before reading or writing MongoDB Atlas or invoking Groq, OpenWeatherMap, and optional SerpApi over HTTPS.*

![Figure 2: Detailed Component Architecture](diagrams/rendered/02_detailed_component_architecture.svg)

*Figure 2 maps concrete frontend pages (`8`), components (`15`), and utilities (`6`) to backend route modules (`6`), controllers (`4`), and services (`18`). Notably, `budgetService.js` acts as the shared financial authority invoked by `aiService.js`, `tripController.js`, `groupTripService.js`, `subgroupService.js`, `destinationRecommendationService.js`, and `adaptiveReplanService.js`.*

![Figure 3: Deployment Architecture](diagrams/rendered/03_deployment_architecture.svg)

*Figure 3 illustrates the runtime deployment topology. The browser client loads the Vite-built SPA and establishes REST + WebSocket connections to the single-instance Node.js server (`PORT 5000`), which maintains persistent `TLS + SRV` connections to MongoDB Atlas and outbound HTTPS connections to external APIs. Because `adaptiveMonitorService.js` uses an in-process `isRunning` guard, horizontal multi-instance deployment would require externalizing scheduler locks.*

![Figure 4: Use Case Diagram](diagrams/rendered/04_use_case_diagram.svg)

*Figure 4 summarizes system capabilities across four actors: Individual Travelers (NLP planning, dual-plan generation, editing, refinement, PDF export), Group Organizers (group creation, proposal generation, mediation, subgroup approval, finalization), Group Members (preferences, voting, change requests, subgroup responses, SOS), and the Automated Weather Monitor.*

![Figure 5: Context-Level Data Flow Diagram](diagrams/rendered/05_context_level_dfd.svg)

*Figure 5 presents the Level-0 Context DFD. User inputs (prompts, budgets, preferences, edits, SOS beacons) enter the TravelAI boundary; validated dual itineraries, budgets, maps, notifications, and printouts return to users while external APIs exchange JSON prompts, forecasts, geocoding, and persisted MongoDB documents.*

![Figure 6: Level-1 Data Flow Diagram](diagrams/rendered/06_level1_dfd.svg)

*Figure 6 decomposes TravelAI into five core data processes—1.0 Auth & Profile, 2.0 Trip & Budget Engine, 3.0 Group & Subgroup Engine, 4.0 Proactive Weather Monitor & Notifications, and 5.0 Safety & SOS—showing exact reads/writes against the five MongoDB collections.*

![Figure 7: Frontend Navigation Map](diagrams/rendered/27_frontend_navigation_map.svg)

*Figure 7 traces React Router navigation across public (`/login`, `/register`) and protected routes (`/dashboard`, `/plan-trip`, `/explore-destinations`, `/travel-search`, `/group-trips`, `/my-trips`). Clicking the Explore Destinations card on `Dashboard.jsx` navigates directly to `/explore-destinations` via React Router rather than scrolling in-page.*

### 2.2 Error Handling and Fallback Architecture

Every external dependency is wrapped in bounded timeouts and deterministic fallbacks:
- **LLM Failures:** `callGroqChat()` retries `openai/gpt-oss-120b` failures (truncation `finish_reason === 'length'`, `json_validate_failed`) on `openai/gpt-oss-20b`, fast-fails HTTP `401`, and hands off to `synthesizeItinerary()` when Groq is unreachable.
- **Weather & Geocoding Failures:** Missing `WEATHER_API_KEY` or network timeouts (`5000–8000 ms`) fall back gracefully to curated `INTERCITY_LOCATIONS` and `MONTHLY_CLIMATE` / `SEASONAL_CLIMATE` tables without fabricating live forecasts.
- **Optional Live Search:** Missing `SERPAPI_API_KEY` disables live flight/hotel scraping cleanly while preserving deterministic transport estimates and external booking links.

---

## PART III — COMPLETE FUNCTIONAL MODULE DOCUMENTATION (M01–M12)

### M01 — Authentication and User Preferences
- **Purpose & Problem:** Secures user-owned trips, group memberships, and persistent defaults (`preferredLanguage`, `defaultCurrency`, `travelPreferences`) across sessions.
- **Frontend (`AuthContext.jsx`, `Login.jsx`, `Register.jsx`, `ProfileMenu.jsx`, `LanguageSelector.jsx`, `LanguageContext.jsx`):** Persists the JWT in `localStorage`, injects `Authorization: Bearer <token>` via `api.js`, and switches UI translations (`en`, `hi`, `te`).
- **Backend (`User.js`, `authController.js`, `authRoutes.js`, `authMiddleware.js`):** Hashes passwords using `bcryptjs` (10 salt rounds), signs HS256 JWTs using `JWT_SECRET`, validates bearer tokens in `protect`, and updates profile preferences via `PUT /api/auth/profile`.
- **Interactions & Edge Cases:** Every protected module (`M03`–`M12`) depends on `req.user` populated by `authMiddleware.js`. Duplicate email registration returns HTTP `400`; invalid credentials or expired/malformed JWTs return HTTP `401`.

![Figure 8: Authentication Sequence](diagrams/rendered/10_authentication_sequence.svg)

*Figure 8 traces credential submission from `Login.jsx` through `authController.js` and `bcrypt.compare` against MongoDB `User`, returning a signed JWT cached by `AuthContext.jsx`.*

### M02 — Natural Language Prompt Parsing and Form Synchronization
- **Purpose & Problem:** Eliminates tedious manual form entry by translating free-text travel descriptions into structured `TripPlanner.jsx` state locally in the browser with zero LLM latency.
- **Implementation (`frontend/src/utils/promptParser.js`, `frontend/src/pages/TripPlanner.jsx`):** Extracts `source`, `destination`, `duration`, `travelerCount`, `travelers` (`solo|couple|friends|family|group`), `maxBudget`, `currency` (`INR|USD`), `dateMode` (`exact|month|undecided`), `startDate`, `endDate`, `travelMonth`, `transportPreference`, `journeyType`, and `includeIntercityInBudget`.
- **End-to-End Parsing Demonstration:** Given `"Goa within 25000 budget 3 friends for 4 days starting December 21 from Nellore"`:
  1. `extractJourneyParams()` matches `from Nellore` $\to$ `source: "Nellore"`.
  2. `extractDestination()` matches `Goa` $\to$ `destination: "Goa"`.
  3. Duration extractor matches `4 days` $\to$ `duration: 4`.
  4. Traveler extractor matches `3 friends` $\to$ `travelerCount: 3`, `travelers: "friends"`.
  5. Budget extractor matches `within 25000 budget` $\to$ `maxBudget: 25000`, `currency: "INR"`.
  6. Date extractor resolves `starting December 21` + `duration: 4` $\to$ `dateMode: "exact"`, `startDate` / `endDate` (using `inferUpcomingYear` so past dates roll forward cleanly).
  7. **Conflict & Override Behavior:** Conflicting transport phrases (e.g., `"by train or flight"`) set `transportConflict`; contradictory headcounts (e.g., `"solo trip for 4 people"`) surface inline warnings. Editing the prompt clears stale parser-owned fields unless the user manually overrode them.

### M03 — AI Itinerary Generation, Normalization and Refinement
- **Purpose & Problem:** Synthesizes structured day-by-day Morning, Afternoon, and Evening plans resilient to LLM outages, token truncation, and time-of-day contradictions.
- **Pipeline (`aiService.js`, `itineraryFinalizer.js`, `translationService.js`, `tripController.js`, `RefinementChat.jsx`, `EditActivityModal.jsx`):**
  1. `tripController.generateTrip` validates inputs and invokes `resolveJourneyBudgetContextAsync()` + `analyzeBudgetFeasibility()`. If infeasible, it returns `{ infeasible: true, minimumFeasibleCost, shortfall, adjustmentSuggestions }` immediately without calling Groq.
  2. `allocateAdaptiveBudget()` computes the primary tier mix and `remainingActivityAllowance`.
  3. `callGroqChat()` invokes `openai/gpt-oss-120b` with `response_format: { type: 'json_object' }`. On `json_validate_failed` or `finish_reason === 'length'`, it retries on `openai/gpt-oss-20b`; on HTTP `401` or double failure, `synthesizeItinerary()` generates a deterministic fallback plan substituting genuinely free attractions when constrained.
  4. `validateAndOptimizeBudget()` computes authoritative costs; `allocateSelectiveEnhancedBudget()` guides the enhanced plan (`+25%..+50%` soft target).
  5. `finalizeItinerary()` normalizes slot names (`Morning`, `Afternoon`, `Evening`), strips duplicate slot prefixes, resolves morning-sunset / evening-sunrise contradictions (preserving `userEdited: true` items), and recomputes `dayTotal`.
  6. `RefinementChat.jsx` (`POST /api/trips/refine`) and `translationService.js` (`POST /api/trips/translate`) allow post-generation updates and `en`/`hi`/`te` translation.

![Figure 9: AI Itinerary Generation Sequence](diagrams/rendered/11_itinerary_generation_sequence.svg)

*Figure 9 depicts the full `/api/trips/generate` orchestration across `TripPlanner.jsx`, `tripController.js`, `budgetService.js`, `aiService.js`, `weatherService.js`, and `packingService.js`.*

![Figure 10: AI Retry and Procedural Fallback Sequence](diagrams/rendered/12_ai_fallback_sequence.svg)

*Figure 10 shows the two-step Groq retry (`openai/gpt-oss-120b` $\to$ `openai/gpt-oss-20b`) and deterministic fallback to `synthesizeItinerary()`.*

![Figure 11: Activity Editing and Recalculation Sequence](diagrams/rendered/16_activity_editing_recalculation_sequence.svg)

*Figure 11 traces manual activity edits in `EditActivityModal.jsx` through `POST /api/trips/recalculate-budget`, where `buildAllocationFromEffectiveChoices()` re-derives canonical rates server-side.*

### M04 — Deterministic Budget and Currency Engine
- **Purpose & Problem:** Acts as the sole financial authority across generation, refinement, editing, transport switching, and persistence.
- **Implementation (`budgetService.js`, `tripController.js`, `budgetFormatters.js`, `BudgetSummaryPanel.jsx`):** Enforces pre-generation floor feasibility (`MIN_FLOOR_RATES`), 4-tier mixed allocation (`TIER_RATES`), strict currency parsing (`parseAndValidateCost`, flagging `currency_mismatch`, `mixed_currency`, `unsupported_currency`, `negative_cost`), ordinary meal/transit double-counting exclusion (`isOrdinaryFoodOrTransport`), and server-side tamper rejection (`buildAllocationFromEffectiveChoices` ignores client-supplied component totals and misc ratios, applying `Math.min` for `strict` plans and `Math.max` for `enhanced` plans, defaulting legacy omitted `planType` records safely to `strict`).

![Figure 12: Budget Module Data Flow](diagrams/rendered/07_budget_module_dfd.svg)

*Figure 12 illustrates data movement inside `budgetService.js` from raw itinerary/tier inputs to validated breakdown strings and status flags.*

![Figure 13: Complete Financial Validation Lifecycle](diagrams/rendered/29_financial_validation_lifecycle.svg)

*Figure 13 shows the mandatory server-side validation gate executed on `/generate`, `/recalculate-budget`, `POST /api/trips`, and `PUT /api/trips/:id`.*

![Figure 14: Adaptive Budget Allocation Flowchart](diagrams/rendered/13_budget_allocation_flowchart.svg)

*Figure 14 shows the feasibility gate branching into uncapped tier lookup versus bounded 4-tier enumeration.*

![Figure 15: Adaptive Scoring and Candidate Selection](diagrams/rendered/30_adaptive_scoring_selection.svg)

*Figure 15 details how feasible candidates are scored (`100 - stepPenalty - transportImbalance + activityBonus`) and tie-broken.*

### M05 — Intercity Transportation and Geographic Resolution
- **Purpose & Problem:** Integrates intercity transit into total trip affordability and supports non-curated origin cities.
- **Implementation (`intercityTransportService.js`, `locationResolutionService.js`, `geoUtils.js`, `travelSearchService.js`, `searchController.js`, `TransportOptionsPanel.jsx`, `transportRouteAvailability.js`, `TravelSearch.jsx`):** Resolves curated cities (`INTERCITY_LOCATIONS`) or queries OpenWeatherMap Geocoding (`WEATHER_API_KEY`, cached in `geocodeCache`, detecting `ambiguous_location`), computes Haversine air distance and `1.22x` road distance, evaluates route availability (`island`, `noAirport`, `noRail`, `OVERLAND_GROUPS`), and estimates Flight/Train/Bus/Car ranges.
- **Numerical Mode-Switching Example (`[Historical Verified Evidence]`):** For `Hyderabad -> Goa` (3 days, 2 travelers, `maxBudget = ₹25,000`), destination expenses total `₹16,853`. With Train (`₹5,822` round-trip), `completeEstimatedTotal = ₹22,675`. Switching to Flight (`₹21,992`) updates `reservedJourneyCost` while keeping `destinationTotal = ₹16,853` invariant; switching back to Train restores `₹22,675`.

![Figure 16: Complete Journey Budgeting Flowchart](diagrams/rendered/14_complete_journey_budgeting_flowchart.svg)

*Figure 16 shows how `resolveJourneyBudgetContextAsync()` reserves `reservedJourneyCost` before passing `availableDestinationBudget` to destination tier allocation.*

### M06 — Budget-Aware Accommodation Recommendations
- **Purpose & Problem:** Translates numerical stay allocations into actionable neighborhood guidance without fabricating hotel names or live room tariffs.
- **Implementation (`accommodationService.js`, `AccommodationRecommendations.jsx`):** Derives `roomsNeeded = ceil(travelerCount / 2)` and `nights = max(duration - 1, 1)` from `budgetService.js`, selects `CURATED_AREAS` (Goa, Manali, Jaipur, Srisailam, Paris) or `buildGenericStrategies()`, and generates date-aware Google Hotels, Booking.com, and MakeMyTrip links (plus optional SerpApi hotel search in `travelSearchService.js`).

![Figure 17: Accommodation Recommendation Flowchart](diagrams/rendered/15_accommodation_recommendation_flowchart.svg)

*Figure 17 maps effective stay tier, traveler group type, and date mode to neighborhood strategies and external discovery links.*

### M07 — Day-Wise Weather and Multi-Day Packing
- **Purpose & Problem:** Prevents misleading current-weather assumptions for future trips and ensures packing lists cover every day of the trip.
- **Implementation (`weatherService.js`, `packingService.js`, `WeatherWidget.jsx`, `PackingChecklist.jsx`):** Separates `currentWeather` from `tripWeather` across `exact` (5-day/3-hour forecast + seasonal fallback beyond Day 5), `month` (`MONTHLY_CLIMATE` / `SEASONAL_CLIMATE`), and `undecided` modes. `packingService.js` scans all days in `tripWeather` against `PACKING_THRESHOLDS` (`cold <= 15°C`, `veryCold <= 5°C`, `hot >= 30°C`, `rainPop >= 40%`, `wind >= 30 km/h`) and activity tags, preserving user check-state and custom items via `mergePackingChecklist()`.

### M08 — Destination Explorer and Recommendations
- **Purpose & Problem:** Helps budget-constrained travelers discover feasible destinations before committing to a city.
- **Implementation (`destinationRecommendationService.js`, `searchController.js`, `ExploreDestinations.jsx`, `Dashboard.jsx`, `itineraryImages.js`):** Evaluates 11 curated destinations (`CURATED_DESTINATIONS`) using `0.40*Budget + 0.30*Interest + 0.15*Seasonal + 0.15*Duration`, enforces `min={currentMonth}` (`YYYY-MM`) past-month guards, and displays verified destination imagery.

### M09 — Persistence, Saved Trips, Maps and Printable PDF Export
- **Purpose & Problem:** Enables saving, reloading, mapping, and printing finalized itineraries.
- **Implementation (`Trip.js`, `tripController.js`, `MyTrips.jsx`, `PrintableItinerary.jsx`, `ItineraryMap.jsx`):** Saves Primary (`strict`) and Enhanced (`enhanced`) plans as **separate `Trip` documents**, renders Leaflet + keyless OpenStreetMap tiles with approximate-coordinate disclaimers, and formats dedicated `@media print` layouts in `PrintableItinerary.jsx`.

![Figure 18: Printable PDF Export Workflow](diagrams/rendered/26_pdf_generation_workflow.svg)

*Figure 18 illustrates how `PrintableItinerary.jsx` strips interactive UI controls and sensitive SOS/invite metadata before invoking `window.print()`.*

### M10 — Group Coordination, Subgroups, Voting and Expense Reconciliation
- **Purpose & Problem:** Coordinates `2..12` travelers with divergent budgets, paces, dietary needs, and interests.
- **Implementation (`GroupTrip.jsx`, `GroupSubgroupPanel.jsx`, `GroupTrip.js`, `groupTripController.js`, `groupTripService.js`, `subgroupService.js`, `groupAdaptiveService.js`):** Supports invite-code joining, dual proposals (`recommended`, `compromise`), voting, fairness scoring, deterministic greedy subgroup partitioning with complete-linkage compatibility constraints (`17:30` regrouping checkpoints), and exact minor-unit (`x100`) expense reconciliation.

![Figure 19: Group Trip Lifecycle State Diagram](diagrams/rendered/17_group_trip_lifecycle_state.svg)

*Figure 19 models the `GroupTrip` lifecycle from `planning` through voting, mediation, subgroup splitting, and `finalized` state.*

![Figure 20: Voting and Mediation Sequence](diagrams/rendered/18_voting_and_mediation_sequence.svg)

*Figure 20 traces proposal voting, organizer mediation, and real-time `group-trip:updated` Socket.IO room broadcasts.*

![Figure 21: Group Compatibility Matrix and Hard Constraints](diagrams/rendered/31_group_compatibility_matrix.svg)

*Figure 21 shows hard-constraint screening followed by weighted pairwise compatibility (`>= 0.45`).*

![Figure 22: Subgroup Clustering Flowchart](diagrams/rendered/19_subgroup_clustering_flowchart.svg)

*Figure 22 depicts deterministic complete-linkage assignment sorted by `userId`.*

![Figure 23: Subgroup Reconciliation Flowchart](diagrams/rendered/20_subgroup_reconciliation_flowchart.svg)

*Figure 23 illustrates afternoon subgroup splitting, `17:30` regrouping, and shared vs split expense reconciliation.*

![Figure 24: Shared and Subgroup Expense Reconciliation](diagrams/rendered/32_subgroup_expense_reconciliation.svg)

*Figure 24 details minor-unit (`x100`) distribution and individual `budgetCap` compliance checks.*

![Figure 25: Versioned Group Adaptive Revisions](diagrams/rendered/33_versioned_group_revisions.svg)

*Figure 25 shows `baseItineraryVersion` optimistic concurrency checks (`409` on stale approvals) and vote preservation.*

### M11 — Proactive Weather Monitoring, Adaptive Replanning and Notifications
- **Purpose & Problem:** Detects severe weather shifts on upcoming/active trips and proposes safe indoor replacements without overwriting completed days.
- **Implementation (`adaptiveMonitorService.js`, `adaptiveReplanService.js`, `adaptiveRoutes.js`, `Notification.js`, `PushSubscription.js`, `notificationService.js`, `notificationRoutes.js`, `NotificationBell.jsx`, `AdaptiveTripAssistant.jsx`, `public/sw.js`):** Polls exact-date trips (`6h` upcoming / `30m` active / `15m` adverse) using a `10m` forecast cache and `2h` cooldown, persists deduplicated `Notification` documents, emits `notification:new`, and sends optional privacy-safe Web Push payloads via `sw.js` (`push` + `notificationclick` listeners only; no offline asset caching).

![Figure 26: Proactive Weather Monitoring Activity](diagrams/rendered/22_weather_monitoring_activity.svg)

*Figure 26 traces trip eligibility filtering, cached forecast fetching, change detection, and notification dispatch.*

![Figure 27: Weather Scheduler and Notification Deduplication](diagrams/rendered/34_weather_scheduler_deduplication.svg)

*Figure 27 highlights the `isRunning` overlap guard, `10m` cache, `2h` cooldown, and `(user, dedupeKey)` unique sparse index.*

![Figure 28: Individual Adaptive Replanning Sequence](diagrams/rendered/21_adaptive_replanning_sequence.svg)

*Figure 28 shows weather disruption detection, completed-day locking, and automatic budget recalculation upon approval.*

![Figure 29: Notification and Web Push Sequence](diagrams/rendered/25_notification_web_push_sequence.svg)

*Figure 29 illustrates dual-channel delivery via Socket.IO `notification:new` and coordinate-free Web Push payloads.*

### M12 — Real-Time SOS, Location Sharing and Offline Safety Resources
- **Purpose & Problem:** Provides group travelers with consent-bounded live safety beacons and deterministic emergency contact directories.
- **Implementation (`groupTripSocket.js`, `sosLocationService.js`, `groupTripController.js`, `GroupTrip.jsx`, `SafetyLocalPulse.jsx`, `travelSafety.js`, `emergencyContacts.js`):** Authenticates Socket.IO handshakes via JWT, enforces `GroupTrip.exists` room membership, rate-limits alerts (`8/60s`) and GPS updates (`12/60s`, `>= 5m` delta, `2048 B` max), expires SOS windows (`60m`), redacts coordinates after retention (`+24h`), and bundles regional emergency contacts directly in frontend JS utilities.

![Figure 30: SOS Alert Lifecycle State Diagram](diagrams/rendered/23_sos_alert_lifecycle_state.svg)

*Figure 30 models SOS transitions across `active`, `stopped`, `expired`, `resolved`, and `redacted`.*

![Figure 31: Live GPS Sharing Sequence](diagrams/rendered/24_live_gps_sharing_sequence.svg)

*Figure 31 traces authenticated room join, `group-trip:sos-location` validation, delta filtering, and room broadcast.*

![Figure 32: SOS Consent, Expiry and Retention](diagrams/rendered/35_sos_consent_expiry_retention.svg)

*Figure 32 summarizes explicit SOS consent, `60m` expiry, and `+24h` automatic coordinate redaction.*

---

## PART IV — COMPLETE ALGORITHMIC AND MATHEMATICAL REFERENCE

> [!NOTE]
> TravelAI's deterministic algorithms guarantee **internal estimate compliance** against canonical planning tables (`TIER_RATES`, `MIN_FLOOR_RATES`, `RATE_ASSUMPTIONS`), **not** global optimality over real-world market prices. Algorithms 1 and 3 include step-by-step pseudocode; the remaining algorithms are documented through exact mathematical formulations, constants, and implementation steps. Unless explicitly marked as executed test evidence, numerical walkthroughs below are labeled `[Illustrative Calculation]`.

### 4.1 Financial & Budget Optimization Algorithms (Algorithms 1–11)

#### Algorithm 1: Minimum Budget Feasibility Analysis
- **Problem Definition:** Before invoking the LLM, determine whether a user's `maxBudget` can cover minimum viable lodging, food, local transport, and buffer for $N$ travelers over $D$ days assuming all sightseeing activities are free.
- **Inputs / Outputs:** Inputs: `preferredTier`, `maxBudget` ($B_{\max}$), `travelerCount` ($N \ge 1$), `duration` ($D \ge 1$), `currency` (`INR|USD`). Outputs: `{ feasible, hasMaxBudget, minimumFeasibleCost, shortfall, roomsNeeded, nights, minComponents }`.
- **Assumptions & Constants (`MIN_FLOOR_RATES`, `budgetService.js:467–480`):** 2 travelers per room; minimum 1 night even for 1-day trips. INR floor: `(stay=600, food=350, trans=250, misc=0.05)`; USD floor: `(stay=20, food=12, trans=8, misc=0.05)`.
- **Mathematical Formulation:**
  $$\text{nights} = \max(D - 1, 1), \quad \text{roomsNeeded} = \lceil N / 2 \rceil$$
  $$C_{\min\text{Stay}} = \text{round}(r_s^{\text{floor}} \cdot \text{roomsNeeded} \cdot \text{nights}), \quad C_{\min\text{Food}} = \text{round}(r_f^{\text{floor}} \cdot N \cdot D), \quad C_{\min\text{Trans}} = \text{round}(r_t^{\text{floor}} \cdot D)$$
  $$S_{\min} = C_{\min\text{Stay}} + C_{\min\text{Food}} + C_{\min\text{Trans}}, \quad C_{\min\text{Misc}} = \text{round}(S_{\min} \cdot 0.05), \quad C_{\min} = S_{\min} + C_{\min\text{Misc}}$$
  $$\text{feasible} \iff \text{round}(B_{\max}) \ge C_{\min}, \quad \text{shortfall} = \max(0, C_{\min} - \text{round}(B_{\max}))$$
- **Pseudocode:**
  ```text
  function analyzeBudgetFeasibility(preferredTier, maxBudget, N, D, currency):
    nights = max(D - 1, 1); rooms = ceil(N / 2)
    floor = MIN_FLOOR_RATES[currency]
    minStay = round(floor.stay * rooms * nights)
    minFood = round(floor.food * N * D)
    minTrans = round(floor.transport * D)
    S_min = minStay + minFood + minTrans
    minMisc = round(S_min * floor.miscBufferRatio)
    C_min = S_min + minMisc
    if maxBudget == null or maxBudget <= 0: return { feasible: true, minimumFeasibleCost: C_min, shortfall: 0 }
    return { feasible: round(maxBudget) >= C_min, minimumFeasibleCost: C_min, shortfall: max(0, C_min - round(maxBudget)) }
  ```
- **Complexity, Edge Cases & Refs:** $O(1)$ time and space. `duration = 1` still reserves `1` night. Minimum financial feasibility is a **necessary** precondition, not a guarantee that downstream LLM/procedural itinerary construction will succeed with paid activities. Source: `budgetService.js:518–580`; Tests: `regressionCore.test.js`.

#### Algorithm 2: Canonical Tier-Rate Selection
- **Problem Definition:** Map `(currency, tierName)` to deterministic unit rates without trusting client-supplied unit prices.
- **Constants (`TIER_RATES`, `budgetService.js:11–52, 482–487`):**
  - INR: `budget (1200, 600, 400, 0.05)`, `moderate (3500, 1500, 1600, 0.08)`, `luxury (11000, 4000, 4500, 0.10)`.
  - USD: `budget (35, 20, 12, 0.05)`, `moderate (110, 55, 40, 0.08)`, `luxury (280, 140, 120, 0.10)`.
- **Complexity & Refs:** $O(1)$ lookup; falls back to `moderate` if `tierName` is unrecognized. Source: `budgetService.js:482–487`.

#### Algorithm 3: Adaptive Multi-Criteria Expense Allocation
- **Problem Definition:** Select a mixed-tier combination $(s, f, t)$ of stay, food, and local transport tiers that stays close to `preferredTier` while leaving a meaningful `remainingActivityAllowance` within $B_{\max}$.
- **Inputs / Outputs:** Inputs: `preferredTier`, `maxBudget`, `travelerCount`, `duration`, `currency`. Outputs: `{ stayTier, foodTier, transportTier, effectiveRates, components, remainingActivityAllowance, compromises, effectiveChoices }`.
- **Step-by-Step & Enumeration:** Uses 4-tier order `TIER_ORDER = ['luxury', 'moderate', 'budget', 'floor']` with `startIdx = TIER_ORDER.indexOf(normTier)`: `luxury` ($s_0=0$) evaluates $4^3 = 64$ candidates; `moderate` ($s_0=1$) evaluates $3^3 = 27$ candidates; `budget` ($s_0=2$) evaluates $2^3 = 8$ candidates. For each $(s, f, t)$, `miscRatio = min(m_s, m_f, m_t)`. Candidates with `subtotal + round(subtotal * miscRatio) > maxBudget` are pruned.
- **Pseudocode:**
  ```text
  function allocateAdaptiveBudget(preferredTier, maxBudget, N, D, currency):
    feas = analyzeBudgetFeasibility(...)
    if not feas.feasible: return { ...feas, allocation: null }
    if not feas.hasMaxBudget: return uniformTier(preferredTier)
    s0 = TIER_ORDER.indexOf(preferredTier); best = null
    for s in s0..3, f in s0..3, t in s0..3:
      cand = computeCandidate(s, f, t, s0, maxBudget, N, D, currency)
      if cand != null and isBetter(cand, best): best = cand
    return buildAllocationResult(best || computeCandidate(3, 3, 3))
  ```
- **Complexity & Refs:** Bounded $O(K^3)$ with $K \le 4$ ($\le 64$ iterations $\implies O(1)$). Source: `budgetService.js:588–757`; Tests: `regressionCore.test.js`.

#### Algorithm 4: Candidate Scoring and Tie-Breaking
- **Problem Definition:** Rank feasible mixed-tier candidates $(s, f, t)$ to balance tier fidelity, transport parity, and sightseeing allowance.
- **Mathematical Formulation (`budgetService.js:677–705`):**
  $$\text{stepPenalty} = 18(s - s_0) + 16(f - s_0) + 14(t - s_0), \quad \text{transportImbalance} = 12 \cdot \max(0, t - \min(s, f) - 1)$$
  $$A_{\text{meaningful}} = \min(c_{\text{day}} \cdot D,\; 0.10 \cdot B_{\max}), \quad c_{\text{day}} = \begin{cases} 40 & \text{USD} \\ 1000 & \text{INR} \end{cases}$$
  $$\text{activityBonus} = \begin{cases} +25 & A_{\text{act}} \ge A_{\text{meaningful}} \\ +5 & 0 < A_{\text{act}} < A_{\text{meaningful}} \\ -20 & A_{\text{act}} = 0 \end{cases}, \quad \text{score} = 100 - \text{stepPenalty} - \text{transportImbalance} + \text{activityBonus}$$
- **Tie-Breaker:** Higher `score` $\to$ higher `actAllow` $\to$ lower `sIdx` (better stay tier).

#### Algorithm 5: Activity Allowance Calculation and Rounding
- **Problem Definition:** Compute the maximum integer `actAllow` ($A_{\text{act}}$) such that `subtotal + actAllow + round((subtotal + actAllow) * miscRatio) <= maxBudget`.
- **Formula (`budgetService.js:665–671`):**
  $$A_{\text{act}} = \max\left(0,\; \left\lfloor \frac{B_{\max}}{1 + m} - S \right\rfloor\right), \quad \text{while } S + A_{\text{act}} + \text{round}((S + A_{\text{act}}) \cdot m) > B_{\max}: A_{\text{act}} \leftarrow A_{\text{act}} - 1$$
- **Note:** `actAllow` is a **maximum planning allowance** for activities, not a forced minimum expenditure.

##### Worked Example A — Adaptive Allocation Competing Candidates (`[Illustrative Calculation]`)
For **Manali, 4 days (`nights=3`), 4 travelers (`rooms=2`), `preferredTier = moderate` ($s_0=1$), `maxBudget = ₹50,000`** ($A_{\text{meaningful}} = \min(4000, 5000) = ₹4,000$):

| Candidate `(stay, food, trans)` | `stay + food + trans` ($S$) | $m$ | `baseTotal` | `actAllow` | `stepPen` | `transImb` | `actBonus` | `score` | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `(moderate, moderate, moderate)` `(1,1,1)` | `21000+24000+6400 = 51400` | `0.08` | `55,512` | — | — | — | — | — | Rejected (`> 50,000`) |
| `(moderate, budget, moderate)` `(1,2,1)` | `21000+9600+6400 = 37000` | `0.05` | `38,850` | `10,619` | `16` | `0` | `+25` | **109** | **Selected (Highest)** |
| `(budget, moderate, moderate)` `(2,1,1)` | `7200+24000+6400 = 37600` | `0.05` | `39,480` | `10,019` | `18` | `0` | `+25` | `107` | Competing |
| `(moderate, budget, budget)` `(1,2,2)` | `21000+9600+1600 = 32200` | `0.05` | `33,810` | `15,419` | `30` | `0` | `+25` | `95` | Competing |
| `(moderate, budget, floor)` `(1,2,3)` | `21000+9600+1000 = 31600` | `0.05` | `33,180` | `16,019` | `44` | `12` | `+25` | `69` | Penalized (`transImb=12`) |

Verified against frozen `budgetService.allocateAdaptiveBudget`: `(moderate, budget, moderate)` wins with `score = 109` and `remainingActivityAllowance = ₹10,619`.

#### Algorithm 6: Selective Enhanced Allocation
- **Problem Definition:** Generate a meaningful upgraded alternative using a **soft planning target** of $+25\%\text{–}50\%$ over `primaryTotal` ($C_p$) rather than jumping straight to full luxury (`+150%–215%`).
- **Formulation (`budgetService.js:765–873`):** Enumerates `(s, f, t)` from primary `(pStay, pFood, pTrans)` up to `luxury` in `['floor', 'budget', 'moderate', 'luxury']` with $m = \max(m_s, m_f, m_t)$ and soft target $T_{\text{ideal}} = 1.375 \cdot C_p$:
  $$\text{score} = 100 - \frac{|E_{\text{base}} - T_{\text{ideal}}|}{T_{\text{ideal}}} \times 100 + 30 \cdot \mathbf{1}_{[1.25 C_p,\, 1.50 C_p]}(E_{\text{base}})$$
  $$\text{enhancedActivityAllowance} = \max\big(c_{\text{act}} \cdot D,\; T_{\text{ideal}} > E_{\text{base}} ? \text{round}(T_{\text{ideal}}) - E_{\text{base}} : \text{round}(0.12 \cdot E_{\text{base}})\big)$$

##### Worked Example B — Selective Enhanced Upgrade Candidates & Target vs Final Total (`[Illustrative Calculation]`)
Starting from **Manali Primary (`C_p = ₹49,056`, `stay=moderate, food=budget, trans=moderate`)**, `T_ideal = round(1.375 × 49,056) = ₹67,452` (`+25%..+50%` band `[₹61,320, ₹73,584]`):

| Upgrade Candidate `(s, f, t)` | $S$ | $m$ | `estimatedBaseTotal` ($E_{\text{base}}$) | Band Bonus | `score` | Preliminary `actAllow` | Final Total if `actAllow` Spent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `(moderate, moderate, luxury)` | `63,000` | `0.10` | **`69,300`** | `+30` | **127.26** | `8,316` (`12%` of `69,300`) | `(63000+8316) + 10% = ₹78,448` |
| `(moderate, moderate, moderate)` | `51,400` | `0.08` | `55,512` | `0` | `82.30` | `11,940` (`67,452 - 55,512`) | `(51400+11940) + 8% = ₹68,407` |
| `(luxury, budget, moderate)` | `82,000` | `0.10` | `90,200` | `0` | `66.27` | `10,824` | `(82000+10824) + 10% (9,282) = ₹102,106` |

*Key Distinction:* `indicativeTarget` (`₹67,452`) is a **soft planning target**, and `enhancedActivityAllowance` is a **preliminary activity ceiling** passed to Groq. When `validateAndOptimizeBudget()` recalculates `miscBuffer` over **essential subtotal + actual activity costs** (`63,000 + 8,316 = 71,316` $\implies$ `misc = 7,132`), the final validated total becomes `₹78,448` (or `₹68,407` for `(moderate, moderate, moderate)`), NOT `₹67,452`.

#### Algorithms 7–11: Currency Parsing, Double-Counting Prevention, Tamper Resistance, Journey Reservation & Mode Switching
- **Algorithm 7 (`detectExplicitCurrencies`, `parseAndValidateCost`, `budgetService.js:70–388`):** Recognizes INR (`₹`, `INR`, `Rs`, `Rs.`) and USD (`$`, `USD`, `US$`), case-insensitive; rejects negative numbers, unsupported symbols (`€`, `£`, `A$`), mixed currencies, and cross-currency tokens (`currency_mismatch`) with zero conversion; takes `Math.max` on ranges.
- **Algorithm 8 (`isOrdinaryFoodOrTransport`, `budgetService.js:402–465`):** Excludes ordinary meals (`breakfast|lunch|dinner|thali|dhaba|cafe|restaurant`) and ordinary commutes (`auto-rickshaw|local bus|metro|cab transfer`) unless paired with premium exceptions (`cruise|safari|ropeway|ferry|boat`) or sightseeing nouns (`temple|fort|museum|beach|trek`).
- **Algorithm 9 (`buildAllocationFromEffectiveChoices`, `budgetService.js:1599–1653`):** Maps `effectiveChoices.{stay, food, transport}` back to canonical tier tables and ignores client-supplied component amounts.
- **Algorithm 10 (`buildJourneyResolutionFromEstimate`, `budgetService.js:1281–1597`):** Reserves `reservedJourneyCost = chosenOption.estimatedMax` from `originalMaxBudget` first when `includeIntercityInBudget === true`.
- **Algorithm 11 (`recalculateBudget`, `tripController.js`, `budgetService.js:1151–1177`):** Mode switching updates `reservedJourneyCost` and `completeEstimatedTotal` while leaving `destinationTotal` invariant.

### 4.2 Geographic, Transport, Accommodation, Discovery, AI & Weather Algorithms (Algorithms 12–21)

- **Algorithm 12 — Haversine Distance (`intercityTransportService.js:112–121`, `sosLocationService.js:10–17`):** $d = 2R\arcsin\sqrt{\sin^2(\Delta\phi/2)+\cos\phi_1\cos\phi_2\sin^2(\Delta\lambda/2)}$, $R=6371\text{ km}$; `surfaceKm = round(airKm * 1.22)` (or `CURATED_ROUTE_DISTANCES_KM`). Complexity: $O(1)$.
- **Algorithm 13 — Dynamic Geographic Resolution (`locationResolutionService.js:120–298`, `geoUtils.js`):** Supports canonical aliases (`Arunachalam`/`Thiruvannamalai`/`Arunachaleswarar Temple` $\to$ `Tiruvannamalai`, `Kashi`/`Banaras` $\to$ `Varanasi`, `Ooty` $\to$ `Udhagamandalam`, `Pondicherry` $\to$ `Puducherry`), curated `INTERCITY_LOCATIONS` lookup $\to$ `geocodeCache` $\to$ OpenWeatherMap Geocoding (`8000 ms` timeout, `limit=5`, `ambiguous_location` guard). Unknown destinations return `resolved: false, lat: null, lng: null` without fabricating India-center coordinates.
- **Algorithm 14 — Mode-Specific Transport Estimation (`intercityTransportService.js:18–50, 201–339`):** `inrPerUsd = 84`, `tripMultiplier = round_trip ? 2 : 1`. Flight: `(1800+4.2*airKm)` short / `(4500+5.2*airKm)` long (`[0.80, 1.38]`); Train: `(180+1.15*surfaceKm)` (`[0.70, 1.55]`); Bus: `(150+1.45*surfaceKm)` (`[0.75, 1.40]`); Car: `ceil(N/4)` vehicles $\times ((surfaceKm/15)\cdot 102 + 1.65\cdot surfaceKm)$ (`[0.90, 1.20]`).
- **Algorithm 15 — Accommodation Allocation (`accommodationService.js`):** Derives `roomsNeeded = ceil(N/2)`, `nights = max(D-1, 1)` from `budgetService.js`; maps to `CURATED_AREAS` or `buildGenericStrategies()` + date-aware external links.
- **Algorithm 16 — Destination Recommendation (`destinationRecommendationService.js:39–259`):** `Score = round(0.40*Budget + 0.30*Interest + 0.15*Seasonal + 0.15*Duration)`. Tie-break: `feasible` $\to$ `score` $\to$ `estimatedMin` $\to$ alphabetical. Complexity: $O(M)$ evaluation + $O(M \log M)$ final sort = $O(M \log M)$ for $M=11$ curated hubs.
- **Algorithm 17 — NLP Prompt Parsing (`promptParser.js:1–474`):** Deterministic regex extraction for source, destination, duration, dates (`inferUpcomingYear`), headcount, relationship, budget, currency, and conflict flags.
- **Algorithm 18 — AI Retry, Stage Isolation & Procedural Fallback (`aiService.js`):** `openai/gpt-oss-120b` $\to$ `openai/gpt-oss-20b` retry on truncation/`json_validate_failed`; Strict and Enhanced stages run in independent `try/catch` blocks with per-plan `generationSource` provenance; procedural fallback uses canonical `geoCenter.normalized` and labelled generic placeholders for uncurated destinations.
- **Algorithm 19 — Itinerary Finalization (`itineraryFinalizer.js:1–235`):** Normalizes slots (`Morning`, `Afternoon`, `Evening`), strips duplicate prefixes, resolves slot contradictions (unless `userEdited: true`), syncs day titles.
- **Algorithm 20 — Day-Wise Weather Aggregation (`weatherService.js`):** Queries OpenWeatherMap using canonical `weatherQuery`, groups 3-hour intervals by local date (`unixSec + tzOffsetSec`), ranks conditions (`Thunderstorm > Snow > Rain > ... > Clear`), preserves partial forecast days alongside `unavailable` days, and fills supported cities with `MONTHLY_CLIMATE` / `SEASONAL_CLIMATE`.
- **Algorithm 21 — Multi-Day Packing (`packingService.js:19–428`):** Evaluates all trip days against `PACKING_THRESHOLDS` (`cold<=15°C`, `veryCold<=5°C`, `hot>=30°C`, `rainPop>=40%`, `wind>=30 km/h`) and preserves check-state/custom items via `mergePackingChecklist()`.

### 4.3 Group, Subgroup, Adaptive & SOS Algorithms (Algorithms 22–34)

- **Algorithm 22 — Group Fairness (`groupTripService.js:14–25, 120–250`):** `FairnessScore = round(0.35*Budget + 0.30*MustVisit + 0.20*Pace + 0.15*Dietary)`, `PACE_ACTIVITY_TARGETS = { relaxed: 2, balanced: 3, active: 4 }`.
- **Algorithm 23 — Group Preference Mediation (`groupTripService.js`, `groupTripController.js`):** Generates `recommended` & `compromise` proposals, records `ProposalVoteSchema` votes, and switches `activeProposalKey`.
- **Algorithm 24 — Subgroup Compatibility (`subgroupService.js:28–112`):** `Compat(A,B) = 0.50*J(int) + 0.20*min(cap)/max(cap) + 0.15*PaceCompat + 0.15*J(mv)`, threshold `>= 0.45`, preceded by hard accessibility/rest vs active-pace checks.
- **Algorithm 25 — Deterministic Greedy Subgroup Partitioning (`subgroupService.js:120–196`):**
  - *Classification:* Deterministic greedy partitioning with complete-linkage compatibility constraints (**not** globally optimal clustering).
  - *Complexity:* Sorting $N$ members takes $O(N \log N)$. The nested loop compares each member against all existing subgroup members ($O(N^2)$ compatibility evaluations); each evaluation performs interest/mustVisit set operations of size $O(I)$ ($I$ = average interest list length). Total time: $O(N \log N + N^2 \cdot I)$ ($N \le 12$); space: $O(N \cdot I)$.
- **Algorithm 26 — Minor-Unit Reconciliation (`subgroupService.js:300–416`):** Computes shared & split costs in integer minor units (`x100`), assigns `floor(total/N)` plus `+1` minor unit to the first $R$ members, guaranteeing $\sum \text{MemberTotals} \equiv \text{GroupTotal}$.
- **Algorithm 27 — Individual Cap Enforcement (`groupTripService.js:31–113`, `subgroupService.js:374–392`):** Enforces `totalMajor <= budgetCap`; high fairness never overrides a hard cap violation.
- **Algorithms 28–31 — Adaptive Revisions, Locking, Monitoring & Deduplication (`adaptiveReplanService.js`, `groupAdaptiveService.js`, `adaptiveMonitorService.js`, `notificationService.js`):** Locks `completedDays` (`400` if altered), preserves `id` & `votes[]` on unchanged activities, rejects stale `baseItineraryVersion` (`409`), polls at `6h`/`30m`/`15m` with `10m` cache & `2h` cooldown, and deduplicates via `(user, dedupeKey)` unique sparse index.
- **Algorithms 32–34 — SOS Lifecycle, Socket Auth & Redaction (`sosLocationService.js`, `groupTripSocket.js`, `notificationService.js`):** `60m` expiry, `24h` retention, `5m` min delta, `2048 B` max payload, `[-5m, +60s]` skew, `8/60s` alert & `12/60s` GPS rate limits, `redactExpiredCoordinatesIfNeeded()`, and coordinate-free Web Push payloads.

##### Worked Example C — Complete Six-Member Subgroup Compatibility & Minor-Unit Reconciliation (`[Illustrative Calculation]`)
Verified directly against frozen `subgroupService.js` for **6 members** (`duration = 3`, `nights = 2`, `rooms = 3`, `moderate` tier: `stay=3500`, `food=1500`, `trans=1600`, `misc=8%`), with `U5` submitting a `prefer_rest` change request for Day 2:

| Member | Interests | Pace | Budget Cap (₹) | Must-Visit |
| :--- | :--- | :--- | :---: | :--- |
| `U1` (Aarav) | `beaches, food` | `balanced` | `15,000` | `Baga` |
| `U2` (Bhavna) | `beaches, food` | `balanced` | `15,000` | `Baga` |
| `U3` (Charan) | `heritage, culture` | `balanced` | `14,000` | `Aguada` |
| `U4` (Divya) | `heritage, culture` | `balanced` | `14,000` | `Aguada` |
| `U5` (Esha) | `relaxation` (`prefer_rest`) | `relaxed` | `12,000` | `—` |
| `U6` (Farhan) | `adventure` | `active` | `16,000` | `—` |

*Pairwise Compatibility Matrix (`threshold = 0.45`):*

| | `U1` | `U2` | `U3` | `U4` | `U5` | `U6` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`U1`** | `1.0000` | **`1.0000`** | `0.3367` | `0.3367` | `0.2350` | `0.2625` |
| **`U2`** | **`1.0000`** | `1.0000` | `0.3367` | `0.3367` | `0.2350` | `0.2625` |
| **`U3`** | `0.3367` | `0.3367` | `1.0000` | **`1.0000`** | `0.2464` | `0.2500` |
| **`U4`** | `0.3367` | `0.3367` | **`1.0000`** | `1.0000` | `0.2464` | `0.2500` |
| **`U5`** | `0.2350` | `0.2350` | `0.2464` | `0.2464` | `0.8500` | `0.1500` |
| **`U6`** | `0.2625` | `0.2625` | `0.2500` | `0.2500` | `0.1500` | `0.8500` |

*Greedy Assignment & Regrouping:* Sorted `U1..U6` form 4 subgroups via deterministic greedy subgroup partitioning with complete-linkage compatibility constraints: `Subgroup A: Beaches & Food (U1, U2)`, `Subgroup B: Culture & Heritage (U3, U4)`, `Subgroup C: Relaxed & Accessible (U5)`, and `Subgroup D: Adventure (U6)`. All 4 subgroups reunite at `regroupLocation` at `17:30`.

*Minor-Unit Reconciliation Summary:*
- **Shared Accommodation:** `₹21,000` (`3` rooms × `2` nights × `₹3,500`)
- **Shared Food:** `₹27,000` (`6` travelers × `3` days × `₹1,500`)
- **Shared Base Local Transport:** `₹4,800` (`3` days × `₹1,600`)
- **Subgroup Activities:** `₹2,600` (`sg_2_1`: `₹1,000`, `sg_2_2`: `₹800`, `sg_2_3`: `₹0`, `sg_2_4`: `₹800`)
- **Additional Subgroup Transport:** `₹2,400` (`3` extra subgroups × `₹800`)
- **Miscellaneous (`8%`):** `₹4,624` (`744 + 744 + 768 + 768 + 768 + 832`)
- **Final Group Total:** `₹62,424` (`21,000 + 27,000 + 4,800 + 2,600 + 2,400 + 4,624`)

| Member | Subgroup | Shared (₹) | Subgroup Act + Split Trans (₹) | Misc 8% (₹) | Total (₹) | Cap (₹) | Remaining (₹) | Within Cap |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `U1` (Aarav) | `sg_2_1` (`₹500` act, `₹0` trans) | `8,800` | `500` | `744` | **10,044** | `15,000` | `4,956` | Yes |
| `U2` (Bhavna) | `sg_2_1` (`₹500` act, `₹0` trans) | `8,800` | `500` | `744` | **10,044** | `15,000` | `4,956` | Yes |
| `U3` (Charan) | `sg_2_2` (`₹400` act, `₹800/2` trans) | `8,800` | `800` | `768` | **10,368** | `14,000` | `3,632` | Yes |
| `U4` (Divya) | `sg_2_2` (`₹400` act, `₹800/2` trans) | `8,800` | `800` | `768` | **10,368** | `14,000` | `3,632` | Yes |
| `U5` (Esha) | `sg_2_3` (`₹0` act, `₹800` trans) | `8,800` | `800` | `768` | **10,368** | `12,000` | `1,632` | Yes |
| `U6` (Farhan) | `sg_2_4` (`₹800` act, `₹800` trans) | `8,800` | `1,600` | `832` | **11,232** | `16,000` | `4,768` | Yes |

Sum of member totals: $10044 + 10044 + 10368 + 10368 + 10368 + 11232 = \mathbf{₹62,424} \equiv \text{groupTotal}$ (exact to 1 minor unit).

---

## PART V — DATABASE ARCHITECTURE (`5` MONGOOSE MODELS)

TravelAI persists all domain state in MongoDB Atlas across five Mongoose models. Complete field-by-field machine-readable definitions are also maintained in [Database_Schema_Inventory.json](api/Database_Schema_Inventory.json).

![Figure 33: Database ER Diagram](diagrams/rendered/08_database_er_diagram.svg)

*Figure 33 shows entity relationships: a `User` owns `Trip` documents, creates or joins `GroupTrip` documents, receives `Notification` documents, and registers `PushSubscription` endpoints; finalizing a `GroupTrip` creates a linked `Trip` referenced by `finalizedTripId`.*

![Figure 34: Domain Model Class Diagram](diagrams/rendered/09_domain_model_class.svg)

*Figure 34 details key attributes, embedded arrays, and optimistic versioning fields across `Trip`, `GroupTrip`, and `Notification`.*

### 5.1 `User` (`backend/models/User.js`)
- **Purpose:** Stores authenticated user credentials and persistent travel/localization defaults.
- **Fields:** `name` (String, required), `email` (String, required, unique, lowercase), `password` (String, required, `bcryptjs` 10-round hash), `preferredLanguage` (`'en'|'hi'|'te'`, default `'en'`), `defaultCurrency` (`'INR'|'USD'`, default `'INR'`), `travelPreferences: { preferredTier, pace }`, `createdAt` (Date).
- **Security:** Passwords are never returned in API responses (`-password` projection in `protect` and `authController`).

### 5.2 `Trip` (`backend/models/Trip.js`)
- **Purpose & Separate Persistence:** Stores **one** itinerary per document (`planType: 'strict' | 'enhanced' | null`). Primary (`strict`) and Enhanced (`enhanced`) plans are saved as **separate `Trip` documents** so each saved plan maintains its own `itineraryVersion`, `completedDays`, `adaptiveProposals`, and manual edit history independently.
- **Embedded Schemas:** `ActivitySchema` (`time: Morning|Afternoon|Evening`, `title`, `description`, `location`, `estimatedCost`, `tips`, `coordinates.{lat, lng}`), `DayPlanSchema` (`day`, `title`, `theme`, `activities`, `dayTotal`), `PackingItemSchema` (`id`, `item`, `category`, `completed`), `CostValidationErrorSchema`, `SourceCitationSchema`.
- **Key Fields:** `user` (ref `User`, required), `source`, `destination` (required), `country` (default `'India'`), `transportPreference`, `journeyType`, `includeIntercityInBudget` (Boolean), `selfArrangedJourneyCost`, `confirmPrepaidZeroJourney`, `transportEstimate`, `dateMode` (`exact|month|undecided|null`), `startDate`, `endDate`, `travelMonth`, `duration` (`1..14`), `budget`, `maxBudget`, `travelers`, `travelerCount`, `estimatedCost` (`currency`, `budgetScope`, `reservedJourneyCost`, `destinationEstimatedTotal`, `completeEstimatedTotal`, `validationStatus`, `components`, `breakdown`), `upgradeDetails`, `itinerary`, `weatherSnapshot`, `accommodationRecommendations`, `completedDays`, `adaptiveProposals`, `adaptiveAlerts`, `adaptiveRevisionHistory`, `packingChecklist`, `groupSnapshot`, `itineraryVersion`.

### 5.3 `GroupTrip` (`backend/models/GroupTrip.js`)
- **Purpose & Concurrency:** Coordinates `2..12` members with `{ timestamps: true, optimisticConcurrency: true }`.
- **Embedded Schemas:** `GroupMemberSchema` (`user`, `name`, `role: organizer|member`, `preferences.{budgetCap, mustVisit, interests, pace, dietaryNeeds, optionalActivities, transportPreference, accommodationPreference}`), `ProposalVoteSchema` (`user`, `vote: upvote|downvote`), `SafetyAlertSchema` (`id`, `type: check-in|sos`, `status: active|stopped|expired|resolved`, `isLive`, `place`, `coordinates`, `expiresAt`, `coordinateExpiresAt`, `coordinatesRedacted`, `acknowledgedBy`), `ChangeRequestSchema` (`targetDay`, `requestType`, `status: pending|addressed|withdrawn`).
- **Indexes:** `inviteCode` (unique uppercase), `creator`, `members.user`.

### 5.4 `Notification` (`backend/models/Notification.js`) & `PushSubscription` (`backend/models/PushSubscription.js`)
- **`Notification`:** `user` (ref `User`), `category` (`10` enum values: `weather_change`, `adaptive_proposal`, `group_change_request`, `subgroup_assignment`, `subgroup_approval`, `group_revision`, `sos_alert`, `sos_acknowledgement`, `sos_resolution`, `safety_reminder`), `severity` (`info|warning|critical`), `title` (`<=160`), `body` (`<=500`), `tripId`, `groupTripId`, `alertId`, `proposalId`, `linkPath`, `dedupeKey`, `read`, `readAt`. Indexes: `{ user: 1, createdAt: -1 }`, `{ user: 1, dedupeKey: 1 }` (unique sparse).
- **`PushSubscription`:** `user`, `endpoint`, `keys.{p256dh, auth}`, `userAgent`. Unique index `{ user: 1, endpoint: 1 }`.

*Sanitized `Trip` JSON Example (`[Illustrative]`):*
```json
{
  "_id": "676000000000000000000101",
  "source": "Hyderabad",
  "destination": "Goa",
  "duration": 3,
  "travelerCount": 2,
  "planType": "strict",
  "includeIntercityInBudget": true,
  "estimatedCost": {
    "currency": "INR",
    "budgetScope": "complete_journey",
    "reservedJourneyCost": 5822,
    "destinationEstimatedTotal": 16853,
    "completeEstimatedTotal": 22675,
    "isBudgetFeasible": true,
    "validationStatus": "within_budget"
  }
}
```

---

## PART VI — REST API (`54` ENDPOINTS) AND SOCKET.IO PROTOCOL

All `54` mounted REST endpoints and `9` directional Socket.IO entries are cataloged in [API_Inventory.json](api/API_Inventory.json). Below are the complete endpoint groups plus sanitized request–response examples for the 13 major workflows.

### 6.1 Endpoint Inventory Summary (`54` Mounted Endpoints)
- **Root & Public Weather (`backend/server.js`):** `GET /` (Public), `GET /api/weather` (Public).
- **Auth (`/api/auth`, `4`):** `POST /register` (Public), `POST /login` (Public), `GET /me` (JWT), `PUT /profile` (JWT).
- **Trips (`/api/trips`, `9`, JWT):** `POST /generate`, `POST /refine`, `POST /recalculate-budget`, `POST /translate`, `POST /`, `GET /`, `GET /:id` (owner), `PUT /:id` (owner), `DELETE /:id` (owner).
- **Search (`/api/search`, `4`, JWT):** `POST /flights`, `POST /hotels`, `POST /transport-estimate`, `POST /destinations`.
- **Group Trips (`/api/group-trips`, `25`, JWT):** `GET /`, `POST /`, `POST /join`, `GET /:id`, `PATCH /:id/settings`, `PATCH /:id/preferences`, `POST /:id/leave`, `DELETE /:id/members/:memberId`, `POST /:id/generate`, `POST /:id/vote`, `POST /:id/mediate`, `POST /:id/finalize`, `POST /:id/safety-alerts/:alertId/acknowledge`, `POST /:id/safety-alerts/:alertId/location`, `POST /:id/safety-alerts/:alertId/:action`, `POST /:id/change-requests`, `PATCH /:id/change-requests/:requestId`, `DELETE /:id/change-requests/:requestId`, `POST /:id/subgroups/suggest`, `POST /:id/subgroups/:subgroupPlanId/respond`, `POST /:id/subgroups/:subgroupPlanId/approve`, `POST /:id/adaptive-propose`, `POST /:id/adaptive-approve/:proposalId`, `POST /:id/adaptive-reject/:proposalId`, `DELETE /:id`.
- **Adaptive (`/api/adaptive`, `5`, JWT + owner):** `GET /:tripId/status`, `POST /:tripId/complete-day`, `POST /:tripId/check`, `POST /:tripId/proposals/:proposalId/approve`, `POST /:tripId/proposals/:proposalId/reject`.
- **Notifications (`/api/notifications`, `5`, JWT):** `GET /`, `POST /:id/read`, `POST /read-all`, `POST /push-subscribe`, `POST /push-unsubscribe`.

### 6.2 Representative Request–Response Workflows (`[Illustrative Sanitized Payloads]`)

1. **Authentication (`POST /api/auth/login`):** Request `{ "email": "traveler@example.com", "password": "***" }` $\to$ `200` `{ "_id": "...", "name": "Aarav", "token": "<jwt>" }`; `401` on invalid credentials.
2. **Trip Generation (`POST /api/trips/generate`, JWT):** Request `{ "source": "Hyderabad", "destination": "Goa", "duration": 3, "travelerCount": 2, "budget": "moderate", "maxBudget": 25000, "currency": "INR", "includeIntercityInBudget": true }` $\to$ `200` `{ "strictPlan": {...}, "enhancedPlan": {...}, "transportEstimate": {...}, "weatherSnapshot": {...}, "packingChecklist": [...] }` or `{ "infeasible": true, "minimumFeasibleCost": ..., "shortfall": ... }`.
3. **Budget Recalculation (`POST /api/trips/recalculate-budget`, JWT):** Sends `{ "itinerary": [...], "effectiveChoices": {...}, "transportPreference": "flight", "includeIntercityInBudget": true }` $\to$ `200` server-verified `estimatedCost` (ignores client-supplied totals).
4. **Trip Saving (`POST /api/trips`, JWT):** Saves single `Trip` (`planType: "strict" | "enhanced"`) $\to$ `201` saved document.
5. **Transport Estimation (`POST /api/search/transport-estimate`, JWT):** `{ "source": "Nellore", "destination": "Goa", "travelerCount": 3, "journeyType": "round_trip", "currency": "INR" }` $\to$ `200` `{ "status": "estimated", "options": [...] }`.
6. **Destination Recommendations (`POST /api/search/destinations`, JWT):** `{ "maxBudget": 25000, "duration": 4, "travelerCount": 2, "travelMonth": "2026-12" }` $\to$ `200` scored list (`CURATED_DESTINATIONS`); rejects past months.
7. **Group Creation & Joining (`POST /api/group-trips`, `POST /api/group-trips/join`, JWT):** Organizer receives `inviteCode`; members join via `{ "inviteCode": "REDACTED_CODE" }` (`404` invalid code, `409` member limit reached).
8. **Group Preferences (`PATCH /api/group-trips/:id/preferences`, JWT member):** Updates `{ "budgetCap": 15000, "interests": ["beaches", "food"], "pace": "balanced" }`.
9. **Proposal Generation & Voting (`POST /api/group-trips/:id/generate`, `POST /api/group-trips/:id/vote`):** Organizer generates `recommended` & `compromise`; members vote `{ "proposalKey": "recommended", "vote": "upvote" }`.
10. **Subgroup Suggestion & Approval (`POST .../subgroups/suggest`, `POST .../subgroups/:subgroupPlanId/approve`):** Organizer suggests Day $k$ subgroups $\to$ members respond (`accept|decline`) $\to$ organizer approves and triggers `reconcileSubgroupBudgets()`.
11. **Adaptive Proposal Approval (`POST /api/adaptive/:tripId/proposals/:proposalId/approve`, JWT owner):** Applies indoor replacements, locks `completedDays`, and recalculates budget (`409` if already resolved).
12. **Notifications (`GET /api/notifications`, `POST /api/notifications/read-all`, JWT):** Returns `{ "items": [...], "unreadCount": 2, "total": 5 }`.
13. **SOS Location Sharing (`POST /api/group-trips/:id/safety-alerts/:alertId/location`, JWT sender):** Validates coordinates & timestamps; returns `410` if expired, `403` if non-sender.

### 6.3 Socket.IO Event Protocol (`7` Unique Event Names / `9` Directional Entries)

Authenticated via `socket.handshake.auth.token` (`groupTripSocket.js`):
- `group-trip:join` (`Client -> Server`, ack): Validates `ObjectId` + `GroupTrip.exists({ _id, 'members.user': userId })`.
- `group-trip:leave` (`Client -> Server`): Leaves room `group-trip:<groupTripId>`.
- `group-trip:safety-alert` (`Bidirectional`, `8/60s` rate limit, ack): Deduplicates via `clientAlertId`, persists `SafetyAlertSchema`, broadcasts to room, and creates `sos_alert` notifications.
- `group-trip:sos-location` (`Bidirectional`, `12/60s` rate limit, ack): Sender-only, `<= 2048 B`, `>= 5m` delta filter, broadcasts coordinates or `group-trip:sos-status` on expiry.
- `group-trip:updated` (`Server -> Room`): Emitted on group mutations (`groupTripController.js`).
- `group-trip:sos-status` (`Server -> Room`): Emitted on `stopped`, `resolved`, or `expired`.
- `notification:new` (`Server -> user:<userId>`): Emitted by `notificationService.createNotification()`.

---

## PART VII — INTEGRATED END-TO-END WORKFLOWS

The 21 integrated workflows span the full platform lifecycle: (1) Registration/Login (`AuthContext`); (2) NLP prompt extraction (`promptParser.js`); (3) Dual-plan `strict` + `enhanced` generation (`aiService.js` + `budgetService.js`, with `+25%–50%` soft planning target); (4) Complete journey budget reservation (`resolveJourneyBudgetContextAsync`); (5) Interactive transport mode switching (`TransportOptionsPanel.jsx` $\to$ `/recalculate-budget`); (6) Budget-aligned accommodation neighborhood recommendations (`accommodationService.js`); (7) Inline activity editing and server recalculation (`EditActivityModal.jsx`); (8) Conversational refinement (`RefinementChat.jsx`); (9) Multi-day weather-aware packing (`packingService.js`); (10) Separate `Trip` saving, reloading, and PDF printing (`MyTrips.jsx`, `PrintableItinerary.jsx`); (11) Group creation & out-of-band invite joining (`GroupTrip.jsx`); (12) Member preference collection & dual group proposals; (13) Proposal voting & organizer mediation; (14) Deterministic greedy subgroup partitioning with complete-linkage compatibility constraints & `17:30` regrouping (`GroupSubgroupPanel.jsx`); (15) Minor-unit shared/subgroup reconciliation (`reconcileSubgroupBudgets`); (16) Group finalization (`finalizedTripId`) & PDF export; (17) Proactive weather disruption detection (`adaptiveMonitorService.js`); (18) Versioned individual/group adaptive revision with `completedDays` lock; (19) Persistent notifications (`NotificationBell.jsx`) & optional Web Push (`sw.js`); (20) Consent-bounded SOS activation & live GPS sharing (`groupTripSocket.js`); and (21) SOS acknowledgement, stopping, resolution, and `+24h` coordinate redaction.

---

## PART VIII — USER INTERFACE AND USER EXPERIENCE

TravelAI implements an **Alpine Slate & Emerald** light design system (`#EEF2F6` topographic canvas, `#FFFFFF` cards with `1px solid #E2E8F0`, `#0F766E` deep teal primary CTA, `#0F172A` headings, and `tabular-nums` currency alignment) across `8` pages (`Dashboard`, `TripPlanner`, `ExploreDestinations`, `TravelSearch`, `MyTrips`, `GroupTrip`, `Login`, `Register`) and `15` reusable components (`AccommodationRecommendations`, `AdaptiveTripAssistant`, `BudgetSummaryPanel`, `EditActivityModal`, `GroupSubgroupPanel`, `ItineraryMap`, `LanguageSelector`, `NotificationBell`, `PackingChecklist`, `PrintableItinerary`, `ProfileMenu`, `RefinementChat`, `SafetyLocalPulse`, `TransportOptionsPanel`, `WeatherWidget`).

![Figure 35: SOS Live Map Member View](assets/screenshots/01_sos_live_map_member.png)

*Figure 35 displays the Group Trip safety workspace: deterministic regional emergency contacts (`Police`, `Ambulance`, `Fire`, `Tourist Helpline`), group check-in controls, and the live Leaflet + OpenStreetMap SOS beacon map.*

![Figure 36: Group Subgroups and Reconciliation](assets/screenshots/02_member_subgroups_reconciliation.png)

*Figure 36 illustrates Day 2 afternoon subgroup splits (`Subgroup A` / `Subgroup B`), the shared regrouping checkpoint, member acceptance badges, and minor-unit reconciled member totals.*

![Figure 37: Responsive 390px Mobile Group View](assets/screenshots/03_responsive_390px_group.png)

*Figure 37 confirms responsive `390px` mobile layout across the notification drawer, adaptive disruption controls, and group action forms without horizontal overflow.*

![Figure 38: Destination Explorer — Varanasi and Udaipur](assets/screenshots/04_explorer_varanasi_udaipur.png)

*Figure 38 presents the Destination Explorer with verified Ganga ghats (Varanasi) and City Palace/Lake Pichola (Udaipur) imagery, `Match XX/100` badges, and interest tags.*

---

## PART IX — TESTING AND VALIDATION

TravelAI's verification evidence is strictly classified by execution status in [Test_Evidence_Inventory.md](testing/Test_Evidence_Inventory.md):

| Verification Category | Command / Evidence Source | Reported Outcome | Classification & Scope |
| :--- | :--- | :--- | :--- |
| **Backend Unit & Regression** | `npm test` (`backend/test/*.test.js`) | **38 / 38 PASS** | Executed automated tests (`regressionCore`, `subgroup`, `groupAdaptive`, `notifications`, `sosLocation`, `weatherMonitor`, `stage10_1_regression`) |
| **Live MongoDB Integration** | `npm run test:live` (`stage812_integration_harness.js`) | **4 / 4 PASS** | Executed live integration (`INT_SUBGROUP`, `INT_GROUP_ADAPTIVE`, `INT_NOTIFICATIONS`, `INT_MONITOR`) |
| **Frontend Production Build** | `npm run build` (Vite `8.4.4`) | **PASS (`1,864` modules)** | Executed build verification |
| **Playwright Chrome E2E** | Isolated Chromium contexts | **Scenarios A, B, C, E, F PASS** | Executed browser E2E (`Scenario D` automatic weather monitor UI `NOT_EXECUTED`; closed-tab Web Push `BLOCKED`) |
| **Finalized Group PDF** | Stage 8.12.11 sanitized PDF check | **12 / 12 PASS** | Retained sanitized PDF assertion evidence |
| **Historical `R1–R15`** | Earlier stage reports | **No retained full harness** | `5` core reconstructed checks run inside `regressionCore.test.js`; `R1–R15` is **not** claimed as fully re-executed |

---

## PART X — SECURITY, PRIVACY AND RELIABILITY

![Figure 39: Security Trust Boundary](diagrams/rendered/28_security_trust_boundary.svg)

*Figure 39 maps trust boundaries across the untrusted browser client, JWT/Socket.IO authentication gates, server-side financial and SOS validators, and MongoDB Atlas.*

- **Authentication & Authorization:** `bcryptjs` (10 rounds), HS256 JWT (`authMiddleware.js`), owner/member/organizer role checks on REST routes, and JWT + `GroupTrip.exists` room authorization on Socket.IO.
- **Financial & Input Integrity:** Server-side `budgetService.js` ignores client summary totals; `parseAndValidateCost` rejects cross-currency injection; past-month exploration is blocked.
- **Rate Limiting & Privacy:** Socket.IO throttles safety alerts (`8/60s`) and GPS updates (`12/60s`); `Notification` enforces `(user, dedupeKey)` uniqueness; SOS windows expire (`60m`), coordinates redact after `+24h`, and Web Push payloads omit GPS coordinates.
- **Historical Credential Clarification:** Active `.env` files (`backend/.env`) are actively gitignored (`.gitignore:6`) and have **never** been committed to Git history (`git ls-files` and `git log` empty). Current `.env.example`, `backend/.env.example`, and `frontend/.env.example` contain placeholders only. However, commit `3ace104` (*"Sanitize backend environment example"*) sanitized a historical `WEATHER_API_KEY` credential that had appeared in `backend/.env.example` in earlier commits (`7bb902a`..`97d11aa`). Because Git history is preserved unchanged under the freeze, that historical commit remains in Git history (key rotation/revocation is recommended if that historical key is still active).
- **Non-Certification Disclaimer:** Implemented safeguards do **not** constitute production-grade security certification. `mongoose@8.6.0` (`8.24.15` lock) carries transitive `mongodb` audit advisories, and `adaptiveMonitorService.js` is single-instance.

---

## PART XI — RESEARCH AND METHODOLOGY

1. **Formal Problem Definition:** Given $(o, d, D, N, B_{\max}, U, \tau_{\text{pref}}, \text{mode})$, synthesize $I = \{D_1, \dots, D_D\}$ minimizing tier compromise subject to:
   - **Strict Budget Invariant:** *Every successfully generated and validated strict itinerary satisfies its configured estimated budget ceiling* ($C_{\text{complete}}(I_{\text{strict}}) \le B_{\max}$), subject to minimum financial feasibility ($B_{\max} \ge C_{\min}$), successful itinerary construction, and server-side validation. This invariant explicitly **excludes** enhanced plans, uncapped plans (`maxBudget = null`), manually edited over-budget plans, and real-world vendor price fluctuations.
   - **Currency Invariant:** Cross-currency tokens $\notin \{U\}$ never silently contribute to totals.
   - **Group Minor-Unit Invariant:** $\sum_{i=1}^N \text{Total}_i \equiv \text{GroupTotal}$.
   - **Completed-Day Lock Invariant:** $\forall k \in \text{completedDays},\; D_k^{\text{after}} \equiv D_k^{\text{before}}$.
2. **Proposed Experimental Baselines & Metrics (Not Yet Executed):**
   - *Baselines:* Unconstrained LLM JSON (`B1`), uniform single-tier stepping (`B2`), and TravelAI mixed-tier `allocateAdaptiveBudget()`.
   - *Metrics:* Budget Compliance Rate (BCR), Activity-Allowance Retention Ratio, Subgroup Compatibility Satisfaction, and Tamper-Rejection Rate.
   - *Qualification:* Research experiments have **not** yet been executed; TravelAI claims implemented engineering contributions only, not experimentally established superiority or literature-verified novelty.

---

## PART XII — INSTALLATION, CONFIGURATION AND MAINTENANCE

- **Node.js Requirement:** `^20.19.0 || >=22.12.0` (required by installed Vite `8.4.4`).
- **Required Backend Env (`backend/.env`):** `PORT` (`5000`), `MONGODB_URI`, `JWT_SECRET`, `GROQ_API_KEY`.
- **Optional Backend Env:** `AI_MODEL` (`openai/gpt-oss-120b`), `GEMINI_API_KEY` (legacy/unused at runtime), `CORS_ORIGIN`, `WEATHER_API_KEY`, `SERPAPI_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `MONITOR_UPCOMING_INTERVAL_MS`, `MONITOR_ACTIVE_INTERVAL_MS`, `MONITOR_ADVERSE_INTERVAL_MS`, `MONITOR_CACHE_TTL_MS`, `MONITOR_ALERT_COOLDOWN_MS`, `SOS_EXPIRY_MINUTES`, `SOS_COORDINATE_RETENTION_HOURS`.
- **Frontend Env (`frontend/.env`):** `VITE_API_BASE_URL` (defaults to `http://localhost:5000/api`).

```bash
# Backend setup & verification
cd backend && npm install && npm start
cd backend && npm test && npm run test:live

# Frontend setup & production build
cd frontend && npm install && npm run dev
cd frontend && npm run build

# Reproducible documentation PDF/TXT build, bookmarking/QA, and math verification
# (Install marked, katex, playwright-core in an external tool dir & pymupdf in Python)
node docs/scripts/build_pdf.mjs
python docs/scripts/add_pdf_bookmarks_and_qa.py
node docs/scripts/verify_math_examples.mjs
```

---

## PART XIII — LIMITATIONS AND FUTURE ENHANCEMENTS

1. **Heuristic Rates & Live Pricing:** `TIER_RATES` and `RATE_ASSUMPTIONS` are static planning baselines, not guaranteed live fares/tariffs.
2. **Geographic & Catalog Scope:** Road distances approximate `1.22 * airKm`; Explorer covers `11` curated destinations.
3. **External Provider & Forecast Horizons:** Overpass POI queries are blocked in restricted environments; 5-day OpenWeatherMap forecasts fall back to seasonal climatology beyond Day 5.
4. **Offline & Service Worker Scope:** `frontend/public/sw.js` registers `push` and `notificationclick` listeners only and does **not** cache runtime API responses or map tiles offline.
5. **Emergency, Scheduler & QA Scope:** SOS alerts notify connected group members only (no external emergency dispatch); `adaptiveMonitorService.js` is single-instance; browser **Scenario D** is `NOT_EXECUTED`; closed-tab Web Push is `BLOCKED` in automated QA; `mongoose@8.6.0` (`8.24.15` lock) carries transitive `mongodb` audit advisories.
6. **Future Enhancements:** Distributed scheduler locks (BullMQ/Agenda), live booking/fare-locking APIs, offline IndexedDB/Workbox caching, and empirical evaluation of the proposed research baselines.

---

## APPENDICES

- **Appendix A — Frozen Git Baseline:** Branch `feature/integrated-travel-planning`, commit `2f791209f0381b39a6c62f8045146bcea6f5aafa`, tag `v2.1-stage8.12-freeze`. Total tracked files: `107` (`98` app/root + `9` historical `docs/`). Tracked `.env` files: `0` (`backend/.env` gitignored at `.gitignore:6`).
- **Appendix B — Retained Inventories & Reports:** `docs/architecture/Module_Inventory.json`, `docs/api/API_Inventory.json`, `docs/api/Database_Schema_Inventory.json`, `docs/algorithms/Algorithm_Extraction.md`, `docs/testing/Test_Evidence_Inventory.md`, `docs/security/Security_and_Limitations_Audit.md` (superseded intermediate audits and historical stage reports are preserved in `D:\TravelAI_Archive`).
- **Appendix C — Diagram Suite (`35` SVGs):** `docs/diagrams/src/01_*.mmd` .. `35_*.mmd` and `docs/diagrams/rendered/01_*.svg` .. `35_*.svg`.
- **Appendix D — Technical Glossary:** *Authoritative Budget Engine* (`budgetService.js`), *Complete Journey Budgeting* (reserving intercity transport before destination tiers), *Deterministic Greedy Subgroup Partitioning with Complete-Linkage Compatibility Constraints* (all-pairs compatibility inside subgroups without transitive chaining), *Minor-Unit Reconciliation* (integer `x100` exact splitting), *Optimistic Concurrency* (`itineraryVersion` + Mongoose `optimisticConcurrency`).
