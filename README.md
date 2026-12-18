# TravelAI — AI-Powered Smart Travel Planner

**Intelligent itineraries. Smarter budgets. Seamless group travel.**

![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20.19%2B%20%7C%2022.12%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.22-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208.6-47A248?logo=mongodb&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socketdotio&logoColor=white)

## 1. Project Overview

TravelAI is a full-stack travel planning, deterministic budget optimization, and collaborative group coordination application. It combines natural-language trip configuration, dual-plan itinerary synthesis (a budget-constrained primary plan and a selective enhanced alternative), intercity transportation estimation, day-wise weather and packing guidance, and real-time group safety tools in a single web platform.

## 2. Problem Addressed and Proposed Solution

Planning a multi-day trip typically fragments across separate fare aggregators, hotel portals, weather sites, and cost-splitting spreadsheets. Conversely, single-prompt generative AI tools can omit baseline lodging and meal costs, mix currencies, ignore infeasible budgets, or fail to adapt when weather changes mid-trip.

TravelAI separates **semantic itinerary synthesis** (Groq `openai/gpt-oss-120b` with `openai/gpt-oss-20b` retry and deterministic procedural fallback) from **authoritative financial validation** (`backend/services/budgetService.js`). Every strict plan passes pre-generation floor feasibility, 4-tier mixed expense allocation (`floor`, `budget`, `moderate`, `luxury`), currency integrity checks (`INR`/`USD`), ordinary meal/transit double-counting prevention, and server-side recalculation resistant to client-side total manipulation.

## 3. Key Features

- **Natural-Language Trip Configuration:** Deterministic client-side parsing of origin, destination, duration, headcount, traveler relationship, currency, budget ceiling, and exact/month/undecided dates with conflict detection.
- **Dual-Plan AI & Budget Engine:** Generates a budget-compliant primary (`strict`) plan and a selective `+25%–50%` soft-target enhanced alternative, with independent failure isolation and per-plan generation provenance.
- **Complete-Journey Intercity Transport:** Estimates `Flight`, `Train`, `Bus`, `Car`, and `Self-Arranged` transit across curated and dynamically geocoded cities, with interactive post-generation mode switching.
- **Accommodation, Weather & Packing:** Stay-tier neighborhood strategies, 3-mode weather (`exact`, `month`, `undecided`) with partial 5-day forecast handling, multi-day packing checklists, and an 11-destination recommendation explorer.
- **Collaborative Group Coordination:** Invite-based groups (`2..12` members), proposal voting and organizer mediation, deterministic greedy subgroup partitioning with complete-linkage compatibility constraints, `17:30` regrouping checkpoints, and exact minor-unit (`x100`) expense reconciliation.
- **Proactive Adaptation & Safety:** Periodic severe-weather monitoring with completed-day locking, deduplicated notifications, optional Web Push (`sw.js`), regional emergency contact directories, and consent-bounded Socket.IO SOS location sharing with expiry and coordinate redaction.
- **Maps & Printable PDF Export:** Keyless Leaflet + OpenStreetMap activity maps and dedicated print-friendly PDF layout (`PrintableItinerary.jsx`).

## 4. Application Screenshots

| Dashboard Overview | AI Trip Planner & Partial Weather |
| :---: | :---: |
| ![Dashboard Overview](docs/assets/screenshots/05_dashboard_overview.png) | ![Trip Planner & Weather](docs/assets/screenshots/06_trip_planner_arunachalam.png) |

| Group Subgroups & Reconciliation | Live SOS Map & Safety Controls |
| :---: | :---: |
| ![Subgroups & Reconciliation](docs/assets/screenshots/02_member_subgroups_reconciliation.png) | ![SOS Live Map](docs/assets/screenshots/01_sos_live_map_member.png) |

## 5. High-Level System Architecture

![High-Level System Architecture](docs/diagrams/rendered/01_high_level_system_architecture.svg)

## 6. Technology Stack

- **Frontend:** React `19.2`, Vite `8.4`, React Router `7.18`, Leaflet `1.9`, Socket.IO Client `4.8`, Lucide React `1.31`
- **Backend:** Node.js (`^20.19.0 || >=22.12.0`), Express `4.22`, Mongoose `8.6`, Groq SDK `1.6`, Socket.IO `4.8`, Web Push `4.0`, JWT (`jsonwebtoken`), `bcryptjs`
- **External Providers:** MongoDB Atlas, Groq API, OpenWeatherMap API, optional SerpApi (`SERPAPI_API_KEY`)

## 7. Simplified Repository Structure

```text
TravelAI/
├── backend/              # Express API, 18 services, 5 Mongoose models, Socket.IO, automated tests
├── frontend/             # React 19 SPA, 8 pages, 15 components, 6 utilities, Web Push SW
├── docs/                 # Technical Handbook (MD/PDF), API/DB/module inventories, 35 diagrams, screenshots, scripts
├── CHANGELOG.md          # Release and corrective maintenance history
└── README.md             # Project overview and setup guide
```

## 8. Prerequisites and Installation

- **Node.js:** `^20.19.0` or `>=22.12.0`
- **MongoDB Atlas** cluster URI and **Groq API key**

```bash
git clone https://github.com/ThanniruHarshitha/Travel-AI---Smart-Travel-Planner.git
cd Travel-AI---Smart-Travel-Planner

cd backend && npm ci
cd ../frontend && npm ci
```
*(Use `npm install` if lockfiles are updated locally.)*

## 9. Environment Configuration

Copy `.env.example` to `.env` in `backend/` and `frontend/` (active `.env` files are gitignored):

- **Backend Required (`backend/.env`):** `PORT=5000`, `MONGODB_URI=<mongodb_uri>`, `JWT_SECRET=<secret>`, `GROQ_API_KEY=<groq_key>`
- **Backend Optional (`backend/.env`):** `AI_MODEL`, `WEATHER_API_KEY`, `SERPAPI_API_KEY`, `CORS_ORIGIN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- **Frontend (`frontend/.env`):** `VITE_API_BASE_URL=http://localhost:5000/api`

## 10. Running the Application

```bash
# Terminal 1 — Backend (Express + Socket.IO)
cd backend
npm start

# Terminal 2 — Frontend (Vite dev server)
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.

## 11. Testing and Validation

```bash
cd backend && npm test             # 38/38 automated unit & regression tests
cd backend && npm run test:live    # 4/4 live MongoDB integration tests (requires configured DB & API keys)
cd frontend && npm run build       # Production Vite build (1,864 modules)
```

## 12. Technical Documentation

- **Master Technical Handbook:** [docs/Technical_Handbook.md](docs/Technical_Handbook.md) · [docs/Technical_Handbook.pdf](docs/Technical_Handbook.pdf)
- **Inventories & Reference:** [API Inventory](docs/api/API_Inventory.json) · [Database Schemas](docs/api/Database_Schema_Inventory.json) · [Module Inventory](docs/architecture/Module_Inventory.json) · [Algorithms](docs/algorithms/Algorithm_Extraction.md)
- **Testing & Security:** [Test Evidence](docs/testing/Test_Evidence_Inventory.md) · [Security & Limitations](docs/security/Security_and_Limitations_Audit.md)
- **Reproducible Scripts:** `node docs/scripts/build_pdf.mjs` (PDF), `python docs/scripts/add_pdf_bookmarks_and_qa.py` (bookmarks & QA), `node docs/scripts/verify_math_examples.mjs` (worked math verification)

## 13. Known Limitations

- Planning costs and attraction coordinates are heuristic planning estimates, not guaranteed live vendor prices or verified street addresses.
- `frontend/public/sw.js` handles optional Web Push notifications only (no offline API/map tile caching).
- SOS alerts notify connected group members only and do not dispatch external emergency services.
- Automated closed-tab Web Push remains blocked in headless browser QA; `mongoose@8.6.0` carries transitive `mongodb` audit advisories.

## 14. Version History

See [CHANGELOG.md](CHANGELOG.md) for published `v2.1.0` details and pending corrective updates.
