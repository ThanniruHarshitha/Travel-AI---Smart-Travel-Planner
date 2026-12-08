# TravelAI – AI-Powered Smart Travel Planner

TravelAI is a full-stack, budget-constrained smart travel planning web application built with React, Vite, Node.js, Express.js, MongoDB Atlas, and the Groq API. It combines LLM-based itinerary synthesis with deterministic expense allocation, minimum budget feasibility analysis, and independent post-generation budget validation so users receive practical, day-wise travel plans tailored to their destination, duration, traveler count, interests, and maximum budget ceiling.

---

## Problem Statement

Conventional travel planning suffers from several practical limitations:
- **Time-consuming manual research** across fragmented blogs, maps, weather forecasts, and booking sites.
- **Difficulty maintaining a maximum travel budget** when accommodation, food, local transport, and sightseeing are planned separately.
- **Generic itinerary recommendations** that ignore traveler group size, weather conditions, or budget constraints.
- **Lack of coordination** between day-wise itineraries, weather advisories, expense breakdowns, and packing checklists.
- **Unreliable cost estimates** from unconstrained LLM-generated itineraries that frequently hallucinate prices or exceed user budgets.

TravelAI addresses these gaps by separating creative itinerary generation (LLM) from authoritative financial calculation (deterministic backend service).

---

## Key Features

- **User Registration & Authentication**: JWT-based signup, login, and protected user profile routes (`bcryptjs` password hashing).
- **Personalized Dashboard**: Quick access to trip planning, saved trips, and account overview.
- **AI-Powered Itinerary Generation**: Generates day-wise Morning/Afternoon/Evening schedules tailored to destination, duration (1–14 days), traveler count, interests, and budget tier (`budget`, `moderate`, `luxury`).
- **INR & USD Currency Support**: Explicit currency validation (`₹`/`INR`/`Rs` and `$`/`USD`/`US$`) preventing silent currency mismatches.
- **Minimum Budget Feasibility Analysis**: Pre-generation floor-cost check (`analyzeBudgetFeasibility`) that rejects infeasible budgets before calling the LLM and provides minimum supported cost and parameter adjustment suggestions.
- **Balanced Adaptive Expense Allocation**: Multi-criteria candidate-combination scoring (`allocateAdaptiveBudget`) across accommodation, food, and transport tiers to preserve comfort and sightseeing allowance within `maxBudget`.
- **Budget-Constrained Primary Plan & Selective Enhanced Plan**: Primary plan enforces `total <= maxBudget`; enhanced plan targets selective ~25–50% service improvements (`allocateSelectiveEnhancedBudget`) without being artificially capped by the primary ceiling.
- **Independent Deterministic Budget Validation**: Server-side calculation (`validateAndOptimizeBudget`, `calculateBudgetOnly`) prevents client-side total tampering and avoids double-counting ordinary meals/transit.
- **Budget Utilization, Compromises & Failure Handling**: Displays utilization percentage, remaining budget, effective service choices, budget-driven compromises, infeasible-budget panels, and construction-failure panels.
- **Procedural Itinerary Fallback**: Deterministic fallback (`synthesizeItinerary`) when Groq is unavailable or when an AI-generated primary plan exceeds `maxBudget`.
- **Manual Activity Editing & Automatic Recalculation**: Add, edit, or delete activities while preserving user-entered prices and triggering `/api/trips/recalculate-budget`.
- **Natural-Language Itinerary Refinement**: Conversational refinement (`refineTripPlan`) that respects `maxBudget` on primary plans and preserves independent assumptions on enhanced plans.
- **Live Weather & Packing Checklist**: OpenWeatherMap current/forecast integration with seasonal fallback (`weatherService.js`) and weather/activity-aware packing checklist (`packingService.js`).
- **Interactive Map**: Leaflet + OpenStreetMap standard tiles (`ItineraryMap.jsx`) with approximate coordinate markers and no external map API key required.
- **Saved Trip Management, Sharing & PDF Export**: MongoDB Atlas persistence (`MyTrips.jsx`), WhatsApp sharing, and dedicated print-friendly PDF export (`PrintableItinerary.jsx`).

---

## Technology Stack

| Layer | Technology | Version / Details |
|---|---|---|
| Frontend | React, Vite, CSS | `react@^19.2.8`, `vite@^8.2.0`, `react-router-dom@^7.18.2`, `lucide-react@^1.31.0` |
| Backend | Node.js, Express.js | `express@^4.21.0`, `cors@^2.8.5`, `dotenv@^16.4.5` |
| Database | MongoDB Atlas, Mongoose | `mongoose@^8.6.0` |
| Authentication | JWT, bcryptjs | `jsonwebtoken@^9.0.2`, `bcryptjs@^2.4.3` |
| AI Inference | Groq SDK | `groq-sdk@^1.6.0` (Primary: `openai/gpt-oss-120b`, Retry: `openai/gpt-oss-20b`) |
| Weather | OpenWeatherMap API | Current weather & 5-day forecast with seasonal fallback |
| Maps | Leaflet, OpenStreetMap | `leaflet@^1.9.4` (keyless OpenStreetMap standard tiles) |
| Budget Optimization | Deterministic Backend Service | Candidate-combination enumeration & multi-criteria scoring (`budgetService.js`) |
| Fallback | Procedural Synthesis | Deterministic itinerary generator (`synthesizeItinerary`) |
| Document Export | Printable React Component | `PrintableItinerary.jsx` + browser print-to-PDF |

---

## System Architecture

```mermaid
flowchart LR
  UI[React Frontend\nTripPlanner / MyTrips / PrintableItinerary] -->|REST + JWT| API[Express REST API\nserver.js]
  API --> AUTH[Auth Middleware\nauthMiddleware.js]
  API --> TC[Trip Controller\ntripController.js]
  TC --> BS[Budget Service\nbudgetService.js]
  TC --> AIS[AI Service\naiService.js]
  AIS --> BS
  AIS --> WS[Weather Service\nweatherService.js]
  AIS --> PS[Packing Service\npackingService.js]
  AIS --> GEO[Geo Utils\ngeoUtils.js]
  AIS -->|SDK| GROQ[Groq API\nopenai/gpt-oss-120b]
  WS -->|HTTPS| OWM[OpenWeatherMap API]
  TC -->|Mongoose| DB[(MongoDB Atlas)]
  UI -->|Tiles| OSM[Leaflet + OpenStreetMap]
```

---

## How TravelAI Works

1. User enters destination, duration, traveler count, interests, currency (`INR`/`USD`), preferred tier (`budget`/`moderate`/`luxury`), and optional `maxBudget`.
2. Backend validates input and runs `analyzeBudgetFeasibility()` against `MIN_FLOOR_RATES`.
3. Infeasible requests (`maxBudget < minimumFeasibleCost`) are rejected before calling Groq, returning `infeasible: true` with `minimumFeasibleCost`, `shortfall`, and `adjustmentSuggestions`.
4. For feasible requests, `allocateAdaptiveBudget()` evaluates all `(stay, food, transport)` tier combinations at or below `preferredTier`, selects the highest-scoring balanced allocation, and computes `remainingActivityAllowance`.
5. `getDestinationWeather()` fetches live/forecast weather (or seasonal fallback), and `generatePackingChecklist()` builds a weather- and activity-aware packing list.
6. Groq (`openai/gpt-oss-120b`, with `openai/gpt-oss-20b` retry) generates the primary itinerary using the authoritative expense allocation.
7. Backend independently validates the primary itinerary via `validateAndOptimizeBudget()`. If it exceeds `maxBudget`, TravelAI engages `synthesizeItinerary()` (procedural fallback); if no compliant plan can be constructed, it returns `constructionFailed: true`.
8. `allocateSelectiveEnhancedBudget()` computes a selective upgrade (~25–50% soft target above the validated primary total) and passes those service choices and `enhancedActivityAllowance` into Stage 2 before Groq generates the enhanced itinerary.
9. The user can refine via chat, manually edit activities (triggering automatic recalculation), save to MongoDB Atlas, share via WhatsApp, or export a print-friendly PDF.

---

## Budget Optimization Approach

- **Minimum Supported Expenses (`MIN_FLOOR_RATES`)**: INR (`₹600`/room/night stay, `₹350`/person/day food, `₹250`/group/day transport, `5%` misc); USD (`$20`, `$12`, `$8`, `5%`).
- **Candidate Combination Scoring**: Enumerates all `(stay, food, transport)` combinations in `['luxury', 'moderate', 'budget', 'floor']` at or below `preferredTier`, rejects any exceeding `maxBudget`, and scores by preferred-tier proximity, transport balance, and meaningful `remainingActivityAllowance`.
- **Independent Validation & No Double-Counting**: `calculateActivitiesTotal()` parses activity costs, flags currency mismatches, and excludes ordinary daily meals/local transit already covered by food/transport allowances.
- **Selective Enhanced Allocation**: Enumerates upgrade combinations starting from the primary plan's effective tiers, targeting ~25–50% above `primaryTotal` as a soft planning target.
- **Manual Edit Preservation**: `calculateBudgetOnly()` preserves user-entered activity prices and reports `exceeds_budget_ceiling` if `maxBudget` is exceeded.

---

## Project Directory Structure

```text
TravelAI/
├── .gitignore
├── README.md
- `TravelAI_Complete_Project_Audit.txt` (authoritative technical audit; `TravelAI_Complete_Project_Audit.pdf` is from an earlier stage unless regenerated)
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── server.js
│   ├── config/
│   ├── controllers/
│   │   ├── authController.js
│   │   └── tripController.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   ├── models/
│   │   ├── Trip.js
│   │   └── User.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   └── tripRoutes.js
│   ├── services/
│   │   ├── aiService.js
│   │   ├── budgetService.js
│   │   ├── packingService.js
│   │   └── weatherService.js
│   └── utils/
│       └── geoUtils.js
└── frontend/
    ├── .env.example
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── components/
        │   ├── BudgetSummaryPanel.jsx
        │   ├── EditActivityModal.jsx
        │   ├── ItineraryMap.jsx
        │   ├── PackingChecklist.jsx
        │   ├── PrintableItinerary.jsx
        │   ├── RefinementChat.jsx
        │   └── WeatherWidget.jsx
        ├── context/
        ├── pages/
        │   ├── Dashboard.jsx
        │   ├── Login.jsx
        │   ├── MyTrips.jsx
        │   ├── Register.jsx
        │   └── TripPlanner.jsx
        ├── services/
        │   └── api.js
        └── utils/
            └── budgetFormatters.js
```

---

## Installation and Setup

### Prerequisites
- Node.js (v20.19+ or v22.12+ recommended for Vite 8)
- MongoDB Atlas cluster
- Groq API key
- OpenWeatherMap API key (optional; falls back to seasonal estimates if omitted)

### 1. Clone and Install Dependencies
```bash
git clone <your-repository-url>
cd TravelAI

cd backend
npm install

cd ../frontend
npm install
```

### 2. Configure Environment Variables
Create `backend/.env` from `backend/.env.example`:
```env
PORT=5000
MONGODB_URI=your_mongodb_atlas_connection_string
JWT_SECRET=your_jwt_secret
GROQ_API_KEY=your_groq_api_key
AI_MODEL=openai/gpt-oss-120b
WEATHER_API_KEY=your_openweathermap_api_key
CORS_ORIGIN=http://localhost:5173
```
- **Required**: `MONGODB_URI`, `JWT_SECRET`, `GROQ_API_KEY`
- **Optional**: `PORT` (default `5000`), `AI_MODEL` (default `openai/gpt-oss-120b`), `WEATHER_API_KEY`, `CORS_ORIGIN`

Create `frontend/.env` from `frontend/.env.example`:
```env
VITE_API_BASE_URL=http://localhost:5000/api
```
> Note: Leaflet uses keyless OpenStreetMap standard tiles, so no map API key is required.

### 3. Run Locally & Build
```bash
# Terminal 1 (Backend - http://localhost:5000)
cd backend
npm run dev

# Terminal 2 (Frontend - http://localhost:5173)
cd frontend
npm run dev

# Production Frontend Build
cd frontend
npm run build
```

---

## API Endpoints

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register a new user | No |
| `POST` | `/api/auth/login` | Authenticate user and issue JWT | No |
| `GET` | `/api/auth/me` | Get authenticated user profile | Yes (JWT) |
| `POST` | `/api/trips/generate` | Generate primary & selective enhanced plans | Yes (JWT) |
| `POST` | `/api/trips/refine` | Natural-language itinerary refinement | Yes (JWT) |
| `POST` | `/api/trips/recalculate-budget` | Deterministic budget recalculation | Yes (JWT) |
| `POST` | `/api/trips` | Save itinerary to MongoDB Atlas | Yes (JWT) |
| `GET` | `/api/trips` | List user's saved trips | Yes (JWT) |
| `GET` | `/api/trips/:id` | Get a saved trip by ID | Yes (JWT) |
| `PUT` | `/api/trips/:id` | Update a saved trip | Yes (JWT) |
| `DELETE` | `/api/trips/:id` | Delete a saved trip | Yes (JWT) |

---

## Application Screenshots

> *Note: No screenshot image files are currently stored in the repository. Screenshots for Login/Register, Dashboard, Trip Planner, Primary/Enhanced Comparison, Budget Breakdown, Infeasible-Budget Panel, Weather Widget, Interactive Map, Packing Checklist, Refinement Chat, My Trips, and Printable Itinerary can be added under `docs/screenshots/`.*

---

## Testing and Validation

Observed results from the final acceptance regression suite (live Groq `openai/gpt-oss-120b`, OpenWeatherMap, and MongoDB Atlas):

| Destination | Duration | Travelers | Maximum Budget | Primary Total | Enhanced Total |
|---|---|---|---:|---:|---:|
| Manali | 4 days | 4 | ₹50,000 | ₹44,415 | ₹60,966 |
| Tirupati | 3 days | 2 | ₹15,000 | ₹12,936 | ₹20,983 |
| Varanasi | 3 days | 1 | ₹15,000 | ₹14,385 | ₹19,656 |

Additional verified checks:
- **Infeasible-budget rejection**: Manali 4d, 4p, `₹500` rejected pre-generation (`infeasible: true`, `minFeasible: ₹10,710`).
- **Procedural fallback**: Jaipur 3d, 2p, `₹20,000` generated at `₹19,163 <= ₹20,000`.
- **Manual activity preservation**: Adding a `₹30,000` activity preserves the user price and flags `isBudgetFeasible: false`.
- **MongoDB Atlas persistence**: Primary and enhanced Manali plans saved and retrieved with identical totals and components.
- **Frontend production build**: `npm run build` succeeded (`vite build`).

*Note: These are observed test runs, not guaranteed outputs for every future LLM generation.*

---

## Known Limitations

- Expense figures are planning estimates based on predefined tier rates, not live booking or admission prices.
- Map coordinates use static city centers with synthetic offsets rather than verified attraction geocoding, and no route optimization is performed.
- OpenWeatherMap free-tier forecasts cover up to 5 days; longer or far-future trips use seasonal estimates.
- AI-generated recommendations require independent verification.
- The enhanced plan's 25–50% target is indicative rather than a hard cap.
- No flight/hotel booking or payment integration is included.

---

## Future Scope

- Destination-specific travel price datasets and live accommodation/transport pricing APIs.
- Real-world attraction geocoding and route optimization.
- Additional currencies and regional cost models.
- Formal large-scale experimental evaluation.

---

## Academic Project Information

TravelAI was developed as a final-year **B.Tech Computer Science and Engineering** major project.
