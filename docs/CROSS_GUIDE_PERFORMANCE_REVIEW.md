# Cross-guide Lua performance review — November 25, 2026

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
