# Polestar changes to review before a PR

## Branch organization

The feature/alliance-quest-routing branch preserves the Sleeping Bag commit and
0.4.3 compatibility bundle, followed by separate source commits:

| Part | Review focus |
| --- | --- |
| Sleeping Bag (1274a19) | Optional stages, outdoor-tab retention and return behavior |
| 0.4.3 bundle (c462fc1) | Exact installed patch/checksums, separate from the older source base |
| Dungeon preparation (7e9f90b) | Convenient pickups, departures, skipped choices and tab lifecycle |
| Nearby quests (7ed07fb) | Zone index, eligibility and chain/dungeon-only extra pickups |
| Dungeon XP (2396c41) | Confirmation, actual XP accounting, protected chains and undo |
| Stranglethorn record | Early Where's the Key? pickup; regeneration pending |
| Documentation | Behavior, validation limits and performance investigation |

The review/cross-guide-performance branch is stacked on the completed feature
branch, with only the cache optimization above that base. The original
perf/cross-guide-cache branch remains a local reference; its large historical
baseline should not be submitted as an independent optimization PR.

## Validation and remaining work

- 42 focused source checks passed for nearby Alliance routing, dungeon
  readiness, XP forecasts/accounting and Sleeping Bag lifecycle.
- The Stranglethorn check was skipped because data/forever is unavailable.
  Its generated guide still places the tablet before the pickup. The record
  and regression express intended order; shipped guide output has not changed.
  Do not hand-edit generated or compiled guides.
- Forge is unavailable. Changelog/correction checks, guide generation,
  translation sync and compilation were not run. New fragments use the
  documented front-matter format.
- Source is based on the existing 0.4.1.1 checkout, not current upstream next.
  Rebase/adapt selected features before an upstream PR. The tested installed
  0.4.3 port is not an upstream source rebase.
- Real-client layout, taint and travel efficiency still need gameplay checks.
  No build, game command, settings change or background service ran here.

Review individual commits and cherry-pick independent submissions if desired.
An eventual PR targets next and uses the repository template, including its
AI-assistance/model/tool disclosure. This cleanup opens no PR.

## Attribution

Custom Polestar commits were checked for Co-authored-by trailers. None named
an AI assistant, so existing IDs were retained. New commits use the user's
normal author/signature with no AI co-author trailers. Upstream history and
human authorship/sign-offs were not rewritten.
