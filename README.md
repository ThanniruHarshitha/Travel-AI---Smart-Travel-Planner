# TravelAI — Smart Travel Planner
> **4th-Year CSE Major Project (Stage-I)**  
> **Institution:** CVR College of Engineering  
> **Domain:** Artificial Intelligence, Web Systems, Intelligent Information Retrieval  

TravelAI is an AI-powered end-to-end travel itinerary planning system that pairs generative intelligence with real-time web grounding, independent mathematical budget validation, interactive maps, weather forecasting, and smart packing utilities.

---

## 1. System Architecture & Flow

```
                      +---------------------------------------+
                      |       USER REQUIREMENTS               |
                      |   (Natural Language / Wizard Form)    |
                      +-------------------+-------------------+
                                          |
                                          v
                      +---------------------------------------+
                      |        INPUT VALIDATION &             |
                      |     DESTINATION NORMALIZATION         |
                      +-------------------+-------------------+
                                          |
                                          v
                      +---------------------------------------+
                      |       PARALLEL SERVICES DISPATCH      |
                      |  - Weather & Radar Climatology        |
                      |  - Dynamic Smart Packing Checklist    |
                      |  - Geocoding & Activity Coordinates   |
                      +-------------------+-------------------+
                                          |
                                          v
                      +---------------------------------------+
                      |     AI PLANNING & GROUNDING           |
                      |  Priority 1: Gemini + Search Tool     |
                      |  Priority 2: Gemini Standard          |
                      |  Priority 3: Procedural Dual Engine   |
                      +-------------------+-------------------+
                                          |
                                          v
                      +---------------------------------------+
                      |    INDEPENDENT BUDGET VALIDATION      |
                      |  Accommodation + Food + Transit       |
                      |  + Activities + Buffer = Total Cost   |
                      |  * Backend Enforces User Ceiling *    |
                      +-------------------+-------------------+
                                          |
                                          v
                      +---------------------------------------+
                      |       FINAL DUAL-TIER ITINERARY       |
                      |   [ Strict Plan ] vs [ Enhanced Plan ]|
                      +-------------------+-------------------+
                                          |
                     +--------------------+--------------------+
                     |                    |                    |
                     v                    v                    v
              [ Save to MongoDB ]  [ WhatsApp Share ]  [ Print / PDF Export ]
```

---

## 2. Technology Stack

### Frontend
- **Framework:** React 19 (`19.2.8`) with Vite (`8.2.0`)
- **Routing:** React Router DOM v7 (`7.18.2`) with custom protected & public route guards
- **Interactive Maps:** Leaflet with CartoDB Voyager tiles (100% free, zero external keys needed)
- **Icons:** Lucide React (`lucide-react`)
- **State Management:** React Context API (`AuthContext` with persistent session tokens)
- **Styling:** Vanilla CSS with custom glassmorphism design tokens, dark themes, and print media queries

### Backend
- **Runtime:** Node.js (`v22.14.0`) with Express.js (`4.21.0`)
- **Database:** MongoDB Atlas with Mongoose (`8.6.0`)
- **Authentication:** Stateless JWT (`jsonwebtoken 9.0.2`) with `bcryptjs` password hashing
- **Generative AI:** `@google/genai` (`^2.23.0`) targeting `gemini-2.5-flash` with Google Search grounding
- **Weather Assistant:** OpenWeatherMap API with automatic seasonal climatology fallback
- **Budget Engine:** Programmatic mathematical validation & budget optimizer

---

## 3. Key Modules & Implementations

### Module 1: Plan My Trip (Real-time AI Engine)
- **Dual-Budget Synthesis:**
  - **Strict Budget Plan:** Mathematically constrained to stay strictly under the user's defined ceiling. Focuses on hostels/homestays, local dhabas/thalis, and public/shared transit.
  - **Enhanced Upgrade Plan:** Recomputes upgraded comfort (3-4 star boutique stays, private AC cabs, guided tours, chef dining).
- **Google Search Grounding:**
  - Queries Google Search live to verify landmark operating hours, seasonal conditions, and current advice.
  - Returns grounding citations with clickable source links.
- **Failover Priority Chain:**
  1. `ai-grounded`: Gemini 2.5 Flash + Google Search Grounding tool
  2. `ai-standard`: Gemini 2.5 Flash without search tool
  3. `procedural-fallback`: Curated procedural knowledge base

### Module 2: Explore Destinations & Circuits
- Curated circuits (Golden Triangle, South India Temple Trail, Himalayan Thrills, Goan Coast) and top travel destinations with pre-fill action hooks into the planner.

### Module 3: Budget Planner & Estimator
- Interactive budget slider (₹2,000 to ₹50,000+) categorizing travel into Backpacker, Explorer, Leisure, and Royal Luxury tiers.

### Module 4: Weather & Travel Assistant
- Destination-specific weather radar with temperatures, conditions, precipitation probability, travel advisories, and clothing packing suggestions.

### Module 5: Smart Packing Checklist
- Dynamically generates categorized checklists (Documents, Clothing, Toiletries, Electronics, Gear) customized by weather, destination type, duration, and interests.
- Features category filters, progress bar, add item, delete item, and toggle completed.

### Module 6: Interactive Activity Map
- Visualizes daily Morning, Afternoon, and Evening activities with colored pins.
- Clicking any pin displays activity details, location, cost, and tips.

### Module 7: Itinerary Customization & AI Refinement
- **Conversational Refinement ("Refine My Trip"):** Users can type *"Make Day 2 less tiring"*, *"Reduce budget"*, or *"Add adventure"* to update the schedule.
- **Inline Activity Editor:** Add, edit, or remove activities with live budget recalculation.

---

## 4. Environment Variables

Create `.env` inside the `backend/` directory:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/travelai?retryWrites=true&w=majority
JWT_SECRET=supersecretkey_travelai_2026

# Google Gemini API Key (Required for live Gemini AI generation & Google Search Grounding)
# Free API key at: https://aistudio.google.com/
GEMINI_API_KEY=your_gemini_api_key_here

# Optional: OpenWeatherMap API Key
# Free API key at: https://openweathermap.org/api
WEATHER_API_KEY=your_openweather_api_key_here
```

> **Note:** If `GEMINI_API_KEY` is not provided, the platform automatically switches to the built-in procedural synthesis engine.

---

## 5. Installation & Setup

### Prerequisites
- Node.js v18 or higher (v22 recommended)
- MongoDB instance (MongoDB Atlas Cloud or local `mongodb://127.0.0.1:27017/travelai`)

### Backend Setup
```bash
cd backend
npm install
npm start
```
*Backend runs on `http://localhost:5000`.*

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
*Frontend runs on `http://localhost:5173`.*

---

## 6. API Endpoints Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register new user account |
| `POST` | `/api/auth/login` | Public | Authenticate user & get JWT token |
| `GET` | `/api/auth/me` | Protected | Get authenticated user profile |
| `POST` | `/api/trips/generate` | Protected | Generate dual-budget trip plan (Gemini + Grounding) |
| `POST` | `/api/trips/refine` | Protected | Refine itinerary with natural language prompt |
| `POST` | `/api/trips` | Protected | Save trip itinerary to user's collection |
| `GET` | `/api/trips` | Protected | Fetch all saved trips for authenticated user |
| `GET` | `/api/trips/:id` | Protected | Fetch specific saved trip details |
| `PUT` | `/api/trips/:id` | Protected | Update saved trip (checklist, activities, summary) |
| `DELETE` | `/api/trips/:id` | Protected | Delete a saved trip |
| `GET` | `/api/weather` | Public | Get weather and climatology for destination |

---

## 7. Testing Instructions

Run the automated test suite against the backend:

```bash
cd backend
node -e "
const { generateTripPlan, refineTripPlan } = require('./services/aiService');
const { getDestinationWeather } = require('./services/weatherService');

async function test() {
  console.log('Testing Weather Service...');
  const weather = await getDestinationWeather('Manali');
  console.log('Weather result:', weather.temp, weather.condition);

  console.log('Testing Trip Generation & Budget Validation...');
  const plan = await generateTripPlan({
    destination: 'Manali',
    duration: 4,
    budget: 'budget',
    travelers: 'family',
    travelerCount: 4,
    maxBudget: 25000
  });
  console.log('Generation Source:', plan.generationSource);
  console.log('Strict Plan Max Cost:', plan.strictPlan.estimatedCost.max, '(Ceiling: 25000)');
  console.log('Budget Validated:', plan.strictPlan.estimatedCost.isBudgetValidated);
}
test();
"
```

---

## 8. Academic Project Viva & Review Guide

### Q1: Why is generative AI alone insufficient for travel planning?
**Answer:** Pre-trained LLMs suffer from knowledge cutoffs, hallucinate prices, and fail at mathematical additions. TravelAI addresses this by combining **Gemini 2.5 Flash** with **Google Search Grounding** for live travel facts and an **independent backend mathematical budget validation service** to enforce financial ceilings.

### Q2: How does the Dual-Engine planning architecture work?
**Answer:** The system creates two plans simultaneously:
1. **Strict Budget Plan:** Guarantees total expenditure <= user budget limit by selecting affordable stays, local eateries, and transit.
2. **Enhanced Plan:** Calculates realistic comfort upgrades (3-4 star boutique stays, private AC cabs, guided entries) showing the user the exact per-person incremental value.

### Q3: How does the system handle API rate limits or failures?
**Answer:** The service implements a multi-tier fallback hierarchy:
- Primary: Gemini with Google Search Grounding
- Secondary: Gemini standard (without tool call)
- Tertiary: In-memory Procedural Fallback Engine with curated destination knowledge for zero downtime.
