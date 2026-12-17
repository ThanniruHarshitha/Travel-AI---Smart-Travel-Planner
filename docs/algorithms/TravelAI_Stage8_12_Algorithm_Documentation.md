# TravelAI — Stage 8.12 Algorithm Documentation

## 1. Preference-Aware Subgroup Formation (`subgroupService.js`)
- **Interest Normalization:** Maps raw interest strings to canonical categories (`beaches`, `adventure`, `heritage`, `culture`, `spiritual`, `nature`, `photography`, `food`, `relaxation`).
- **Jaccard Similarity:** `J(A, B) = |A ∩ B| / |A ∪ B|`, explicitly returning `0` when either set is empty so missing preferences are never treated as compatibility.
- **Pairwise Compatibility Score:**
  `Compatibility = 0.50 * InterestSimilarity + 0.20 * BudgetCompatibility + 0.15 * PaceCompatibility + 0.15 * MustVisitCompatibility`
  (Configurable heuristic weights; hard constraints such as `accessibility` vs `adventure` or `prefer_rest` vs `active` return `compatible: false` immediately.)
- **Complete-Linkage Deterministic Clustering:** Sorts members by `userId` and assigns each member to the highest-average-compatibility subgroup **only if** compatible (`score >= 0.45`) with **every** existing member in that subgroup. This prevents transitive chaining of incompatible members. Time complexity: `O(N^2)` for `N <= 12`.

## 2. Integer Minor-Unit Subgroup Expense Reconciliation (`reconcileSubgroupBudgets`)
- Converts all shared stay, meal, base local transport, intercity reservation, and common activities to integer minor units (`* 100`).
- Distributes shared expenses deterministically across `N` members (`floor(total / N)` + `1` minor unit to the first `total % N` members).
- Adds subgroup-specific activities and split-vehicle transport allowance (`0.5 * transportPerGroupDay` per extra subgroup) only to participating subgroup members.
- Enforces `Sum(MemberTotals) === GroupTotal`, checks `total <= member.preferences.budgetCap`, and blocks organizer approval if `allWithinCap === false`.

## 3. Group Adaptive Revision & Vote Preservation (`mergeAdaptiveGroupItinerary`)
- Rejects edits to any `day` in `completedDays` (`400`).
- Preserves stable `id` and `votes[]` for activities whose `(title, time, location)` are unchanged.
- Invalidates and records `votesInvalidatedActivityIds` for any voted activity that is replaced or materially changed.
- Enforces optimistic `baseItineraryVersion` locking and replay protection (`409`).

## 4. Proactive Weather Monitoring (`adaptiveMonitorService.js`)
- Computes destination-local date (`getDestinationTodayStr`) to classify exact-date trips as `upcoming` (6h), `active` (30m), `active+adverse` (15m), or `completed` (stopped).
- Caches forecasts by normalized destination + window (`10` min TTL), detects threshold-crossing adverse shifts and recoveries, and deduplicates alerts via stable `dedupeKey` fingerprints and cooldown windows.
