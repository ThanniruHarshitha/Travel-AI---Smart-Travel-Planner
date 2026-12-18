# Changelog

All notable changes to **TravelAI — AI-Powered Smart Travel Planner** are documented in this file.

## [v2.1.1] — 2026-12-18

### Fixed
- **Selective Enhanced Allocation (`budgetService.js`):** Added `components` (`stay`, `food`, `transport`, `miscRatio`) to `allocateSelectiveEnhancedBudget()` output, resolving a runtime `TypeError` during enhanced itinerary prompt construction.
- **Dual-Plan Failure Isolation & Per-Plan Provenance (`aiService.js`, `TripPlanner.jsx`):** Isolated strict and enhanced AI generation into independent `try/catch` blocks so an enhanced failure no longer discards a valid strict AI itinerary, and updated UI badges/saves to use per-plan `generationSource`.
- **Canonical Destination Aliases & Geographic Resolution (`geoUtils.js`, `locationResolutionService.js`, `aiService.js`):** Added canonical alias mappings (`Arunachalam`/`Thiruvannamalai`/`Arunachaleswarar Temple` → `Tiruvannamalai`, `Kashi`/`Banaras` → `Varanasi`, `Ooty` → `Udhagamandalam`, `Pondicherry` → `Puducherry`, plus `Ongole`), removed unrelated India-center coordinate fallbacks for unknown destinations, added a verified `Tiruvannamalai` fallback entry, and labelled uncurated fallback activities clearly as placeholders.
- **Partial Weather Forecast Coverage (`weatherService.js`):** Routed weather lookups through canonical `weatherQuery`, preserved partial 5-day forecast coverage alongside explicit `unavailable` days, and corrected `coverageNote` when both forecast and seasonal data are unavailable.

### Changed
- **Repository & Documentation Consolidation:** Renamed the master handbook to `docs/Technical_Handbook.md` and `docs/Technical_Handbook.pdf`, updated `README.md` and `docs/scripts/`, and archived superseded intermediate audits and historical stage reports to `D:\TravelAI_Archive` with SHA-256 verification.

---

## [v2.1.0] — Published Baseline

### Added
- Hybrid Groq LLM (`openai/gpt-oss-120b` / `openai/gpt-oss-20b` retry + procedural fallback) and deterministic server-side budget engine (`budgetService.js`) with `INR`/`USD` currency validation and tamper resistance.
- Complete source-to-destination intercity transport estimation (`Flight`, `Train`, `Bus`, `Car`, `Self-Arranged`), interactive mode switching, and dynamic location resolution.
- Budget-aware accommodation neighborhood strategies, 3-mode day-wise weather (`exact`, `month`, `undecided`), multi-day packing checklists, and 11-destination recommendation explorer.
- Collaborative group trips (`2..12` members), proposal voting and mediation, deterministic greedy subgroup partitioning with complete-linkage compatibility constraints, and minor-unit (`x100`) expense reconciliation.
- Proactive severe-weather monitoring with completed-day locking, deduplicated notifications, optional Web Push (`sw.js`), offline emergency contact directories, and consent-bounded Socket.IO SOS location sharing.
- Comprehensive technical handbook (`docs/Technical_Handbook.pdf`), 35 architecture/algorithm SVG diagrams, and automated regression suites.
