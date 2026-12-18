# TravelAI — AI-Powered Smart Travel Planner (v2.1)

TravelAI is a full-stack, budget-constrained AI travel planning and collaborative group coordination platform built with **React 19 + Vite 8**, **Node.js + Express 4**, **MongoDB Atlas + Mongoose**, **Groq LLM (`openai/gpt-oss-120b` / `openai/gpt-oss-20b`)**, **Socket.IO**, **OpenWeatherMap**, and **Leaflet + OpenStreetMap**.

> **Frozen Release Baseline:** Branch `feature/integrated-travel-planning` · Commit `2f791209f0381b39a6c62f8045146bcea6f5aafa` · Tag `v2.1-stage8.12-freeze`

---

## Master Technical Documentation

Comprehensive, institution-neutral technical documentation covering the frozen v2.1 codebase is available in `docs/`:

- **Master Technical Handbook (Markdown):** [docs/TravelAI_Complete_Knowledge_Base.md](docs/TravelAI_Complete_Knowledge_Base.md)
- **Master Technical Handbook (PDF):** [docs/TravelAI_Complete_Knowledge_Base.pdf](docs/TravelAI_Complete_Knowledge_Base.pdf)
- **Plain-Text Reference:** [docs/TravelAI_Complete_Knowledge_Base.txt](docs/TravelAI_Complete_Knowledge_Base.txt)
- **Frozen Codebase Audit & Inventories:** [TravelAI_Frozen_Codebase_Audit.md](docs/TravelAI_Frozen_Codebase_Audit.md) · [Source_File_Coverage_Matrix.json](docs/Source_File_Coverage_Matrix.json) · [Module_Inventory.json](docs/architecture/Module_Inventory.json) · [API_Inventory.json](docs/api/API_Inventory.json) · [Database_Schema_Inventory.json](docs/api/Database_Schema_Inventory.json)
- **Algorithms, Testing & Security:** [Algorithm_Formula_Verification.md](docs/Algorithm_Formula_Verification.md) · [Test_Evidence_Inventory.md](docs/testing/Test_Evidence_Inventory.md) · [Security_and_Limitations_Audit.md](docs/security/Security_and_Limitations_Audit.md)
- **Reproducible Doc & Math Scripts:** `node docs/scripts/build_pdf.mjs` (PDF/TXT via external `marked`/`katex`/`playwright-core`), `python docs/scripts/add_pdf_bookmarks_and_qa.py` (PyMuPDF bookmarks & QA), `node docs/scripts/verify_math_examples.mjs` (verifies worked examples against frozen services).

---

## Core Capabilities (v2.1)

1. **Natural Language Trip Configuration:** Deterministic extraction of origin, destination, duration, headcount, traveler relationship (`solo`, `couple`, `friends`, `family`, `group`), budget (`INR`/`USD`), exact dates, and travel months with conflict warnings.
2. **Source-to-Destination Intercity Transport:** Dynamic coordinate resolution, route eligibility, deterministic `[min, max]` cost estimation across Flight/Train/Bus/Car, interactive post-generation mode switching, and optional SerpApi flight/hotel lookup.
3. **Dual-Plan AI Itinerary & Deterministic Budget Engine:** Pre-generation feasibility analysis, balanced 4-tier adaptive expense allocation, selective `+25%–50%` soft-target enhanced alternatives, currency-mismatch protection, server-side tamper resistance, and procedural fallback.
4. **Budget-Aware Accommodation & Day-Wise Weather:** Tier-aligned neighborhood strategies, 3-mode weather (`exact`, `month`, `undecided`), and multi-day weather/activity-aware packing checklists.
5. **Destination Explorer & Conversational Refinement:** Scored destination discovery (`11` curated hubs) with past-month guards, inline activity editing with automatic recalculation, and natural-language itinerary refinement.
6. **Collaborative Group Trips, Proactive Monitoring & Real-Time SOS:** Invite-based groups (`2..12` members), deterministic greedy subgroup partitioning with complete-linkage compatibility constraints and minor-unit reconciliation, group voting/mediation, proactive severe-weather replan proposals, offline emergency contact directories, and consent-bounded live SOS location sharing.
7. **Interactive Maps & Printable PDF Export:** Keyless OpenStreetMap + Leaflet markers and dedicated print-friendly PDF layout (`PrintableItinerary.jsx`).

---

## Quick Start

### Prerequisites
- **Node.js:** `^20.19.0 || >=22.12.0` (required by installed Vite `8.4.4`)
- **MongoDB Atlas** cluster URI (`MONGODB_URI`) and **Groq API key** (`GROQ_API_KEY`)

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env   # Configure MONGODB_URI, JWT_SECRET, GROQ_API_KEY, etc.
npm start
```
Verification:
```bash
npm test               # 33/33 automated unit & regression tests
npm run test:live      # 4/4 live MongoDB Atlas integration tests
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env   # Configure VITE_API_URL
npm run dev
```
Production build:
```bash
npm run build          # Verified 1,864 Vite modules
```
