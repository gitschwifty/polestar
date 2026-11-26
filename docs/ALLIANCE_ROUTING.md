# Alliance nearby quests and dungeon departures

## Review status — November 26, 2026

The source implementation is split into focused commits for dungeon preparation,
nearby cross-guide routing and actual-XP-funded outdoor omissions. It remains
based on the existing 0.4.1.1 checkout; the separate 0.4.3 compatibility bundle
records the tested installed port. Do not overwrite a newer release with this
older source tree. Installed game files and settings were unchanged by cleanup.

All 42 focused source tests passed for nearby routing, departures, XP accounting
and Sleeping Bag lifecycle. Reference-data checks, route generation and native
gameplay acceptance remain separate. See [pre-PR review notes](PRE_PR_REVIEW.md).

This local change applies shared runtime behavior to all 36 shipped Alliance
leveling guides. It does not rewrite their authored order or generate new
guides. Accepted, unfinished objectives and eligible NPC quest pickups from
another Alliance guide can appear under **While you're here**, with their
source guide and step. Pickups require confirmed quest-database eligibility,
space in the log, source prerequisites, and matching character conditions.
Object/item starts and timed quests are not pulled in as external pickups.
Following one uses its existing coordinates and spawn areas. Completing it
updates the same quest log used when its original step is reached.

### Cross-guide pickup policy

In **Options → Guide → Window → Dynamic Questing → Cross-guide quest pickups**:

- **Chains and dungeon lead-ups** is the default. Extra pickups require a
  known prerequisite path to an unfinished, applicable quest on the current
  or following route within two levels of the character, or to a dungeon
  quest in an enabled, chosen/prepared dungeon whose level range still fits.
  A random available quest, an outleveled chain, a skipped target, or a
  character-ineligible target is not enough. Known links can cross guides
  and intermediate quests. A grey prerequisite can remain when needed;
  missing links never justify an unrelated pickup.
- **All eligible nearby quests** restores the broader cross-guide pickup
  behavior, including independent quests. Its ordinary grey-quest filter
  remains in effect.
- **Off** disables extra cross-guide pickups. Nearby objectives for quests
  already held, and the authored route's own pickup behavior, remain active.

Dungeon lead-ups require already-loaded reference data; movement never
force-loads the Codex. Declined or outleveled dungeons and enemy capitals
cannot justify pickups. Wailing Caverns still requires explicit selection.
Quest, dungeon-choice and relevant setting changes rebuild candidates;
position polling reuses them. Accepted quests are not abandoned.

The external lookup indexes actual goal maps once, including guides that cross
zone boundaries. Candidate construction reads only the current map and its
parent zone. Movement reuses those candidates; it does not enumerate every
guide again. Quest, map, pack, and relevant setting changes refresh candidates.
Sources loaded for nearby rows can be released when leaving that map.

Race, class, branch conditions, skipped objectives, required items, and quest
completion still constrain suggestions. Cross-guide group and escort work is
excluded. Alliance defaults are a 300-yard nearby radius and normal enemies
up to two levels above the player. Options can change these; existing saved
radius preferences remain in effect. These settings do not guarantee a
particular quest color or replace authored progression gates.

## Dungeon outings

**Dungeons in my route → Prepare along the way** enables existing Alliance
pickup and departure anchors. Existing saved Skip choices remain respected.
The Dungeons option **Prepare for dungeons while leveling (Alliance)** can
disable this integration.

The notification planner also considers available Alliance dungeon quests:

- Offer simple available pickups within two minutes of travel, or up to eight
  minutes ahead when they add at most 75 seconds to the current journey.
- Preserve the selected pickup set across reloads. An unfinished prerequisite
  chain is not presented as a quick nearby accept; the dungeon page can plan
  that chain explicitly.
- Offer departure with unfinished carried dungeon quests when the entrance
  is within eight minutes. Remote optional pickups do not block departure.
- Respect entry bounds, known required attunements, skipped runs, combat,
  instance state, and missing placement data. The journal's BestAt level is
  not a departure requirement.

Preparation and entrance guides open in another tab, retaining the outdoor
guide. **Start dungeon guide** directs the player to the entrance; it is not
an encounter walkthrough. After the run, **Hand in the quests** uses the
existing hand-in planner and can replace the finished dungeon tab. Skipping
the departure keeps accepted quests and continues the outdoor guide.

Wailing Caverns requires explicit selection. Enemy-capital dungeons, including
Ruins of Lordaeron for Alliance, retain the existing exclusion. Horde route
integration retains its previous rollout behavior.

## XP estimates and automatic outdoor omissions

Choosing **Start dungeon guide** now opens a Yes/No confirmation with a level-
adjusted XP range and a preview of optional outdoor quests. **Being boosted**
switches to quest rewards only and asks for confirmation again. Normal group
is the default. No changes to the route happen from merely viewing or
declining the estimate, or if the dungeon tab cannot be opened.

Forecast quest rewards cover eligible quests already in the log. Hypothetical
remote pickups and unearned chain rewards do not count. A normal five-player
clear estimates 50–90 elite trash kills plus encounter bosses, using the
existing `Levels.MobXP` formula, a 28% party share, and an assumed 60% dungeon
XP factor. Trash counts, enemy-level ranges, and XP tuning are approximate;
no rested, camping, food, or other bonuses are assumed. Large groups and
missing data get no invented kill contribution. The forecast respects the
level cap and applies the highest known party member's level to the per-enemy
12-level cutoff. It is a planning range, not a guaranteed clear reward.

The model reuses Forge's `dungeonTrash`/`partyShare` calibration
(`rust/crates/forge/src/calibrate.rs`). Online sources checked November 18,
2026 include Blizzard's [November 8 kill-XP increase](https://us.forums.blizzard.com/en/wow/t/dungeon-enemy-xp-increased-november-8/2406595/1)
and [November 14 group-level restriction](https://us.forums.blizzard.com/en/wow/t/player-level-dungeon-xp-adjustment-november-14/2416343).
These establish that tuning changed and that boosting can suppress kill XP;
they do not establish exact enemy counts for a clear. The forecast factor is
an assumption, kept separate from the XP actually used for route omissions.

After Yes, the addon records actual XP changes inside the selected instance
and actual rewards for the outing's dungeon quests handed in outside. Inside
hand-ins count through the XP changes, never twice. Outside kills, another
instance, offline gains, and uncompleted forecast quests do not fund omissions.
State survives reloads; the first sample after a reload establishes a fresh
baseline. Re-entering the selected instance can continue a partial outing
until another outing is selected or tracking is cancelled.

When the outdoor Alliance leveling tab becomes active again, earned XP can
automatically omit eligible quests across all 36 guides:

1. Require both quest databases and known records. Protect any known
   prerequisite or follow-up, including guide conditions and dungeon-page
   chains; both ends of a chain remain intact. Protect class/profession work,
   timed and conditional quests, pinned quests, completed hand-ins, source
   skips, and uncertain objective costs. Pin a quest to keep a desired reward.
2. Consider independent quests within five levels below to two above the
   current level. Prefer collections with a documented drop rate below 35%
   at the guide's actual source, then straightforward kills, then easier
   collections. Unknown drop rates are not classified as low.
3. Preserve quests at least halfway through any logged objective, and quests
   sharing a mob with other unfinished route work. Charge the remaining quest
   reward plus estimated remaining kill XP against the dungeon XP budget.
   Lower progress, longer travel, and more remaining kills break priority ties.
4. Store omissions separately from manual skips. Accepted quests remain in
   the game quest log; no abandon API is called. Actual omissions are listed
   in chat and can be inspected or undone. Level requirements remain intact.

Commands:

- `/polestar dungeonxp start razorfen-kraul` (or another dungeon key/name):
  explicitly open the Yes/No forecast for an outing with quests already
  collected, without waiting for a nearby departure card. Tracking still
  starts only after Yes and successful guide creation.
- `/polestar dungeonxp preview`: full assumptions and the last preview list.
- `/polestar dungeonxp`: actual recorded XP and the omitted quests.
- `/polestar dungeonxp undo`: restore these omissions and stop automatic
  omissions until a new Yes. Manually skipped quests remain skipped.
- `/polestar dungeonxp cancel`: stop instance tracking; credit already earned
  and outstanding dungeon hand-ins remain valid. Declining the active dungeon
  in route settings also stops its instance tracking.

Unskipping an individual quest restores it and protects it from this feature.
This policy deliberately leaves more work when data is uncertain. It does not
simulate exact future leveling or replan every travel leg after a dungeon.

## Validation limits

### Mac compatibility test, November 24, 2026

November 25 follow-up: the compatible Engine and Options files now implement
the chain/dungeon-only pickup default and its All/Off choices. The focused
compatible-copy run passed **44 checks, with 1 skipped** because local
reference data is absent. Additional branch checks passed 14 with 7
data-dependent skips. Coverage includes unrelated pickups, outleveled and
skipped chain targets, class/race restrictions, declined dungeon choices,
multi-hop grey prerequisites, missing chain links, and retained held-quest
objectives. Options Lua syntax and diff checks passed. No addon build or
guide compilation was run. Native acceptance still requires the user's
reload and normal play.

The installed Mac release was 0.4.2.2, newer than this branch's 0.4.1.1 base.
A separate compatible copy under `data/local/mac-routing-0.4.2.2` merges this
patch with the installed release, preserving its memoized nearby collection,
hunt-partner checks and next-guide pickups. Four Engine conflicts were
reconciled; the original branch files were not replaced with the merge.

41 focused checks passed against that compatible copy, including a new
two-outing test preserving accumulated XP and outstanding hand-ins. The
Duskwood test now checks the camp in the loaded guide data, accommodating the
newer pack's coordinate correction instead of assuming the older coordinate.
The changed nearby/XP tests also pass against the original branch (20 checks).

The 15-file Lua/XML patch was installed and checksum-verified on the Mac.
Compiled guides, version TOCs, data packs and WTF settings remain unchanged.
Original replaced files and `restore.py` live in the local test folder. No
build or guide compilation was performed. Actual game verification remains
pending. At that historical test point the implementation and test changes
remained uncommitted; the review-status section above supersedes that status.

A separate smoke check loaded the actual installed Codex, QuestDB and Alliance
guide packs. Both databases loaded and the pickup planners executed. The
synthetic character had an empty quest log, so those results do not establish
the real character's chain or pickup readiness.

For a local recheck:

```sh
POLESTAR_ADDON_DIR="$PWD/data/local/mac-routing-0.4.2.2/addon" node --test tests/nearby-alliance.test.js tests/alliance-dungeon-route.test.js tests/dungeon-readiness.test.js tests/dungeon-xp-forecast.test.js tests/dungeon-xp-routing.test.js tests/ui-along.test.js tests/dsl-when-dungeon.test.js tests/prereqs.test.js
```

### Earlier branch validation

Node tests execute addon Lua under the repository's fake WoW client, including
the shipped Duskwood objective data and all 36 guide registrations. No addon
build, guide compilation, installation, or in-game test was performed. Checks
requiring local reference data cannot run without `data/forever`.

Latest focused regression run: **47 passed, 0 failed, 1 skipped** (the Codex
city-dungeon check needs local reference data). Coverage includes forecasts,
level transitions, partial outings, reload baselines, turn-in accounting,
accepted-quest retention, undo, tab failures, source eligibility, and movement
index reuse. Generated-guide hashes still match; `git diff --check` passes.
Forge checks and in-game verification were not run.

The November 25 pickup-policy update is installed on the Mac: Engine and Options files match the tested compatible copy. Previous patched files and manifest are backed up under `data/local/mac-routing-0.4.2.2/revisions/20261125T082153564764Z`. Original-release restore files remain intact and the restore manifest includes the new checksums. No settings, guides, game commands or background services were changed. Use `/reload` to load it.
