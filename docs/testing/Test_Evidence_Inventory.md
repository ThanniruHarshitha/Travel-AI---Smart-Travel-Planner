# TravelAI — Test Evidence Inventory

| Category | Command / Artifact | Observed Result | Scope & Honesty Notes |
|---|---|---|---|
| Persistent Backend Unit Suites | `cd D:\TravelAI\backend && npm test` | **49/49 PASS** (`0` fail, `0` skipped) | 8 `*.test.js` files (`FL01-16`, `SOS01-13`, `GRP01-14`, `ADP01-10`, `WTH01-18`, `NTF01-12`, `DEF-1001-1006`, `R-CUR/CANON/FEAS/CALC/MONTH`) |
| Live Express + MongoDB Atlas Integration | `cd D:\TravelAI\backend && npm run test:live` | **PASS** (`4/4` flows) | `INT_SUBGROUP`, `INT_GROUP_ADAPTIVE`, `INT_NOTIFICATIONS`, `INT_MONITOR` (real MongoDB + Groq) |
| Multi-Context Chrome E2E | `playwright-core` + Google Chrome | **PASS** (Scenarios A, B, C, E, F) | Scenario D browser UI walk-through `NOT_EXECUTED`; closed-tab Web Push `BLOCKED` |
| Finalized Group PDF Verification | `verify_group_pdf.js` (`page.pdf`) | **12/12 PASS** | Verified caps, fairness, subgroups, version, meal labels, and zero secret/coordinate/invite leaks |
| Frontend Production Build | `cd D:\TravelAI\frontend && npm run build` | **PASS** (`1864` modules, `1.37s`) | Vite 8.2.0 bundle clean |
| Historical R1–R15 Harness | Unavailable on disk | `NOT_EXECUTED` | Replaced by reconstructed deterministic checks in `regressionCore.test.js` |
