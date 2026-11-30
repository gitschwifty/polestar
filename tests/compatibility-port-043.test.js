'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {runAddon}=require('./helpers/lua');
const root=process.env.POLESTAR_ADDON_DIR;
const enabled=root && /## Version: 0\.4\.3(?:\.1)?\s/.test(fs.readFileSync(path.join(root,'Polestar/Polestar.toc'),'utf8'));
const options={skip:enabled?false:'Set POLESTAR_ADDON_DIR to a Polestar 0.4.3 or 0.4.3.1 port candidate'};
function sample(script,extra=[]){return runAddon({stubs:['stub_world.lua'],addons:['Polestar',...extra],login:true,script}).emitted;}
test('0.4.3 recorded entry levels do not block ready departures; WC needs explicit opt-in',options,()=>{
 const result=sample(`
local ns,D=Polestar,Polestar.Dungeons
local d={key="deadmines",map=36,name="Deadmines",kind="dungeon",minLevel=17,floor=20.3,maxLevel=26,quests={A=2},entrance={map=1436,x=45,y=50}}
D.Get=function() return d end
D.PickupPlan=function() return {take={},carried={{id=900}},later=0} end
D.Attunements=function() return {} end
D.BestAt=function() return 22 end
ns.Lookup.PlayerInfo=function() return {code="A",level=18,faction="Alliance"} end
ns.Compat.InCombat=function() return false end
ns.Compat.IsInInstance=function() return false end
ns.Compat.IsQuestReadyForTurnIn=function() return false end
ns.Compat.IsQuestFailed=function() return false end
ns.PlayerPoint=function() return {map=1436,x=44,y=50} end
ns.TravelCost=function() return 30 end
ns.Set("behavior.dungeons","prepare")
emit(D.DeparturePlan("deadmines").phase)
emit(D.DeparturePlan("deadmines",16)==nil)
ns.Codex.Load=function() return true end
local guide=D.StartRun("deadmines");emit(type(guide)=="string")
local wc={key="wailing-caverns",map=43};emit(D.AutomaticDungeon(wc,"A"))
ns.CharState().dungeons[43]=true;emit(D.AutomaticDungeon(wc,"A"))
ns.CharState().dungeons[43]=false;emit(D.AutomaticDungeon(wc,"A"))
emit(D.AutomaticDungeon({key="ruins-of-lordaeron",map=2999},"A"))
d.minLevel=nil;emit(D.StartRun('deadmines')==nil)
`);
 assert.deepEqual(result,['ready',true,true,false,true,false,false,true]);
});
test('0.4.3 options retain the native section toggle and register preparation controls',options,()=>{
 const result=sample(`emit(Polestar.Get("dungeons.enabled"));emit(Polestar.Get("dungeons.routePreparation"));emit(type(Polestar.DungeonXP.Plan))`,['Polestar_Options']);
 assert.deepEqual(result,[true,true,'function']);
});
test('Sleeping Bag final reward cannot become filler even in a leveling-guide copy',options,()=>{
 const result=sample(`
local ns,w=Polestar,stub.world;w.level=20
local Q,CX=ns.QuestDB,ns.Codex
Q.IsLoaded=function() return true end;CX.IsLoaded=function() return true end
Q.GetQuest=function(q) return {id=q,level=20,pre={},preAll={},classes=0} end
Q.FollowUps=function() return {} end;CX.FollowUps=function() return {} end
CX.Quest=function(q) return {id=q,level=20,xp=100,pre={},preAny={}} end
CX.Npc=function() return {level=20,elite=false} end
ns.Dungeons.List=function() return {} end
ns.RegisterPack({id="guides",addon="Polestar_Guides",title="Guides",version="1",format=1,license="MIT",author="Test"})
local steps={}
for _,q in ipairs({101,79976}) do
 steps[#steps+1]={goals={{t="accept",quest=q,title="Test",minLevel=1,map=1436,x=40,y=50}}}
 steps[#steps+1]={goals={{t="kill",quest=q,npc=q,target="Test mob",oi=1,count=1,lvl=20,map=1436,x=40,y=50}}}
 steps[#steps+1]={goals={{t="turnin",quest=q,title="Test",map=1436,x=40,y=50}}}
end
assert(ns.RegisterGuide({pack="guides",id="forever/alliance/port-protection",category="Leveling",title="Test",faction="Alliance",minLevel=1,maxLevel=60,zone=1436,steps=steps}))
local ids={};for _,q in ipairs(ns.DungeonXP.Plan(100000).quests) do ids[#ids+1]=q.id end;emit(ids)
`);
 assert.deepEqual(result,[[101]]);
});
