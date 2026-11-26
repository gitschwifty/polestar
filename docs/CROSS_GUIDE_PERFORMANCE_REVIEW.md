# Cross-guide Lua performance review — November 25, 2026

## Stacked review verification — November 26, 2026

The dependency-cache change is reapplied alone on top of the cleaned feature
branch in review/cross-guide-performance. All 45 focused routing, readiness,
XP and Sleeping Bag checks pass on that combined tree, including three cache
invalidation/decode regressions. This review branch was not installed into
WoW; callback/FPS improvements still need native measurements. The source
base and missing reference-data/Forge limits in PRE_PR_REVIEW.md still apply.

Scope: the installed Mac 0.4.2.2-compatible patch, especially `Core/Engine.lua` (`allianceFields`, `externalNeeds`, `externalWork`, `hereBuild`) and `Dungeons/Dungeons.lua` (`page`). This is a source review, not an in-game CPU or memory measurement. No runtime code, settings or services changed during this review.

## Data structure assessment

The structure is appropriate: a static map-ID index of compact guide/step/goal references, quest-ID membership sets and prerequisite adjacency lists. Map lookup and membership checks are expected constant time; walking a prerequisite graph is linear in visited nodes/edges. Keeping goals in their existing guides avoids copying authored routing data. Movement reuses candidates rather than enumerating every guide. A spatial grid is a later option for unusually dense zones, not the first optimization.

## Medium impact: dungeon-page decoding during dependency rebuilds

- **Issue:** `externalNeeds` asks each eligible dungeon for its quests. The journal keeps only one decoded page, so alternating across eligible dungeons can repeatedly compile, construct and localize their pages.
- **Why it matters:** rebuilding nearby candidates can allocate far more than the small prerequisite sets imply; it also replaces the journal's decoded-page cache.
- **Suggested change:** cache compact dungeon quest/prerequisite and eligibility summaries by data revision. Reevaluate character/choice filters separately. Preserve the no-force-load rule and invalidate on Codex changes.
- **How to verify:** count page decodes and allocated memory for repeated candidate rebuilds with several eligible dungeons. Repeated unchanged rebuilds should not decode every page again; quest/dungeon choices must still update immediately.

## Medium impact: rebuilding dependencies more broadly than necessary

- **Issue:** every `externalWork` candidate build calls `externalNeeds`, which scans route accept references, checks quest state and walks prerequisite lists again. Results are not independently cached.
- **Why it matters:** objective progress and other redraw/candidate events can repeat work even when useful prerequisite membership has not changed.
- **Suggested change:** separate immutable prerequisite links from the current needed set. Cache the latter against active guide/live step, level, relevant quest-completion/availability changes, route choices, dungeon settings, class/race/skill/eligibility state and data revision. Do not cache merely by level or forget manual skips.
- **How to verify:** count dependency traversals during repeated kill-progress events, movement, quest completion, skips and setting changes; compare suggestion sets against uncached behavior.

## Medium impact: synchronous cold construction and excessive static invalidation

- **Issue:** `allianceFields` synchronously materializes and walks all 36 matching Alliance guides on first use. The shared invalidation handler also clears this geometry index for dungeon answers and quest-database load events, although those often only change eligibility.
- **Why it matters:** a cold rebuild may produce a visible frame-time spike, unlike ordinary zone-local polling. Guide decoding also allocates temporary tables.
- **Suggested change:** distinguish static guide/map-index invalidation from dynamic eligibility invalidation. If measurements show a noticeable cold spike, build compact summaries in bounded callbacks outside combat and use the previous complete snapshot until the new generation is ready. Never publish a half-built set as complete or use results from an obsolete generation.
- **How to verify:** measure total and longest callback time, guides decoded and garbage growth on login, first suggestion, pack change and dungeon-choice change. A dungeon choice alone should not require decoding all guides again.

## Low impact: transient table churn

- **Issue:** fresh queues, sets, row records and small field arrays are allocated during rebuilds.
- **Why it matters:** garbage collection can add jitter under event bursts, but the main work above is a better first target.
- **Suggested change:** reduce temporary arrays or reuse private scratch buffers only after profiling. Avoid pools for retained goal/row objects, whose ownership and asynchronous lifetime make reuse error-prone.
- **How to verify:** compare allocation growth and maximum callback time before/after; retain identical result ordering, cancellation and zone-change behavior.

## Recommended order

Measure cold/warm callback costs, then cache compact dungeon metadata and dependency results, then narrow static invalidation. Keep ordinary Lua tables and the current zone index. Do not replace the structures or promise FPS gains without native measurements.

## Implementation follow-up

Dungeon dependency lookups retain only quest IDs, faction, classes and chain IDs from an untranslated page. Registration replaces the cache and advances a data revision; the lookup does not load the Codex. Eligibility and dungeon choices are still checked each time. The journal continues to retain only its normal one localized page.

The useful-prerequisite result retains the route roots and every quest examined by the last complete walk. Each candidate rebuild reevaluates root conditions and each watched quest's completion, skip, faction/class/race and exclusive-quest state. Guide, live step, level, character state, route-chain identity, database or dungeon data changes also prevent reuse. This permits objective-progress and movement updates to reuse the graph traversal while retaining dynamic condition checks. Warm rebuilds still scan route roots and watched quests and allocate fingerprint tables; this does not claim constant-time lookup or a general allocation reduction. Other pickup availability and held-quest objective checks still run normally. An incomplete traversal is never cached.

Guide registration and pack changes discard the map index; dungeon answers and Codex/quest database loading instead invalidate dynamic eligibility. The first index construction is still synchronous: this source review has no measured frame-time evidence to justify asynchronous publication and cancellation machinery. The shipped Alliance fixture contains 36 leveling guides. The focused `tests/nearby-alliance.test.js` cases count guide enumerations, prerequisite walks and dungeon decodes across cold/warm updates and changes; they do not establish in-game latency or memory cost. Measure the longest callback, total time, decoded guides and garbage growth in game before deciding whether to schedule a bounded cold build, and preserve the previous complete snapshot until a replacement is ready if doing so.

## Performance branch validation

Work is isolated on `perf/cross-guide-cache` in `/Users/pjtaggart/repos/polestar-performance`. Its starting files include the user's existing uncommitted Alliance routing work; the original checkout remains unchanged. The ignored compatible Mac copy is updated for testing only. The installed game addon has not received these performance changes.

Parent validation passed 14 nearby tests against the branch source and 47 focused routing/dungeon/UI tests against the compatible copy, with one reference-data-dependent class test skipped. Two new performance checks fail against the preserved original source: progress repeats the prerequisite traversal, and changing a dungeon choice enumerates guides again. They pass with the cache changes; the dungeon summary fixture also verifies one decode across warm/faction requests and a new decode after source registration. Initial fixture mistakes (counting an unrelated held objective and omitting a required predicate name) were corrected before the passing run. The static-invalidation test explicitly enables dungeon routing so it exercises a real answer change.

No builds, guide compilation, native game commands, runtime installation or background services were performed. These are deterministic operation-count and behavior checks, not native FPS/latency measurements. Cold asynchronous construction remains deferred.
