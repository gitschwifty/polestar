'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

const fixture = `
local ns, D = Polestar, Polestar.Dungeons
ns.Set("behavior.dungeons", "run")
local d = { key="deadmines", map=36, name="The Deadmines", kind="dungeon", minLevel=17,
  floor=18, maxLevel=24, quests={A=3,H=1}, entrance={map=1,x=90,y=1} }
local take, carried, locks = {}, {}, {}
D.Get = function(key) if key == d.key then return d end end
D.List = function() return {d} end
D.Quests = function() return {} end
D.BestAt = function() return 22 end
D.Attunements = function() return locks end
D.AttunementState = function(a) return a end
D.PickupPlan = function() return {take=take, carried=carried, later=0} end
ns.Lookup.PlayerInfo = function() return { code="A", faction="Alliance", level=18 } end
ns.Levels.Player = ns.Lookup.PlayerInfo
ns.PlayerPoint = function() return {map=1,x=0,y=1} end
ns.TravelCost = function(a,b) return math.abs(a.x-b.x) end
local function pickup(id,x)
 return {quest={id=id}, rec={id=id}, pre={}, giver={map=1,x=x,y=1}}
end
local function phase(level, target)
 local p = D.DeparturePlan(d.key, level, target)
 return p and {p.phase,p.take,p.carried,p.remote} or false
end
`;
function sample(script) {
	return runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], login: true, script: fixture + script }).emitted;
}

test('carried quests enable departure below best-at, with zero or remote remaining pickups', () => {
	const result = sample(`
emit(phase())
carried = {{id=1}}
emit(phase())
take = {pickup(2,800)}
emit(phase())
take[2] = pickup(3,60)
emit(phase())
take[2].pre = {{id=4}}
emit(phase())
take = {pickup(2,300)}
emit(phase(18, {map=1,x=450,y=1}))
`);
	assert.deepEqual(result, [false, ['ready',0,1,0], ['ready',0,1,1], ['prepare',1,1,1], ['ready',0,1,2], ['prepare',1,1,0]]);
});

test('respects dungeon access, bounds, metadata, faction and saved skip', () => {
	const result = sample(`
carried={{id=1}}
emit(phase(16))
emit(phase(25))
locks={{kind="key",need="each",done=false}}
emit(phase())
locks={}
d.entrance={}
emit(phase())
d.entrance={map=1,x=90,y=1}
ns.CharState().dungeons[d.map]=false
emit(phase())
ns.CharState().dungeons[d.map]=nil
emit(D.AutomaticDungeon({map=43,key="wailing-caverns"},"A"))
emit(D.AutomaticDungeon({map=43,key="wailing-caverns"},"H"))
emit(D.AutomaticDungeon({map=2999,key="ruins-of-lordaeron"},"A"))
emit(D.AutomaticDungeon({map=389,key="ragefire-chasm"},"A"))
ns.Lookup.PlayerInfo=function() return {code="H",level=18} end
emit(phase())
`);
	assert.deepEqual(result, [false,false,false,false,false,false,true,false,false,false]);
});

test('prepares nearby quests early but waits to recommend a distant departure', () => {
	const result = sample(`
carried={{id=1}}
d.entrance.x=900
emit(phase())
take={pickup(2,60)}
emit(phase())
take={}
d.entrance.x=90
ns.Set("behavior.dungeons","skip")
emit(phase())
ns.CharState().dungeons[d.map]=true
emit(phase())
d.quests=nil
emit(phase())
`);
	assert.deepEqual(result,[false,['prepare',1,1,0],false,['ready',0,1,0],false]);
});

test('readiness checks legal quest availability instead of the best-level offer heuristic', () => {
	const [result] = sample(`
local used
D.PickupPlan=function(key,offer)
 used=offer and true or false
 return {take={pickup(2,60)},carried={},later=0}
end
local ready=phase()
emit({phase=ready,offer=used})
`);
	assert.deepEqual(result,{phase:['prepare',1,0,0],offer:false});
});

test('preparation dismissal permits one ready card and an entrance-only guide preserves the outdoor tab', () => {
	const result = sample(`
local T = ns.UI.DungeonToast
take={pickup(2,60)}
local first=T.Candidates(nil,"route")[1]
local m=T.Model(first)
ns.Fire("HEADS_UP_HIDDEN",m)
emit(#T.Candidates(nil,"route"))
take,carried={},{{id=2}}
local nextCard=T.Candidates(nil,"route")[1]
emit(nextCard.phase)
ns.Fire("HEADS_UP_HIDDEN",T.Model(nextCard))
emit(#T.Candidates(nil,"route"))
local tabs={{guideId="outdoor"}}
ns.Engine.GetTabs=function() return tabs end
ns.Engine.OpenTab=function(id) tabs[#tabs+1]={guideId=id}; return #tabs end
ns.Codex.Load=function() return true end
local id=D.StartRun(d.key)
emit({id,tabs[1].guideId,tabs[2].guideId,ns.Guides.Get(id).steps[1].goals[1].t})
`);
	assert.deepEqual(result, [0,'ready',0,['lookup/run/deadmines','outdoor','lookup/run/deadmines','goto']]);
});

test('hand-in planning replaces a finished preparation or entrance tab and keeps the outdoor tab', () => {
	const result = sample(`
local E, LK = ns.Engine, ns.Lookup
local tabs
E.GetTabs=function() return tabs end
E.CloseTab=function(i) table.remove(tabs,i) end
E.MoveTab=function(from,to) table.insert(tabs,to,table.remove(tabs,from)) end
LK.Guide=function(kind,key)
 local id=LK.GuideId(kind,key)
 tabs[#tabs+1]={guideId=id}
 return id
end
for _,kind in ipairs({"pickup","prepare","run"}) do
 tabs={{guideId="outdoor"},{guideId=LK.GuideId(kind,d.key),complete=true}}
 local id=D.HandIn(d.key)
 emit({id,tabs[1].guideId,tabs[2].guideId,#tabs})
end
`);
	assert.deepEqual(result, Array.from({length:3}, () => ['lookup/handin/deadmines','outdoor','lookup/handin/deadmines',2]));
});

test('departure banner prepares or starts a run, and only its skip action skips', () => {
	const result = sample(`
local E, GF = ns.Engine, ns.UI.GuideFrame
local calls, phase = {}, "prepare"
GF.live=true
GF.View=function() return nil end
GF.Layout=function() end
E.GetGuide=function() return nil end
E.LostQuestion=function() return nil end
E.GroupQuestion=function() return nil end
E.DungeonQuestion=function() return nil end
E.DungeonRouteOn=function() return true end
E.DungeonRun=function() return {map=36,name=d.name} end
D.ForMap=function() return d.key end
D.DeparturePlan=function() return phase and {phase=phase,selected={[7]=true}} end
D.PrepareRun=function(key,ids) calls[#calls+1]={"prepare",key,ids[7]} end
D.ConfirmRun=function(key) calls[#calls+1]={"run",key} end
D.Open=function(key) calls[#calls+1]={"review",key} end
E.SkipDungeon=function(map) calls[#calls+1]={"skip",map}; return {"Kept quest"} end
GF.TakeBanner()
phase="ready"
GF.TakeBanner()
phase=nil
GF.TakeBanner()
GF.LaterBanner()
emit(calls)
emit(GF.notices.dungeonKept.titles)
`);
	assert.deepEqual(result, [[['prepare','deadmines',true],['run','deadmines'],['review','deadmines'],['skip',36]],['Kept quest']]);
});
