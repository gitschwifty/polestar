# Polestar 0.4.3.1 local port

This patch restores the Alliance nearby-routing, dungeon preparation and
XP tracking changes from the 0.4.3 port, plus the Sleeping Bag stage helper.
It retains 0.4.3.1's direct hand-in and travel-stop fixes. Ordinary dungeon
pickup guides keep 0.4.3.1's carried-quest fetch objectives. A convenience
pickup guide filters both new pickups and fetch objectives to selected quests.

The patch is relative to the 0.4.3.1 `Interface/AddOns` directory. Check the
original hashes in `manifest.json` before applying it to another copy.
Release TOCs, compiled guides, databases, and WTF files are outside the patch.

## Apply on Windows

Close WoW and start with the official Polestar 0.4.3.1 addon files. In
PowerShell, from the Polestar Git checkout, set `$addons` to your
actual WoW: Forever AddOns folder:

```powershell
$addons = 'C:\World of Warcraft\_forever_\Interface\AddOns'
$patch = (Resolve-Path 'compatibility/polestar-0.4.3.1/port.patch').Path
git -C $addons apply --check $patch
if ($LASTEXITCODE -ne 0) { throw 'The patch does not match these addon files.' }
git -C $addons apply $patch
if ($LASTEXITCODE -ne 0) { throw 'The patch could not be applied.' }
```

Start WoW again after applying. An addon update can replace these files.
Use the patch only with its matching release.

## Existing Mac backup

The Mac backup is in `data/local/mac-routing-0.4.3.1`. To roll back this port,
run `/polestar dungeonxp undo` first if you enabled omissions. Then run
`python3 data/local/mac-routing-0.4.3.1/apply.py restore` from the checkout and
reload. New Lua modules remain on disk and the restored XML leaves them
unloaded. Use this backup for 0.4.3.1.
