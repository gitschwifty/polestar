# Polestar 0.4.3 local compatibility port

Installed on the Mac November 26, 2026, at 4:05 p.m. Eastern. This is a
local patch over the installed release, not a new upstream release. The
source checkout still contains earlier routing work; this bundle records
the exact port without replacing that work with a different release.

`port.patch` uses paths relative to `Interface/AddOns`. `manifest.json`
records SHA-256 hashes of the twelve original files and fifteen installed
files, including three new modules. It also records preserved release
metadata and the Sleeping Bag helper/UI manifest. Guides, databases,
settings and progress were not replaced. No build or guide generation ran.

## Behavior

- Nearby objectives and chain/dungeon lead-up pickups across the 36 Alliance
  guides reuse a zone index. Broad random cross-guide pickups remain opt-in.
- Preparation and departure suggestions use quest readiness and travel.
  Recorded typical dungeon entry levels are not hard minimums; actual
  minimum levels still apply. Wailing Caverns requires explicit selection;
  enemy-capital detours remain excluded.
- Dungeon confirmation defaults to a normal five-player group. Boosted
  forecasts count quest rewards only. Forecasts do not spend XP in advance:
  actual dungeon XP and matching quest hand-ins fund optional omissions.
- Chains, dungeon prerequisites, class quests, pins, unknown dependencies,
  shared kills, player keep choices and the Sleeping Bag chain are protected.
  Slow known low-drop independent collections are preferred over kills.
  Accepted quests are never automatically abandoned. Two consecutive
  dungeon outings retain prior credit and outstanding hand-ins.
- Native 0.4.3 hunt-partner, camp-centre, kept-quest labels, options and
  navigation behavior are retained.

## Try in WoW

1. `/reload` to load the installed files.
2. If disabled, set **Dungeons in my route → Prepare along the way** and
   **Prepare for dungeons while leveling (Alliance)**. Saved Skip choices
   were not overwritten.
3. `/polestar dungeonxp start deadmines` opens the Yes/No confirmation.
   Use the dungeon list/status command `/polestar dungeonxp` for other names.
4. `/polestar dungeonxp preview` inspects forecasts; `/polestar dungeonxp`
   shows actual tracking. `/polestar dungeonxp undo` restores omissions;
   `/polestar dungeonxp cancel` stops the current run.
5. `/polestar sleepingbag` continues to show the bag-chain stage.

Real-client layout, taint, quest completion and travel still need gameplay
acceptance. This is not a joint optimizer of every dungeon pickup tour.
An addon updater may overwrite this patch; do not reapply it blindly to a
newer release.

## Verification

45 routing, XP, readiness, compatibility and Sleeping Bag tests passed;
10 related dungeon/UI tests passed, with 7 reference-data-dependent checks
skipped because `data/forever` is unavailable. The final installed-code
compatibility/Sleeping Bag run passed all 8 checks. A mocked-client smoke
check loaded the installed Codex/QuestDB and built a Deadmines pickup plan;
confirmation did not start XP tracking before Yes. Synthetic quest state
is not a readiness report for a real character.

Run from the source checkout, pointing at the patched addon root:

```sh
POLESTAR_ADDON_DIR='/Applications/World of Warcraft/_forever_/Interface/AddOns' \
node --test tests/compatibility-port-043.test.js tests/dungeon-xp-routing.test.js \
  tests/dungeon-xp-forecast.test.js tests/dungeon-readiness.test.js \
  tests/alliance-dungeon-route.test.js tests/nearby-alliance.test.js \
  tests/sleeping-bag-route.test.js
```

The patch passed `git apply --check` against the saved original-file tree.
All installed and rollback-source hashes were rechecked after installation.

## Rollback

First use `/polestar dungeonxp undo` if you enabled omissions. Then run:

```sh
python3 /Users/pjtaggart/repos/polestar/data/local/mac-routing-0.4.3/restore.py
```

Reload afterward. The checksum-checked local rollback restores the original
0.4.3 files and preserves the Sleeping Bag helper, guides and WTF settings.
Added modules remain on disk but are unloaded by the restored XML. Keep
`data/local/mac-routing-0.4.3` until gameplay testing is complete. Do not use
the older 0.4.2.2 rollback on this installation.
