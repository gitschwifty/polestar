# Polestar 0.4.4 Alliance routing patch

This patch applies the fork's Alliance nearby quest suggestions, dungeon
preparation and departures, dungeon XP tracking, and Sleeping Bag stages
to the official Polestar 0.4.4 addon. It retains 0.4.4's dungeon pickup
routes and XP display. The upstream release number and SavedVariables
stay as shipped.

Use the matching official `Polestar-0.4.4.zip`.
[Download the official release](https://github.com/fitzforge/polestar/releases/tag/v0.4.4)

## Apply on Windows

1. Close WoW. Install the official 0.4.4 addon files into WoW: Forever.
2. In PowerShell, from this Polestar Git checkout, set `$addons` to
   your actual AddOns folder and run:

   ```powershell
   $addons = 'C:\World of Warcraft\_forever_\Interface\AddOns'
   $patch = (Resolve-Path 'compatibility/polestar-0.4.4/port.patch').Path
   git -C $addons apply --check $patch
   if ($LASTEXITCODE -ne 0) { throw 'The patch does not match these addon files.' }
   git -C $addons apply $patch
   if ($LASTEXITCODE -ne 0) { throw 'The patch could not be applied.' }
   ```

3. Start WoW again. The release still reports version 0.4.4.

An addon updater can replace patched files. Use this patch only with
0.4.4. [Use the separate patch for 0.4.3.1](../polestar-0.4.3.1/README.md).

## Verify or undo

The [manifest](manifest.json) lists the official ZIP's SHA-256, the
original and patched file hashes, and the preserved TOCs. The bundle
was checked against the downloaded official ZIP. The two Stratholme
giver-grouping test failures also occur with the unpatched ZIP. The
bundle contains runtime
addon changes. The Zimmix pickup-order override remains in the fork's
Forge route data and takes effect with regenerated guides.

If you used dungeon XP to omit quests, run `/polestar dungeonxp undo`
before removing the patch. Close WoW, then run
`git -C $addons apply --reverse --check $patch`. If the check passes,
run `git -C $addons apply --reverse $patch` and start WoW.
