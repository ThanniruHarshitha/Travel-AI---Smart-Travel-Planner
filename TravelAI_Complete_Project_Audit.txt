# TravelAI – AI-Powered Smart Travel Planner
## Comprehensive Final Project Audit & Technical Reference

**Document Version:** Final Acceptance Freeze (v2.0)  
**Audit Date:** 2026-12-08  
**Git Commit Reference:** `00bc195` (with final acceptance freeze & documentation updates)  
**Status:** Functional Development Complete — Ready for Acceptance Freeze  
**Academic Context:** Final-Year B.Tech Computer Science and Engineering Major Project  

---

## Chapter 1: Executive Summary

### 1.1 Project Overview
**TravelAI** is a full-stack, budget-constrained AI travel planning web application built with **React 19**, **Vite 8**, **Node.js**, **Express.js**, **MongoDB Atlas (Mongoose)**, and the **Groq API**. It addresses the unreliability of unconstrained Large Language Model (LLM) travel itineraries by decoupling creative itinerary synthesis (handled by the LLM) from authoritative financial computation (handled by a deterministic backend service).

### 1.2 Problem Addressed
Conventional travel planning requires time-consuming manual research across fragmented blogs, maps, weather forecasts, and booking platforms. Furthermore, unconstrained LLM-based travel planners frequently hallucinate attraction prices, ignore group size and duration scaling, omit local transport and food buffers, and generate itineraries that violate the user's maximum budget ceiling.

### 1.3 Proposed Solution
TravelAI introduces a **hybrid deterministic-generative architecture**:
1. **Pre-generation minimum budget feasibility analysis** (`analyzeBudgetFeasibility`) evaluates whether the user's `maxBudget` can support minimum floor rates before any LLM call is made.
2. **Multi-criteria adaptive expense allocation** (`allocateAdaptiveBudget`) enumerates supported `(stay, food, transport)` tier combinations and selects a balanced allocation that preserves comfort and sightseeing allowance within `maxBudget`.
3. **Strict post-generation budget enforcement** (`validateAndOptimizeBudget` + `synthesizeItinerary` procedural fallback + `constructionFailed` guard) guarantees that no over-budget primary itinerary is returned as a compliant plan.
4. **Selective enhanced itinerary generation** (`allocateSelectiveEnhancedBudget`) targets ~25–50% additional expenditure above the validated primary plan rather than blindly upgrading all categories to luxury.

### 1.4 Project Objectives & Scope
- Deliver personalized, day-wise (1–14 days) Morning/Afternoon/Evening itineraries in **INR (`₹`)** and **USD (`$`)**.
- Enforce hard budget constraints on primary plans while preserving user-entered activity prices during manual editing.
- Coordinate itinerary generation with live/forecast OpenWeatherMap weather, weather/activity-aware packing checklists, interactive Leaflet/OpenStreetMap maps, natural-language refinement, MongoDB Atlas persistence, WhatsApp sharing, and print-friendly PDF export.

---

## Chapter 2: Problem Statement and Motivation

### 2.1 Limitations of Conventional Travel Planning
- **Fragmented Information:** Travelers must cross-reference attractions, dining, transit, weather, and packing across separate tools.
- **Budget Drift:** Without a unified cost model, accommodation, food, and local transport expenses quickly exceed the intended ceiling.
- **Generic Recommendations:** Static templates fail to adapt to traveler count, group type, or weather advisories.

### 2.2 Limitations of Unconstrained LLM Itineraries
- **Price Hallucination:** LLMs often invent unrealistic or outdated ticket prices.
- **Double-Counting:** LLMs may list ordinary meals or local cab rides as separate paid activities alongside daily food/transport budgets.
- **Currency Confusion:** Prompts without strict currency validation can mix `₹` and `$` symbols.

### 2.3 Motivation for Separating AI Generation from Deterministic Calculation
By making `backend/services/budgetService.js` the sole mathematical authority, TravelAI ensures reproducible, auditable, and tamper-resistant expense totals while allowing the LLM (`openai/gpt-oss-120b`) to focus on geographic, cultural, and experiential curation.

---

## Chapter 3: Functional and Non-Functional Requirements

### 3.1 Functional Requirements (Implemented)
- **FR-1 Authentication:** User registration, login, password hashing (`bcryptjs`), and JWT-protected routes.
- **FR-2 Dual-Plan Generation:** Generation of a budget-constrained Primary Plan (`strictPlan`) and a Selective Enhanced Plan (`enhancedPlan`).
- **FR-3 Feasibility & Failure Handling:** Pre-generation infeasible-budget rejection (`infeasible: true`) and post-generation construction-failure handling (`constructionFailed: true`).
- **FR-4 Currency Validation:** Explicit detection and rejection of currency mismatches (`INR` vs `USD`) and malformed/negative costs.
- **FR-5 Manual Editing & Recalculation:** Add, edit, and delete activities with automatic server-side recalculation (`POST /api/trips/recalculate-budget`).
- **FR-6 Natural-Language Refinement:** Conversational itinerary updates (`POST /api/trips/refine`) preserving primary budget constraints and independent enhanced assumptions.
- **FR-7 Context Coordination:** OpenWeatherMap integration, deterministic packing checklist, Leaflet/OSM map, MongoDB Atlas CRUD, WhatsApp sharing, and print-friendly PDF export.

### 3.2 Non-Functional Requirements
- **NFR-1 Security & Integrity:** Server-side recalculation ignores client-manipulated totals; ownership checks enforce `trip.user === req.user._id`.
- **NFR-2 Reliability:** Model retry (`openai/gpt-oss-20b`), procedural itinerary fallback (`synthesizeItinerary`), and seasonal weather fallback.
- **NFR-3 Usability:** Responsive React 19 SPA with clear budget status badges (`Within Budget`, `Optimized to Fit`, `Exceeds Budget`, `Infeasible Budget`).

---

## Chapter 4: Complete Technology Stack

| Layer | Technology | Declared Version (`package.json`) | Purpose | Implementation Location |
|---|---|---|---|---|
| Frontend | React / React DOM | `^19.2.8` | Component-based SPA UI & state | `frontend/src/` |
| Frontend | React Router DOM | `^7.18.2` | Client-side routing (`/`, `/planner`, `/trips`) | `frontend/src/App.jsx` |
| Frontend | Vite | `^8.2.0` | Dev server & production bundler | `frontend/vite.config.js` |
| Frontend | Lucide React | `^1.31.0` | UI icon set | `frontend/src/components/` |
| Maps | Leaflet + OpenStreetMap | `^1.9.4` | Interactive map with keyless OSM tiles | `frontend/src/components/ItineraryMap.jsx` |
| Backend | Node.js / Express.js | `^4.21.0` | REST API server & routing | `backend/server.js`, `backend/routes/` |
| Database | MongoDB Atlas / Mongoose | `^8.6.0` | Cloud NoSQL persistence & schemas | `backend/models/Trip.js`, `User.js` |
| Auth | jsonwebtoken / bcryptjs | `^9.0.2` / `^2.4.3` | JWT issuance & password hashing | `backend/controllers/authController.js` |
| AI | groq-sdk | `^1.6.0` | Groq inference (`openai/gpt-oss-120b`, `20b` retry) | `backend/services/aiService.js` |
| Weather | OpenWeatherMap API | REST v2.5 | Current weather & 5-day forecast | `backend/services/weatherService.js` |
| Config | dotenv / cors | `^16.4.5` / `^2.8.5` | Environment config & CORS | `backend/server.js` |

*Note:* Groq is the **inference provider**; `openai/gpt-oss-120b` (primary) and `openai/gpt-oss-20b` (retry) are the underlying language models.

---

## Chapter 5: System Architecture and Design

TravelAI follows a three-tier client-server architecture:
1. **Presentation Layer (React 19 SPA):** Manages user input, dual-plan state (`strictPlan` vs `enhancedPlan`), interactive maps, packing checklists, and print-friendly PDF export.
2. **Application & Service Layer (Express.js):** Routes requests through `authMiddleware.js` to `tripController.js`, which coordinates `budgetService.js`, `aiService.js`, `weatherService.js`, `packingService.js`, and `geoUtils.js`.
3. **Data & External Service Layer:** MongoDB Atlas (`travelai` database) stores `users` and `trips`; Groq API performs LLM inference; OpenWeatherMap provides weather data; OpenStreetMap provides map tiles.

---

## Chapter 6: Complete Module-Wise Documentation

### 6.1 User Registration Module
- **Objective:** Create a new user account with securely hashed credentials.
- **Files & Functions:** `backend/controllers/authController.js` (`registerUser`), `backend/models/User.js`, `frontend/src/pages/Register.jsx`.
- **Input/Output:** `{ name, email, password }` -> `201 Created` `{ token, user: { _id, name, email } }`.
- **Internal Processing:** Validates required fields, checks duplicate email, hashes password via `bcryptjs` (`genSalt(10)`), stores `User`, signs JWT.

### 6.2 User Authentication Module
- **Objective:** Authenticate existing users and protect private API routes.
- **Files & Functions:** `authController.js` (`loginUser`, `getMe`), `backend/middleware/authMiddleware.js` (`protect`), `frontend/src/context/AuthContext.jsx`.
- **Error Handling:** Returns `401 Unauthorized` for invalid credentials or missing/expired JWTs.

### 6.3 Dashboard Module
- **Objective:** Provide authenticated users with navigation to Trip Planner and Saved Trips.
- **Files:** `frontend/src/pages/Dashboard.jsx`.

### 6.4 Travel Preference Collection Module
- **Objective:** Capture destination, duration (1–14), traveler count, group type, interests, currency (`INR`/`USD`), preferred tier, and optional `maxBudget`.
- **Files:** `frontend/src/pages/TripPlanner.jsx`.

### 6.5 Minimum Budget Feasibility Analysis Module
- **Objective:** Reject budgets below `MIN_FLOOR_RATES` before calling Groq.
- **Files & Functions:** `backend/services/budgetService.js` (`analyzeBudgetFeasibility`).
- **Output:** `{ feasible, minimumFeasibleCost, shortfall, minComponents }`.

### 6.6 Adaptive Expense Allocation Module
- **Objective:** Select a balanced `(stayTier, foodTier, transportTier)` combination within `maxBudget`.
- **Files & Functions:** `backend/services/budgetService.js` (`allocateAdaptiveBudget`).

### 6.7 Primary AI Itinerary Generation Module
- **Objective:** Generate a day-wise primary itinerary guided by `allocateAdaptiveBudget()`.
- **Files & Functions:** `backend/services/aiService.js` (`generateTripPlan`, `callGroqChat`).

### 6.8 Deterministic Budget Validation Module
- **Objective:** Independently compute stay, food, transport, activities, and misc buffer.
- **Files & Functions:** `backend/services/budgetService.js` (`validateAndOptimizeBudget`, `calculateBudgetOnly`).

### 6.9 Procedural Itinerary Fallback Module
- **Objective:** Synthesize a deterministic itinerary when Groq is unavailable or exceeds `maxBudget`.
- **Files & Functions:** `backend/services/aiService.js` (`synthesizeItinerary`, `synthesizePlanForTier`).

### 6.10 Selective Enhanced Itinerary Generation Module
- **Objective:** Generate an upgraded plan targeting ~25–50% above the primary total.
- **Files & Functions:** `budgetService.js` (`allocateSelectiveEnhancedBudget`), `aiService.js`.

### 6.11 Currency Validation Module
- **Objective:** Detect currency mismatches (`INR` vs `USD`) and malformed/negative costs.
- **Files & Functions:** `budgetService.js` (`parseAndValidateCost`, `detectExplicitCurrencies`), `budgetFormatters.js` (`validateActivityCostInput`).

### 6.12 Manual Activity Editing Module
- **Objective:** Allow users to add, edit, or delete activities while preserving manual prices.
- **Files:** `frontend/src/components/EditActivityModal.jsx`, `TripPlanner.jsx`.

### 6.13 Automatic Budget Recalculation Module
- **Objective:** Recalculate totals server-side after manual edits without stale-response overwrites.
- **Files & Functions:** `tripController.js` (`recalculateBudget`), `TripPlanner.jsx`.

### 6.14 Natural-Language Itinerary Refinement Module
- **Objective:** Apply user chat instructions while respecting `maxBudget` on primary plans.
- **Files & Functions:** `aiService.js` (`refineTripPlan`), `frontend/src/components/RefinementChat.jsx`.

### 6.15 Weather Integration Module
- **Objective:** Fetch live/5-day forecast from OpenWeatherMap with seasonal fallback.
- **Files & Functions:** `backend/services/weatherService.js` (`getDestinationWeather`), `WeatherWidget.jsx`.

### 6.16 Intelligent Packing Checklist Module
- **Objective:** Generate weather- and activity-aware packing items, preserving checked/custom items.
- **Files & Functions:** `backend/services/packingService.js` (`generatePackingChecklist`), `PackingChecklist.jsx`.

### 6.17 Interactive Map Module
- **Objective:** Render activity markers on keyless OpenStreetMap tiles.
- **Files & Functions:** `ItineraryMap.jsx`, `backend/utils/geoUtils.js` (`normalizeDestination`, `getActivityCoordinates`).

### 6.18 Saved Trip Management Module
- **Objective:** Persist, list, view, update, and delete trips in MongoDB Atlas.
- **Files & Functions:** `tripController.js` (`saveTrip`, `getUserTrips`, `getTripById`, `updateTrip`, `deleteTrip`), `MyTrips.jsx`.

### 6.19 WhatsApp Sharing Module
- **Objective:** Format and share itinerary summaries via `https://wa.me/`.
- **Files:** `TripPlanner.jsx`, `MyTrips.jsx`.

### 6.20 Printable Itinerary & PDF Export Module
- **Objective:** Render a dedicated print-friendly layout with expense transparency and disclaimers.
- **Files:** `frontend/src/components/PrintableItinerary.jsx`.

### 6.21 Error Handling & Failure States Module
- **Objective:** Display `#infeasible-budget-panel`, `#construction-failed-panel`, and validation error boxes cleanly.
- **Files:** `TripPlanner.jsx`, `BudgetSummaryPanel.jsx`.

---

## Chapter 7: Detailed AI and LLM Integration

`backend/services/aiService.js` implements a **sequential 2-stage LLM pipeline** (not autonomous agents):
1. **Input Normalization:** `normalizeDestination(destination)` resolves city/country; `parseOptionalMaxBudget(maxBudget)` normalizes ceiling.
2. **Stage 1 (`strictPrompt`):** Injects `Stay`, `Food`, `Transport`, and `Remaining Activity Allowance` from `allocateAdaptiveBudget()`, plus weather context. Requests raw JSON with `daysCount` days and 3 activities (`Morning`, `Afternoon`, `Evening`) per day.
3. **Model Retry vs Budget Enforcement:** `callGroqChat()` retries with `openai/gpt-oss-20b` only on model/JSON-parse failure. Post-generation budget enforcement checks `strictPlan.estimatedCost.max <= maxBudget`; if exceeded, it engages `synthesizeItinerary()` directly (or returns `constructionFailed: true` if fallback cannot fit).
4. **Stage 2 (`enhancedPrompt`):** Calls `allocateSelectiveEnhancedBudget()` **before** Stage 2, passing `effectiveChoices`, `enhancedActivityAllowance`, and `indicativeTarget` into `enhancedPrompt`.

---

## Chapter 8: Budget Optimization Algorithm and Mathematical Formulation

### 8.1 Expense Rate Model (`TIER_RATES` and `MIN_FLOOR_RATES`)

| Currency | Tier | Stay / Room / Night | Food / Person / Day | Transport / Group / Day | Misc Ratio |
|---|---|---:|---:|---:|---:|
| INR | `floor` | ₹600 | ₹350 | ₹250 | 5% |
| INR | `budget` | ₹1,200 | ₹600 | ₹400 | 5% |
| INR | `moderate` | ₹3,500 | ₹1,500 | ₹1,600 | 8% |
| INR | `luxury` | ₹11,000 | ₹4,000 | ₹4,500 | 10% |
| USD | `floor` | $20 | $12 | $8 | 5% |
| USD | `budget` | $35 | $20 | $12 | 5% |
| USD | `moderate` | $110 | $55 | $40 | 8% |
| USD | `luxury` | $280 | $140 | $120 | 10% |

### 8.2 Mathematical Formulation
- $\text{roomsNeeded} = \lceil \text{travelerCount} / 2 \rceil$
- $\text{nights} = \max(\text{duration} - 1, 1)$
- $\text{stay} = \text{round}(\text{stayPerRoomNight} \times \text{roomsNeeded} \times \text{nights})$
- $\text{food} = \text{round}(\text{foodPerPersonDay} \times \text{travelerCount} \times \text{duration})$
- $\text{transport} = \text{round}(\text{transportPerGroupDay} \times \text{duration})$
- $\text{subtotal} = \text{stay} + \text{food} + \text{transport} + \text{activities}$
- $\text{miscBuffer} = \text{round}(\text{subtotal} \times \text{miscBufferRatio})$
- $\text{total} = \text{subtotal} + \text{miscBuffer}$
- $\text{perPerson} = \text{round}(\text{total} / \text{travelerCount})$

### 8.3 Minimum Budget Feasibility Analysis (`analyzeBudgetFeasibility`)
```text
FUNCTION analyzeBudgetFeasibility(preferredTier, maxBudget, travelerCount, duration, currency):
  floor = MIN_FLOOR_RATES[currency]
  minStay = round(floor.stayPerRoomNight * ceil(travelerCount / 2) * max(duration - 1, 1))
  minFood = round(floor.foodPerPersonDay * travelerCount * duration)
  minTransport = round(floor.transportPerGroupDay * duration)
  minSubtotal = minStay + minFood + minTransport
  minimumFeasibleCost = minSubtotal + round(minSubtotal * floor.miscBufferRatio)
  IF maxBudget == null: RETURN { feasible: true, minimumFeasibleCost }
  IF round(maxBudget) < minimumFeasibleCost:
    RETURN { feasible: false, minimumFeasibleCost, shortfall: minimumFeasibleCost - round(maxBudget) }
  RETURN { feasible: true, minimumFeasibleCost, shortfall: 0 }
```

### 8.4 Multi-Criteria Adaptive Expense Allocation (`allocateAdaptiveBudget`)
Enumerates `(sIdx, fIdx, tIdx)` in `['luxury', 'moderate', 'budget', 'floor']` from `startIdx = indexOf(preferredTier)` to `3` (8 combinations for `budget`, 27 for `moderate`, 64 for `luxury`; `O(1)` fixed-tier, `O(K³)` generalized).
```text
FUNCTION allocateAdaptiveBudget(preferredTier, maxBudget, travelerCount, duration, currency):
  feasibility = analyzeBudgetFeasibility(...)
  IF NOT feasibility.feasible: RETURN { feasible: false, allocation: null }
  best = null
  FOR s FROM startIdx TO 3:
    FOR f FROM startIdx TO 3:
      FOR t FROM startIdx TO 3:
        stay, food, transport, miscRatio = computeRates(s, f, t)
        subtotal = stay + food + transport
        baseTotal = subtotal + round(subtotal * miscRatio)
        IF baseTotal > maxBudget: CONTINUE
        actAllow = max(0, floor(maxBudget / (1 + miscRatio) - subtotal))
        WHILE subtotal + actAllow + round((subtotal + actAllow) * miscRatio) > maxBudget:
          actAllow = actAllow - 1
        minMeaningfulAct = (currency == 'USD') ? min(40 * duration, maxBudget * 0.1) : min(1000 * duration, maxBudget * 0.1)
        stepPenalty = (s - startIdx)*18 + (f - startIdx)*16 + (t - startIdx)*14
        transportImbalance = max(0, t - min(s, f) - 1) * 12
        activityBonus = (actAllow >= minMeaningfulAct) ? 25 : (actAllow > 0 ? 5 : -20)
        score = 100 - stepPenalty - transportImbalance + activityBonus
        IF best == null OR score > best.score OR (score == best.score AND actAllow > best.actAllow) OR (score == best.score AND actAllow == best.actAllow AND s < best.s):
          best = candidate
  RETURN best
```
**Worked Example (Manali, 4 days, 4 travelers, Moderate, INR, Max ₹50,000):**
- `stay=moderate` (`₹21,000`), `food=budget` (`₹9,600`), `transport=moderate` (`₹6,400`), `miscRatio=0.05`, `remainingActivityAllowance=₹10,619`.
- Live Groq primary total: `₹44,415` (`89%` utilization, `₹5,585` remaining).

### 8.5 Selective Enhanced Allocation (`allocateSelectiveEnhancedBudget`)
```text
FUNCTION allocateSelectiveEnhancedBudget(primaryAllocation, primaryTotal, travelerCount, duration, currency):
  idealTarget = primaryTotal * 1.375
  FOR s FROM sStart TO 3:
    FOR f FROM fStart TO 3:
      FOR t FROM tStart TO 3:
        IF (s, f, t) == (sStart, fStart, tStart) AND NOT allLuxury: CONTINUE
        estimatedBaseTotal = stay + food + transport + round((stay + food + transport) * miscRatio)
        score = 100 - (abs(estimatedBaseTotal - idealTarget) / idealTarget) * 100
        IF estimatedBaseTotal >= primaryTotal * 1.25 AND estimatedBaseTotal <= primaryTotal * 1.50:
          score = score + 30
  enhancedActivityAllowance = max(currency == 'USD' ? 25 * duration : 500 * duration, idealTarget > baseEst ? idealTarget - baseEst : round(baseEst * 0.12))
  RETURN bestUpgrade
```
**Worked Example (Manali):** Primary `₹44,415` -> `idealTarget = ₹61,071` -> Enhanced selects `food=moderate` (`Regional Cafes & Bistros`), `enhAct=₹5,050`, Final Enhanced Total = `₹60,966` (`+37%`).


---

## Chapter 9: Complete Backend Implementation

The backend (`backend/`) is an Express.js REST API (`server.js`) connected to MongoDB Atlas (`travelai` database) via Mongoose.
- `server.js`: Loads `dotenv`, configures `cors` (`CORS_ORIGIN`), mounts `/api/auth` and `/api/trips`, and connects to `MONGODB_URI`.
- `middleware/authMiddleware.js`: `protect` verifies `Bearer <token>` using `JWT_SECRET` and attaches `req.user` (excluding password).
- `controllers/authController.js`: `registerUser`, `loginUser`, `getMe`.
- `controllers/tripController.js`: `generateTrip`, `refineTrip`, `recalculateBudget`, `saveTrip`, `getUserTrips`, `getTripById`, `updateTrip`, `deleteTrip`.

---

## Chapter 10: Complete API Documentation

### 10.1 `POST /api/auth/register` (Public)
- **Body:** `{ "name": "string", "email": "string", "password": "string" }`
- **Response (`201`):** `{ "token": "<jwt>", "user": { "_id": "...", "name": "...", "email": "..." } }`
- **Errors:** `400` (missing fields / duplicate email).

### 10.2 `POST /api/auth/login` (Public)
- **Body:** `{ "email": "string", "password": "string" }`
- **Response (`200`):** `{ "token": "<jwt>", "user": { "_id": "...", "name": "...", "email": "..." } }`
- **Errors:** `401` (invalid credentials).

### 10.3 `GET /api/auth/me` (Protected)
- **Headers:** `Authorization: Bearer <token>`
- **Response (`200`):** `{ "_id": "...", "name": "...", "email": "..." }`

### 10.4 `POST /api/trips/generate` (Protected)
- **Body:** `{ destination, duration, budget, travelers, travelerCount, interests, currency, maxBudget, startDate, endDate }`
- **Success (`200`):** `{ strictPlan, enhancedPlan, upgradeDetails, weatherSnapshot, packingChecklist, generationSource }`
- **Infeasible (`200`):** `{ infeasible: true, reason, minimumFeasibleCost, shortfall, adjustmentSuggestions, strictPlan: null, enhancedPlan: null }`
- **Construction Failed (`200`):** `{ constructionFailed: true, infeasible: false, reason, strictPlan: null, enhancedPlan: null }`

### 10.5 `POST /api/trips/refine` (Protected)
- **Body:** `{ existingItinerary, instruction, destination, currency, maxBudget, existingChecklist, weatherSnapshot }`
- **Response (`200`):** Updated itinerary, `estimatedCost`, `packingChecklist`.

### 10.6 `POST /api/trips/recalculate-budget` (Protected)
- **Body:** `{ itinerary, budget, currency, maxBudget, travelerCount, duration, planType }`
- **Response (`200`):** `{ success: true, data: { estimatedCost, planType, budget, currency, maxBudget } }`

### 10.7 `POST /api/trips` (Protected)
- **Controller:** `saveTrip` — runs server-side `calculateBudgetOnly()` before `Trip.create()`. Returns `201`.

### 10.8 `GET /api/trips` (Protected)
- **Controller:** `getUserTrips` — returns all trips where `user === req.user._id`, sorted by `createdAt: -1`.

### 10.9 `GET /api/trips/:id` (Protected)
- **Controller:** `getTripById` — validates ObjectId and ownership (`403` / `404` on mismatch).

### 10.10 `PUT /api/trips/:id` (Protected)
- **Controller:** `updateTrip` — validates ownership and runs server-side `calculateBudgetOnly()` on budget-affecting changes.

### 10.11 `DELETE /api/trips/:id` (Protected)
- **Controller:** `deleteTrip` — validates ownership and deletes trip by `_id`.

---

## Chapter 11: Database Design

### 11.1 `User` Schema (`backend/models/User.js`)
| Field | Type | Required | Unique | Notes |
|---|---|---|---|---|
| `name` | String | Yes | No | Trimmed |
| `email` | String | Yes | Yes | Lowercased, trimmed |
| `password` | String | Yes | No | Hashed with `bcryptjs` |
| `createdAt` / `updatedAt` | Date | Auto | No | Mongoose `timestamps: true` |

### 11.2 `Trip` Schema (`backend/models/Trip.js`)
| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `user` | ObjectId (`User`) | Yes | — | Ownership reference |
| `destination` | String | Yes | — | Trimmed |
| `country` | String | No | `'India'` | Normalized country |
| `duration` | Number | Yes | — | `min: 1, max: 14` |
| `budget` | String | No | `'moderate'` | Preferred tier |
| `planType` | String | No | `null` | `'strict' \| 'enhanced' \| null` |
| `maxBudget` | Number | No | `null` | Optional ceiling |
| `travelerCount` | Number | No | `1` | Group size |
| `itinerary` | `[DaySchema]` | No | `[]` | Nested days & activities |
| `estimatedCost` | Subdocument | No | `{}` | `min`, `max`, `perPerson`, `isBudgetValidated`, `isBudgetFeasible`, `validationStatus`, `budgetShortfall`, `preferredTier`, `effectiveChoices`, `compromises`, `minimumFeasibleCost`, `components`, `breakdown` |
| `upgradeDetails` | Subdocument | No | `{}` | `totalExtra`, `extraPerPerson`, `percentageIncrease`, `serviceImprovements`, `perks` |
| `weatherSnapshot` | Mixed | No | `null` | Live/forecast/seasonal snapshot |
| `packingChecklist` | Mixed | No | `null` | Categorized packing items |

---

## Chapter 12: Complete Frontend Implementation

- `TripPlanner.jsx`: Manages `dualPlanData`, `activePlanType` (`'strict'` vs `'enhanced'`), `infeasible` panel (`#infeasible-budget-panel`), `constructionFailed` panel (`#construction-failed-panel`), automatic recalculation, and `PrintableItinerary.jsx`.
- `BudgetSummaryPanel.jsx`: Displays `BudgetStatus` banner, utilization %, remaining budget, `preferredTier`, `effectiveChoices`, `compromises`, and 5 component cards.
- `MyTrips.jsx`: Lists saved trips, displays details, supports editing/deleting/printing/sharing.
- `budgetFormatters.js`: Provides `formatCurrency()`, `formatCostRange()`, `getBudgetStatusInfo()`, and `formatActivityCostLabel()` (`Free`, `Included in food budget`, `Included in transport budget`, `<cost> estimated activity cost`).

---

## Chapter 13: Weather, Packing and Geographic Integration

- **Weather (`weatherService.js`):** Queries OpenWeatherMap `/weather` and `/forecast` (5-day coverage), falling back to seasonal estimates when `WEATHER_API_KEY` is absent or trip dates exceed 5 days.
- **Packing (`packingService.js`):** Applies deterministic rules based on weather temperature/condition, duration, traveler count, and itinerary activities; preserves checked and custom items.
- **Maps (`ItineraryMap.jsx`, `geoUtils.js`):** Renders Leaflet markers on keyless OpenStreetMap standard tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) using static city centers and synthetic offsets (approximate, not verified attraction geocoding).

---

## Chapter 14: Security and Data Integrity

- Password hashing with `bcryptjs`.
- Stateless JWT authentication (`jsonwebtoken`) with `protect` middleware.
- Ownership enforcement on `GET/PUT/DELETE /api/trips/:id`.
- Server-side `calculateBudgetOnly()` recalculation on `saveTrip`, `updateTrip`, and `recalculateBudget` so client-manipulated totals are ignored.
- `.env` files excluded via `.gitignore` and never committed to Git.

---

## Chapter 15: Complete Testing and Validation Records

| Test ID | Scenario | Input | Observed Result | Status |
|---|---|---|---|---|
| `R1` | Manali Live Regression | 4d, 4p, Moderate, INR, ₹50,000 | Primary `₹44,415`, Enhanced `₹60,966` (`+37%`) | PASS |
| `R2` | Tirupati Live Regression | 3d, 2p, Moderate, INR, ₹15,000 | Primary `₹12,936`, Enhanced `₹20,983` (`+62%`) | PASS |
| `R3` | Varanasi Live Regression | 3d, 1p, Moderate, INR, ₹15,000 | Primary `₹14,385`, Enhanced `₹19,656` (`+37%`) | PASS |
| `B1` | Infeasible Pre-Check | Manali, 4d, 4p, ₹500 | `infeasible=true`, `minFeasible=₹10,710` (no Groq call) | PASS |
| `B2` | Procedural Fallback | Jaipur, 3d, 2p, ₹20,000 | `₹19,163 <= ₹20,000` | PASS |
| `B3` | Manual Edit Exceeding Budget | Activity `₹30,000`, Max `₹15,000` | `total=₹43,890`, `isBudgetFeasible=false` | PASS |
| `B4` | Atlas Save/Retrieve Consistency | Manali Primary & Enhanced | Saved & retrieved totals identical; cleaned up by `_id` | PASS |
| `B5` | Frontend Production Build | `npm run build` | `vite build` succeeded (`1.99s`) | PASS |

*Note:* Forced `constructionFailed=true`, conflicting expensive refinement rejection, and enhanced refinement consistency were verified by code inspection rather than isolated automated test runs.

---

## Chapter 16: Application Screenshots and Output Documentation

No screenshot image files are currently stored in the repository. Recommended captures for future inclusion: Login, Register, Dashboard, Trip Planner, Primary/Enhanced Tabs, Budget Breakdown, Infeasible Panel, Weather Widget, Interactive Map, Packing Checklist, Refinement Chat, My Trips, and Printable PDF.

---

## Chapter 17: Development Evolution

1. Initial LLM itinerary generation -> 2. Deterministic budget validation -> 3. Currency validation -> 4. MongoDB Atlas persistence -> 5. Automatic recalculation -> 6. Module coordination -> 7. Live weather integration -> 8. Minimum budget feasibility -> 9. Balanced candidate-combination allocation -> 10. Strict post-generation enforcement -> 11. Selective enhanced generation -> 12. Final documentation & acceptance freeze.

---

## Chapter 18: Research Contribution and Experimental Evaluation Reference

- **Baseline:** Unconstrained LLM-only generation.
- **Proposed:** TravelAI hybrid deterministic-generative pipeline (`analyzeBudgetFeasibility` + `allocateAdaptiveBudget` + `validateAndOptimizeBudget` + `allocateSelectiveEnhancedBudget`).
- **Evaluation Metrics:**
  - $\text{Budget Compliance Rate} = \frac{\text{Compliant Plans}}{\text{Feasible Requests}} \times 100\%$
  - $\text{Budget Utilization} = \frac{\text{Total Estimated Cost}}{\text{Max Budget}} \times 100\%$
  - $\text{Enhanced Percentage Increase} = \frac{\text{Enhanced Total} - \text{Primary Total}}{\text{Primary Total}} \times 100\%$

---

## Chapter 19: Known Limitations and Future Scope

- Predefined tier rates rather than live hotel/flight booking prices.
- Approximate map coordinates rather than verified attraction geocoding.
- 5-day OpenWeatherMap free-tier forecast limit.
- Indicative (non-hard-capped) enhanced expenditure target.
- Future scope: destination-specific price datasets, live booking APIs, route optimization, and formal benchmark evaluation.

---

## Chapter 20: Installation, Configuration and Execution

- **Prerequisites:** Node.js `v20.19+` or `v22.12+`, MongoDB Atlas, Groq API key, optional OpenWeatherMap API key.
- **Backend:** `cd backend && npm install && npm run dev` (requires `MONGODB_URI`, `JWT_SECRET`, `GROQ_API_KEY`; optional `PORT`, `AI_MODEL`, `WEATHER_API_KEY`, `CORS_ORIGIN`).
- **Frontend:** `cd frontend && npm install && npm run dev` (`VITE_API_BASE_URL=http://localhost:5000/api`), production build via `npm run build`.

---

## Chapter 21: Final Project Status and Conclusion

Functional development of TravelAI is **complete**, backend/integration tests and the frontend production build **passed**, and the repository is **ready for acceptance freeze and GitHub push**.

---

## Appendices

- **Appendix A (Directory Structure):** `backend/` (`controllers/`, `middleware/`, `models/`, `routes/`, `services/`, `utils/`) and `frontend/src/` (`components/`, `context/`, `pages/`, `services/`, `utils/`).
- **Appendix B (File Responsibilities):** `budgetService.js` (financial authority), `aiService.js` (LLM & fallback), `tripController.js` (API orchestration), `Trip.js` (schema), `TripPlanner.jsx` (main UI), `PrintableItinerary.jsx` (PDF export).
- **Appendix C (Important Functions):** `analyzeBudgetFeasibility`, `allocateAdaptiveBudget`, `allocateSelectiveEnhancedBudget`, `validateAndOptimizeBudget`, `calculateBudgetOnly`, `generateTripPlan`, `synthesizeItinerary`, `refineTripPlan`, `formatActivityCostLabel`.
- **Appendix D (API Summary):** 3 Auth endpoints (`/api/auth/*`) + 8 Trip endpoints (`/api/trips/*`).
- **Appendix E (Environment Variables):** Backend (`PORT`, `MONGODB_URI`, `JWT_SECRET`, `GROQ_API_KEY`, `AI_MODEL`, `WEATHER_API_KEY`, `CORS_ORIGIN`), Frontend (`VITE_API_BASE_URL`).
- **Appendix F (Dependencies):** React `^19.2.8`, Vite `^8.2.0`, Express `^4.21.0`, Mongoose `^8.6.0`, Groq SDK `^1.6.0`, Leaflet `^1.9.4`.
- **Appendix G (Expense Rate Tables):** Full INR & USD `TIER_RATES` and `MIN_FLOOR_RATES` in Chapter 8.1.
- **Appendix H (Pseudocode Collection):** Feasibility, Adaptive Allocation, and Selective Enhanced Allocation in Chapter 8.
- **Appendix I (Test Evidence Summary):** Full regression & branch table in Chapter 15.
- **Appendix J (Glossary):** `strictPlan`, `enhancedPlan`, `maxBudget`, `minimumFeasibleCost`, `remainingActivityAllowance`, `constructionFailed`.
- **Appendix K (References):** Official documentation for React, Vite, Express.js, Mongoose, Groq SDK, OpenWeatherMap, and Leaflet.
