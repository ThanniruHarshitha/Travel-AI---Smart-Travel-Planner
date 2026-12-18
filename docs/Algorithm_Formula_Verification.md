# TravelAI v2.1 — Authoritative Algorithm & Formula Verification

All formulas, constants, thresholds, and tie-breakers below were extracted directly from frozen commit `2f791209f0381b39a6c62f8045146bcea6f5aafa`.

---

## 1. Canonical Tier Rates & Minimum Floor (`backend/services/budgetService.js:11-52, 467-480`)

| Currency | Tier | `stayPerRoomNight` | `foodPerPersonDay` | `transportPerGroupDay` | `miscBufferRatio` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **INR** | `floor` | `600` | `350` | `250` | `0.05` (5%) |
| **INR** | `budget` | `1200` | `600` | `400` | `0.05` (5%) |
| **INR** | `moderate` | `3500` | `1500` | `1600` | `0.08` (8%) |
| **INR** | `luxury` | `11000` | `4000` | `4500` | `0.10` (10%) |
| **USD** | `floor` | `20` | `12` | `8` | `0.05` (5%) |
| **USD** | `budget` | `35` | `20` | `12` | `0.05` (5%) |
| **USD** | `moderate` | `110` | `55` | `40` | `0.08` (8%) |
| **USD** | `luxury` | `280` | `140` | `120` | `0.10` (10%) |

- **Rooms & Nights (`budgetService.js:529-530`):** $\text{nights} = \max(\text{days} - 1,\; 1)$, $\text{roomsNeeded} = \lceil \text{travelerCount} / 2 \rceil$.
- **Minimum Feasible Cost (`budgetService.js:533-538`):**
  $$C_{\text{minStay}} = \text{round}(r_{\text{stay}}^{\text{floor}} \cdot \text{roomsNeeded} \cdot \text{nights}), \quad C_{\text{minFood}} = \text{round}(r_{\text{food}}^{\text{floor}} \cdot \text{count} \cdot \text{days}), \quad C_{\text{minTrans}} = \text{round}(r_{\text{trans}}^{\text{floor}} \cdot \text{days})$$
  $$S_{\min} = C_{\text{minStay}} + C_{\text{minFood}} + C_{\text{minTrans}}, \quad C_{\text{minMisc}} = \text{round}(S_{\min} \times 0.05), \quad C_{\min} = S_{\min} + C_{\text{minMisc}}$$
- **Feasibility Check (`budgetService.js:562-564`):** `feasible = Math.round(parsedMaxBudget) >= minimumFeasibleCost`.

## 2. Adaptive Multi-Criteria Expense Allocation (`budgetService.js:588-757`)

- **4-Tier Order:** `TIER_ORDER = ['luxury', 'moderate', 'budget', 'floor']`.
- **Candidate Enumeration:** `s, f, t` each loop from `startIdx = TIER_ORDER.indexOf(normTier)` to `3`:
  - `luxury` (`startIdx = 0`): $4^3 = 64$ candidates
  - `moderate` (`startIdx = 1`): $3^3 = 27$ candidates
  - `budget` (`startIdx = 2`): $2^3 = 8$ candidates
- **Mixed-Tier Misc Ratio (`line 659`):** $m = \min(m_{\text{stay}}, m_{\text{food}}, m_{\text{trans}})$.
- **Exact Activity Allowance (`lines 665-671`):**
  $$A_{\text{act}} = \max\left(0,\; \left\lfloor \frac{B_{\max}}{1 + m} - S \right\rfloor\right), \quad \text{while } S + A_{\text{act}} + \text{round}((S + A_{\text{act}}) \cdot m) > B_{\max}: A_{\text{act}} \leftarrow A_{\text{act}} - 1$$
- **Scoring Function (`lines 677-681`):**
  $$\text{stepPenalty} = 18(s - s_0) + 16(f - s_0) + 14(t - s_0), \quad \text{transportImbalance} = 12 \cdot \max(0,\; t - \min(s, f) - 1)$$
  $$A_{\text{meaningful}} = \begin{cases} \min(40 \cdot \text{days},\; 0.10 B_{\max}) & \text{USD} \\ \min(1000 \cdot \text{days},\; 0.10 B_{\max}) & \text{INR} \end{cases}, \quad \text{activityBonus} = \begin{cases} +25 & A_{\text{act}} \ge A_{\text{meaningful}} \\ +5 & 0 < A_{\text{act}} < A_{\text{meaningful}} \\ -20 & A_{\text{act}} = 0 \end{cases}$$
  $$\text{score} = 100 - \text{stepPenalty} - \text{transportImbalance} + \text{activityBonus}$$
- **Tie-Breaking (`lines 699-703`):** Higher `score` $\to$ higher `actAllow` $\to$ lower `sIdx` (better accommodation tier).

## 3. Selective Enhanced Allocation (`budgetService.js:765-873`)

- **Upgrade Order:** `['floor', 'budget', 'moderate', 'luxury']`.
- **Mixed-Tier Misc Ratio (`line 807`):** $m = \max(m_{\text{stay}}, m_{\text{food}}, m_{\text{trans}})$.
- **Soft Target & Score (`lines 788, 811-820`):**
  $$T_{\text{ideal}} = 1.375 \times C_{\text{primary}}, \quad \text{score} = 100 - \frac{|E_{\text{base}} - T_{\text{ideal}}|}{T_{\text{ideal}}} \times 100 + \begin{cases} 30 & 1.25 C_{\text{primary}} \le E_{\text{base}} \le 1.50 C_{\text{primary}} \\ 0 & \text{otherwise} \end{cases}$$

## 4. Intercity Transportation (`intercityTransportService.js:18-50, 112-336`)

- **Fixed Planning FX:** `inrPerUsd = 84`; **Road Detour Factor:** `roadDetourFactor = 1.22`.
- **Haversine (`lines 112-121`):** $R = 6371\text{ km}$.
- **Flight (`lines 221-228`):** If $d_{\text{air}} > 1500$: $\text{base} = 4500,\; \text{rate} = 5.2$; else $\text{base} = 1800,\; \text{rate} = 4.2$. Multipliers: `[0.80, 1.38]`.
- **Train (`lines 277-289`):** $\text{base} = 180,\; \text{rate} = 1.15/\text{km}$. Multipliers: `[0.70, 1.55]`.
- **Bus (`lines 296-308`):** $\text{base} = 150,\; \text{rate} = 1.45/\text{km}$. Multipliers: `[0.75, 1.40]`.
- **Car (`lines 315-331`):** $\text{vehicles} = \lceil \text{travelerCount} / 4 \rceil$, fuel `15 km/L @ ₹102/L`, toll `₹1.65/km`. Multipliers: `[0.90, 1.20]`.

## 5. Destination Recommendation (`destinationRecommendationService.js:4-6, 137-246`)

$$\text{Score} = \text{round}\big(0.40 \cdot \text{BudgetFit} + 0.30 \cdot \text{InterestMatch} + 0.15 \cdot \text{SeasonalSuitability} + 0.15 \cdot \text{DurationAccessibility}\big)$$
- Tie-break: `feasible` first $\to$ higher `score` $\to$ lower `estimatedMin` $\to$ alphabetical `destination`.

## 6. Group Fairness, Subgroup Compatibility & Reconciliation (`groupTripService.js`, `subgroupService.js`)

- **Group Fairness (`groupTripService.js:14-19, 211-216`):**
  $$\text{FairnessScore} = \text{round}\big(0.35 \cdot \text{Budget} + 0.30 \cdot \text{MustVisit} + 0.20 \cdot \text{Pace} + 0.15 \cdot \text{Dietary}\big)$$
- **Subgroup Compatibility (`subgroupService.js:28-35, 100-108`):**
  $$\text{Compat}(A, B) = 0.50 \cdot J(\text{int}_A, \text{int}_B) + 0.20 \cdot \text{BudgetCompat} + 0.15 \cdot \text{PaceCompat} + 0.15 \cdot J(\text{mv}_A, \text{mv}_B)$$
  Threshold: $\text{Compat}(A, B) \ge 0.45$ (after hard accessibility/rest vs active-pace checks).
- **Constrained Complete-Linkage Clustering (`subgroupService.js:120-196`):** Members sorted by `userId`; a member joins a subgroup only if compatible with **every** existing member of that subgroup ($O(N^2)$ for $N \le 12$).
- **Minor-Unit Reconciliation (`subgroupService.js:300-416`):** Computes shared costs and subgroup split costs in integer minor units (`100` minor units = `1` major unit), distributes remainder `1` minor unit to first `R` members, ensuring $\sum \text{MemberTotals} = \text{GroupTotal}$ exactly.

## 7. Proactive Weather Monitor & SOS Lifecycle (`adaptiveMonitorService.js`, `sosLocationService.js`)

- **Monitor Intervals:** `upcoming = 6h`, `active = 30m`, `active + adverse = 15m`, `cache TTL = 10m`, `cooldown = 2h`.
- **SOS Constants:** `DEFAULT_SOS_EXPIRY_MINUTES = 60`, `SOS_COORDINATE_RETENTION_HOURS = 24`, `MIN_MEANINGFUL_DELTA_METERS = 5`, `MAX_SOS_PAYLOAD_BYTES = 2048`, `MAX_PAST_SKEW_MS = 5m`, `MAX_FUTURE_SKEW_MS = 60s`.
