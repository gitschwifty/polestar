'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runAddon } = require('./helpers/lua');

const core = { name: 'Polestar', files: ['Core/Core.xml'] };
const pack = { name: 'Polestar_Guides', files: ['Pack.lua'] };
const world = `
local w = stub.world
w.race, w.faction, w.class, w.level = "Human", "Alliance", "WARRIOR", 25
w.addMap(1431, { name = "Duskwood", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
w.moveTo(1431, 40, 50)
`;

test('every shipped Alliance leveling source has a registered guide, including the race starts', () => {
	const root = path.resolve(__dirname, '../guides/forever/alliance');
	const ids = fs.readdirSync(root, { recursive: true })
		.filter(name => name.endsWith('.guide'))
		.map(name => /^guide (\S+)$/m.exec(fs.readFileSync(path.join(root, name), 'utf8'))[1])
		.sort();
	const [registered] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack, 'Polestar_Guides_Alliance'],
		script: `stub.login()
local ids = {}
for _, h in ipairs(Polestar.Guides.List()) do
	if h.id:match("^forever/alliance/") and h.category == "Leveling" then ids[#ids + 1] = h.id end
end
emit(ids)`,
	}).emitted;
	assert.equal(ids.length, 36);
	assert.deepEqual(registered.sort(), ids);
});

const fixture = `
local w, E = stub.world, Polestar.Engine
local function register(id, steps)
	assert(Polestar.RegisterGuide({ pack = "guides", id = id, title = id, faction = "Alliance",
		category = "Leveling", minLevel = 1, maxLevel = 60, zone = 1431, steps = steps }))
end
local home, source = "forever/alliance/test-home", "forever/alliance/test-duskwood"
local function work(q, lvl)
	return { t = "kill", quest = q, title = "Test quest", oi = 1, npc = 48, target = "Skeletal Warrior",
		count = 5, lvl = lvl, map = 1431, x = 46, y = 50 }
end
register(home, { { goals = { { t = "accept", quest = 100, title = "Home", map = 1431, x = 80, y = 50 } } } })
local restricted = work(202, 25)
restricted.group = { kind = "elite" }
local classOnly = work(203, 25)
classOnly.only = { classes = { "MAGE" } }
register(source, {
	{ goals = { { t = "accept", quest = 101, title = "Quest", map = 1431, x = 40, y = 50 } } },
	{ goals = { work(101, 27), work(101, 27), work(201, 28), restricted, classOnly } },
	{ only = { races = { "Dwarf" } }, goals = { work(204, 25) } },
	{ when = { { k = "level", op = ">=", n = 40 } }, goals = { work(205, 25) } },
})
stub.login()
E.SetGuide(home)
local function poll()
	for i = 1, 4 do
		stub.advance(0.6)
		E.WhileHereTick(Polestar.Compat.GetPlayerWorldPosition())
	end
	return E.GetWhileHereList()
end
`;

test('taking a Duskwood quest nearby offers its work, aims its own arrow and clears on completion', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack],
		script: fixture + `
local out = { before = #poll(), radius = Polestar.Get("behavior.whileHereRadius") }
for _, q in ipairs({101,201,202,203,204,205}) do w.accept(q, {5}) end
local rows = poll()
out.count = #rows
local row = assert(rows[1])
out.quest, out.left, out.source, out.subtitle = row.quest, row.left, row.sourceGuide, row.hereSub
out.aim = E.AimWhileHere()
local wp = E.GetWaypoint()
out.x, out.resolved, out.home = wp.x, E.AlongGoal(wp.stepIndex, wp.goalIndex).quest, E.GetGuide().id
w.finish(101)
out.after = #poll()
out.back = E.GetWaypoint().x
Polestar.Set("behavior.whileHereMobLevels", 3)
rows = poll()
out.harder = #rows == 1 and rows[1].quest
emit(out)`,
	}).emitted;
	assert.deepEqual(result, {
		before: 0, radius: 300, count: 1, quest: 101, left: 5, source: 'forever/alliance/test-duskwood',
		subtitle: 'forever/alliance/test-duskwood, step 2', aim: true, x: 46, resolved: 101,
		home: 'forever/alliance/test-home', after: 0, back: 80, harder: 201,
	});
});

test('Horde retains its normal camp and range defaults', () => {
	const [defaults] = runAddon({
		stubs: ['stub_world.lua'], before: world + '\nstub.world.race, stub.world.faction = "Orc", "Horde"',
		addons: [core], login: true,
		script: 'emit({ Polestar.Get("behavior.whileHereRadius"), Polestar.Get("behavior.whileHereMobLevels") })',
	}).emitted;
	assert.deepEqual(defaults, [180, 1]);
});

test('a guide registered after login supplies newly known work for a quest already held', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack],
		script: fixture + `
w.accept(301, {5})
local before = #poll()
register("forever/alliance/test-late", { { goals = { work(301, 25) } } })
local row = poll()[1]
emit({ before = before, quest = row and row.quest, step = row and row.sourceStep })`,
	}).emitted;
	assert.deepEqual(result, { before: 0, quest: 301, step: 1 });
});

test('the shipped Night Watch objective is aimable from another guide at the Duskwood camp', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [core, { name: 'Polestar_Guides', files: ['Pack.lua', 'MapFrames.lua'] }, 'Polestar_Guides_Alliance'],
		script: `
local w, E = stub.world, Polestar.Engine
w.addMap(1431, Polestar.MapFrames.era[1431])
local home = "forever/alliance/test-north-road"
assert(Polestar.RegisterGuide({ pack = "guides", id = home, title = "North Road", faction = "Alliance",
	category = "Leveling", minLevel = 1, maxLevel = 60, zone = 1431,
	steps = { { goals = { { t = "accept", quest = 100, title = "Home", map = 1431, x = 80, y = 50 } } } } }))
stub.login()
E.SetGuide(home)
w.moveTo(1431, 80.76, 58.97)
w.accept(57, { { required = 15, fulfilled = 15 }, { required = 15, fulfilled = 2 } }, "The Night Watch")
for i = 1, 4 do
	stub.advance(0.6)
	E.WhileHereTick(Polestar.Compat.GetPlayerWorldPosition())
end
local result = {}
for i, row in ipairs(E.GetWhileHereList()) do
	if row.quest == 57 then
		result.source, result.left, result.oi = row.sourceGuide, row.left, row.oi
		result.aimed = E.AimWhileHere(i)
		local wp = E.GetWaypoint()
		local campX = 0
		for _, step in ipairs(Polestar.Guides.Get(row.sourceGuide).steps) do
			for _, goal in ipairs(step.goals) do
				if goal.quest == 57 and goal.oi == 2 then
					for _, spot in ipairs(goal.spots or {}) do campX = math.max(campX, spot.x or 0) end
				end
			end
		end
		result.matchesCamp, result.home = campX > 75 and math.abs(wp.x - campX) < 0.001, E.GetGuide().id
	end
end
emit(result)`,
	}).emitted;
	assert.deepEqual(result, {
		source: 'forever/alliance/05-duskwood', left: 13, oi: 2, aimed: true,
		matchesCamp: true, home: 'forever/alliance/test-north-road',
	});
});

test('skips in the source guide and a local dismissal cover both copies of a nearby objective', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack],
		script: fixture + `
local state = Polestar.CharState()
state.skipped[source] = { [2] = true }
w.accept(101, {5})
local out = { skipped = #poll() }
state.skipped[source] = { ["2:1"] = true }
state.manual[source] = { ["2:2"] = true }
w.progress(101, 1, 1)
out.marked = #poll()
state.skipped[source], state.manual[source] = nil, nil
w.progress(101, 1, 2)
out.open = #poll()
E.SkipQuest(101, true)
out.questSkipped = #poll()
E.SkipQuest(101, false)
out.resumed = #poll()
out.dismissed = E.DismissWhileHere()
out.muted = #poll()
emit(out)`,
	}).emitted;
	assert.deepEqual(result, { skipped: 0, marked: 0, open: 1, questSkipped: 0, resumed: 1, dismissed: true, muted: 0 });
});

test('crossing between overlapping map frames selects only the camps on the current map', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack],
		script: fixture + `
w.addMap(1432, { name = "Other zone", c = 0, left = 1500, right = -1500, top = 500, bottom = -1500 })
local other = work(302, 25)
other.map = 1432
register("forever/alliance/test-two-maps", { { goals = { work(301, 25), other } } })
w.accept(301, {5})
w.accept(302, {5})
local function only()
	local rows = poll()
	return #rows == 1 and rows[1].quest or 0
end
local first = only()
w.moveTo(1432, 40, 50)
w.setZone("Other zone")
emit({first, only()})`,
	}).emitted;
	assert.deepEqual(result, [301, 302]);
});

test('external NPC pickups require database eligibility, source prerequisites and an unskipped chain', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Quests/QuestDB.lua'] }, pack],
		script: fixture + `
local Q = Polestar.QuestDB
Polestar.Set("behavior.whileHereCrossPickups", "all")
Q.SetMeta({})
local function pickup(q)
	return { t = "accept", quest = q, title = "Test pickup", npc = 700, map = 1431, x = 40, y = 50 }
end
local rows, goals = {}, {}
for q = 401, 406 do
	local a = pickup(q)
	if q == 402 then a.preAll = {900} end
	if q == 403 then a.only = {classes = {"MAGE"}} end
	if q == 404 then a.limit = 60 end
	goals[#goals + 1] = a
	if q ~= 405 then rows[#rows + 1] = q .. string.char(9) .. "'Test;25;20" end
end
Q.AddChunk("quests", 401, 406, string.char(10) .. table.concat(rows, string.char(10)) .. string.char(10))
Polestar.CharState().feedSkips = { [406] = true }
register("forever/alliance/test-pickups", { { goals = goals } })
stub.fire("QUEST_LOG_UPDATE")
local found = poll()
local out = {count = #found, q = found[1] and found[1].quest, kind = found[1] and found[1].here}
Polestar.Compat.GetNpcID = function(unit) if unit == "npc" then return 700 end end
out.wanted = E.WantsQuest("accept",401)
w.accept(401, {1})
out.after = #poll()
emit(out)`,
	}).emitted;
	assert.deepEqual(result, { count: 1, q: 401, kind: 'take', wanted: true, after: 0 });
});

test('movement reuses the guide index instead of enumerating every guide again', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world, addons: [core, pack],
		script: fixture + `
w.accept(101,{5})
poll()
local original,calls=Polestar.Guides.List,0
Polestar.Guides.List=function(...) calls=calls+1; return original(...) end
for i=1,20 do w.moveTo(1431,40+i/100,50); poll() end
emit({calls,#E.GetWhileHereList()})`,
	}).emitted;
	assert.deepEqual(result,[0,1]);
});

test('cross-guide pickups default to useful route or dungeon prerequisites, with all and off choices', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Quests/QuestDB.lua'] }, pack],
		script: fixture + `
local Q=Polestar.QuestDB
Q.SetMeta({})
local rows,goals={},{}
for q=401,407 do
	rows[#rows+1]=q..string.char(9).."'Pickup;22;1"
	goals[#goals+1]={t="accept",quest=q,title="Pickup "..q,qlvl=22,npc=700,map=1431,x=40,y=50}
end
for q=501,505 do rows[#rows+1]=q..string.char(9).."'Target;25;1" end
Q.AddChunk("quests",401,505,string.char(10)..table.concat(rows,string.char(10))..string.char(10))
register("forever/alliance/test-extra-pickups",{{goals=goals}})
register("forever/alliance/test-relevant-route",{
	{goals={{t="accept",quest=100,title="Home",map=1431,x=80,y=50}}},
	{goals={{t="accept",quest=501,title="Useful target",qlvl=25,pre={401}}}},
	{goals={{t="accept",quest=502,title="Outleveled target",qlvl=10,pre={403}}}},
	{goals={{t="accept",quest=503,title="Mage target",qlvl=25,pre={404},only={classes={"MAGE"}}}}},
	{goals={{t="accept",quest=504,title="Skipped target",qlvl=25,pre={405}}}},
	{only={races={"Dwarf"}},goals={{t="accept",quest=505,title="Dwarf target",qlvl=25,pre={406}}}},
})
Polestar.CharState().skippedQuests={[504]=true}
E.SetGuide("forever/alliance/test-relevant-route")
stub.fire("QUEST_LOG_UPDATE")
local out={mode=Polestar.Get("behavior.whileHereCrossPickups")}
local function ids() local r={};for _,row in ipairs(poll()) do r[#r+1]=row.quest end;table.sort(r);return r end
out.route=ids()
Polestar.RegisterDefaults("dungeons",{enabled=true,routePreparation=true})
Polestar.Dungeons={Meta=function() return {} end,IsEnabled=function() return true end,
	List=function() return {{key="fixture",kind="dungeon",map=47,minLevel=20,maxLevel=30}} end,
	Quests=function() return {{id=601,level=27,chain={407}}} end}
stub.fire("CODEX_LOADED");stub.fire("QUEST_LOG_UPDATE")
out.dungeon=ids()
E.ChooseDungeon(47,false);out.declined=ids()
E.ChooseDungeon(47,true)
Polestar.Dungeons.QuestFor=function() return nil,"class" end
stub.fire("QUEST_LOG_UPDATE");out.wrongClass=ids()
Polestar.Dungeons.QuestFor=nil;stub.fire("QUEST_LOG_UPDATE")
w.accept(501,{1});w.finish(501);w.turnIn(501);out.completed=ids()
Polestar.Set("behavior.whileHereCrossPickups","off");ids()
Polestar.Set("behavior.whileHereCrossPickups","all");out.all=ids()
w.accept(101,{5})
Polestar.Set("behavior.whileHereCrossPickups","off");out.off=ids()
emit(out)`,
	}).emitted;
	assert.deepEqual(result,{mode:'chains',route:[401],dungeon:[401,407],declined:[401],wrongClass:[401],completed:[407],all:[401,402],off:[101]});
});

test('a known multi-hop prerequisite can be grey, while missing chain links prove nothing', () => {
	const [result] = runAddon({
		stubs:['stub_world.lua'],before:world,
		addons:[{name:'Polestar',files:['Core/Core.xml','Quests/QuestDB.lua']},pack],
		script:fixture+`
local Q=Polestar.QuestDB
Q.SetMeta({})
local fields={};for i=1,20 do fields[i]="" end
fields[1],fields[2],fields[3],fields[10]="'Middle",23,1,449
Q.AddChunk("quests",448,550,string.char(10).."448"..string.char(9)..table.concat(fields,";")..string.char(10)..
	"449"..string.char(9).."'Old prerequisite;10;1"..string.char(10)..
	"450"..string.char(9).."'Unproven pickup;10;1"..string.char(10)..
	"549"..string.char(9).."'Useful target;25;1"..string.char(10)..
	"550"..string.char(9).."'Unknown middle target;25;1"..string.char(10))
register("forever/alliance/test-chain-route",{
	{goals={{t="accept",quest=100,title="Home",map=1431,x=80,y=50}}},
	{goals={{t="accept",quest=549,title="Useful target",qlvl=25,pre={448}}}},
	{goals={{t="accept",quest=550,title="Unknown middle",qlvl=25,pre={999}}}},
})
register("forever/alliance/test-old-pickups",{{goals={
	{t="accept",quest=449,title="Old prerequisite",qlvl=10,npc=700,map=1431,x=40,y=50},
	{t="accept",quest=450,title="Unproven pickup",qlvl=10,npc=700,map=1431,x=40,y=50},
}}})
E.SetGuide("forever/alliance/test-chain-route");stub.fire("QUEST_LOG_UPDATE")
local rows=poll();emit({count=#rows,quest=rows[1] and rows[1].quest})`,
	}).emitted;
	assert.deepEqual(result,{count:1,quest:449});
});

test('dependency walks are reused on progress and rebuilt for changed route eligibility', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Quests/QuestDB.lua'] }, pack],
		script: fixture + `
local Q=Polestar.QuestDB
Q.SetMeta({})
local fields={};for i=1,20 do fields[i]="" end
fields[1],fields[2],fields[3],fields[10]="'Middle",23,1,449
Q.AddChunk("quests",448,549,string.char(10).."448"..string.char(9)..table.concat(fields,";")..string.char(10)..
	"449"..string.char(9).."'Old;10;1"..string.char(10).."549"..string.char(9).."'Target;25;1"..string.char(10))
register("forever/alliance/test-cache-route",{
	{goals={{t="accept",quest=100,title="Home",map=1431,x=80,y=50}}},
	{goals={{t="accept",quest=549,title="Target",qlvl=25,pre={448}}}},
})
register("forever/alliance/test-cache-pickup",{{goals={{t="accept",quest=449,title="Old",qlvl=10,npc=700,map=1431,x=40,y=50}}}})
E.SetGuide("forever/alliance/test-cache-route")
local each, walks=Q.Each,0
local marker=Q.QuestRecord(448)[Q.F.PRE]
Q.Each=function(value) if value==marker then walks=walks+1 end;return each(value) end
stub.fire("QUEST_LOG_UPDATE");local first=poll();local cold=walks
w.accept(101,{5});poll();local afterAccept=walks
w.progress(101,1,1);poll();local afterProgress=walks
E.SkipQuest(549,true);local skipped=poll();local afterSkip=walks
local skippedPickup=0;for _,row in ipairs(skipped) do if row.quest==449 then skippedPickup=skippedPickup+1 end end
E.SkipQuest(549,false);local restored=poll();local afterRestore=walks
local list,calls=Polestar.Guides.List,0
Polestar.Guides.List=function(...) calls=calls+1;return list(...) end
Polestar.RegisterDefaults("dungeons",{enabled=true,routePreparation=true})
E.ChooseDungeon(47,false);poll()
emit({cold=cold>0,first=first[1] and first[1].quest,progressReused=afterProgress==afterAccept,
	skipped=skippedPickup,skipChanged=afterSkip==afterProgress,restored=restored[1] and restored[1].quest,
	restoredWalked=afterRestore>afterSkip,geometryCalls=calls})`,
	}).emitted;
	assert.deepEqual(result, { cold: true, first: 449, progressReused: true, skipped: 0,
		skipChanged: true, restored: 449, restoredWalked: true, geometryCalls: 0 });
});

test('dungeon dependency summaries decode once per revision without loading or localizing pages', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Dungeons/Dungeons.lua'] }],
		script: `
stub.login()
local D=Polestar.Dungeons
local loads=0
Polestar.Codex={Load=function() loads=loads+1;return false end}
local empty=#D.DependencyQuests("one","A")
D.Register("meta",{})
local source="return {quests={{id=1,faction='A',classes={'MAGE'},chain={9}},{id=2,faction='H'}}}"
D.Register("dungeon",{one={}},{one=source})
local original,decodes=loadstring,0
loadstring=function(...) decodes=decodes+1;return original(...) end
local a=D.DependencyQuests("one","A");local h=D.DependencyQuests("one","H");local warm=decodes
D.Register("dungeon",{one={}},{one=source})
local b=D.DependencyQuests("one","A")
loadstring=original
emit({empty=empty,loads=loads,warm=warm,cold=decodes,id=a[1].id,horde=h[1].id,chain=a[1].chain[1],class=a[1].classes[1],again=b[1].id})`,
	}).emitted;
	assert.deepEqual(result, { empty: 0, loads: 0, warm: 1, cold: 2, id: 1, horde: 2, chain: 9, class: 'MAGE', again: 1 });
});

test('skill predicates, manual marks and reloaded prerequisite links refresh useful pickups', () => {
	const [result] = runAddon({
		stubs: ['stub_world.lua'], before: world,
		addons: [{ name: 'Polestar', files: ['Core/Core.xml', 'Quests/QuestDB.lua'] }, pack],
		script: fixture + `
local Q=Polestar.QuestDB
Q.SetMeta({})
local f={};for i=1,20 do f[i]="" end
f[1],f[2],f[3],f[10]="'Middle",23,1,449
Q.AddChunk("quests",448,549,string.char(10).."448"..string.char(9)..table.concat(f,";")..string.char(10)..
	"449"..string.char(9).."'First;10;1"..string.char(10).."450"..string.char(9).."'Second;10;1"..string.char(10)..
	"549"..string.char(9).."'Target;25;1"..string.char(10))
local route="forever/alliance/test-live-cache"
register(route,{
	{goals={{t="accept",quest=100,title="Home",map=1431,x=80,y=50}}},
	{when={{k="skill",name="Alchemy",skillLine=171,n=50}},goals={{t="accept",quest=549,title="Target",qlvl=25,pre={448}}}},
})
local function pickup(q) return {t="accept",quest=q,title="Pickup",qlvl=10,npc=700,map=1431,x=40,y=50} end
register("forever/alliance/test-live-pickups",{{goals={pickup(449),pickup(450)}}})
E.SetGuide(route);stub.fire("QUEST_LOG_UPDATE")
local function id() local r=poll();return r[1] and r[1].quest or 0 end
local before=id();w.learnSkill(171,"Alchemy",50);local skilled=id()
Polestar.CharState().manual[route]={ ["2:1"]=true };stub.fire("QUEST_LOG_UPDATE");local marked=id()
Polestar.CharState().manual[route]=nil;stub.fire("QUEST_LOG_UPDATE");local restored=id()
local record=Q.QuestRecord(448);local replacement={};for k,v in pairs(record) do replacement[k]=v end
replacement[Q.F.PRE]=450
local original=Q.QuestRecord
Q.QuestRecord=function(q) if q==448 then return replacement end;return original(q) end
Polestar.Fire("QUESTDB_LOADED");local reloaded=id()
emit({before=before,skilled=skilled,marked=marked,restored=restored,reloaded=reloaded})`,
	}).emitted;
	assert.deepEqual(result, { before: 0, skilled: 449, marked: 0, restored: 449, reloaded: 450 });
});
