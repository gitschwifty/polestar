'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK } = require('./helpers/packs');

// Varied cases: missing data, either prerequisite direction, dungeon chains,
// shared kills, collection chance, partial objectives, multiple XP events,
// level boundaries, reload baseline, another instance, rejected tab creation.
const fixture = `
local ns,w=Polestar,stub.world
local X,D,E,Q,CX=ns.DungeonXP,ns.Dungeons,ns.Engine,ns.QuestDB,ns.Codex
w.level,w.xp,w.xpMax=20,0,ns.Levels.LEVEL_XP[20]
w.addMap(1436,{name="Westfall",c=0,left=1500,right=-1500,top=500,bottom=-1500})
w.moveTo(1436,50,50)
${TEST_PACK}
ns.RegisterPack({id="guides",addon="Polestar_Guides",title="Guides",version="1",format=1,license="MIT",author="Test"})
local records,details,follows,chances={}, {}, {}, {}
Q.IsLoaded=function() return true end
Q.GetQuest=function(q) return records[q] end
Q.FollowUps=function(q) return follows[q] end
Q.GetDropChance=function(item,id) return chances[item] end
CX.IsLoaded=function() return true end
CX.Quest=function(q) return details[q] end
CX.FollowUps=function() return {} end
CX.Npc=function(id) return {level=20,elite=false} end
local function add(q,kind,extra)
 records[q]={id=q,title="Quest "..q,level=20,pre={},preAll={},classes=0}
 details[q]={id=q,level=20,xp=100,pre={},preAny={}}
 local work={t=kind or "kill",quest=q,oi=1,npc=10000+q,target="Mob",count=1,lvl=20,map=1436,x=80,y=50}
 if kind=="collect" then
  work.item,work.itemName,work.fromKind,work.fromId=q,"Item","npc",10000+q
  work.npc=nil
 end
 if extra then for k,v in pairs(extra) do work[k]=v end end
 return {
  {goals={{t="accept",quest=q,title="Quest "..q,map=1436,x=40,y=50}}},
  {goals={work}},
  {goals={{t="turnin",quest=q,title="Quest "..q,map=1436,x=40,y=50}}}
 }
end
local function guide(id,steps)
 assert(ns.RegisterGuide({id=id,pack="guides",title=id,faction="Alliance",category="Leveling",minLevel=1,maxLevel=60,zone=1436,steps=steps}))
end
local home="forever/alliance/test-xp"
guide(home,add(101))
local dungeon={key="test",name="Test dungeon",map=36,kind="dungeon",players=5,minLevel=18,maxLevel=24,entrance={map=1436,x=45,y=50}}
local quests={{id=900,level=20,rewards={xp=1000},chain={901}}}
D.Get=function(key) if key=="test" then return dungeon end end
D.List=function() return {dungeon} end
D.Quests=function() return quests end
D.Quest=function(key,q) for _,v in ipairs(quests) do if v.id==q then return v end end end
D.Bosses=function() return {} end
ns.Compat.GetInstanceMapID=function() return w.instanceMap end
stub.login()
E.SetGuide(home)
stub.fire("QUEST_LOG_UPDATE")
stub.advance(0.6)
local function ids(plan)
 local out={}
 for _,q in ipairs(plan.quests) do out[#out+1]=q.id end
 return out
end
local function enter(map)
 w.inInstance,w.instanceMap=true,map or 36
 stub.fire("ZONE_CHANGED_NEW_AREA")
end
local function leave()
 w.inInstance=false
 stub.fire("ZONE_CHANGED_NEW_AREA")
 stub.advance(0.6)
end
`;
function sample(script) {
 return runAddon({stubs:['stub_world.lua'],addons:['Polestar'],script:fixture+script}).emitted;
}

test('chooses documented low-drop collections before kill quests; charges quest and remaining kill XP',()=>{
 const result=sample(`
guide("forever/alliance/collection",add(102,"collect"))
chances[102]=20
guide("forever/alliance/unknown-drop",add(103,"collect"))
guide("forever/alliance/almost",add(104,"collect",{count=10}))
chances[104]=10
w.onQuest(104,{{required=10,fulfilled=9}})
local p=X.Plan(1100)
emit({ids(p),p.xp,p.quests[1].cost})
`);
 assert.deepEqual(result,[[[102,101],1070,825]]);
});

test('protects both ends of chains, dungeon quests, class work, pins, unknown records and shared kills',()=>{
 const [result]=sample(`
for q=102,110 do guide("forever/alliance/q"..q,add(q)) end
records[102].pre={1}
follows[103]={555}
quests[#quests+1]={id=104,chain={105}}
records[106].classes=1
ns.CharState().pinnedQuests[107]=true
records[108]=nil
guide("forever/alliance/shared",add(111,nil,{npc=10109}))
guide("forever/alliance/conditional",{{when={{k="onquest",q={110}}},goals={{t="accept",quest=112,title="Dependent"}}}})
emit(ids(X.Plan(100000)))
`);
 assert.deepEqual(result,[101]);
});

test('forecast confirmation does not remove anything; actual instance XP funds omissions outside with undo',()=>{
 const result=sample(`
w.onQuest(900,{1})
assert(D.ConfirmRun("test"))
local popup=stub.popups[#stub.popups]
emit({count=#X.Plan(0).quests,active=ns.CharState().dungeonXP.active~=nil,normal=popup.args[3].mode})
assert(StaticPopupDialogs[popup.which].button2=="No")
D.StartRun=function() return "lookup/run/test" end
StaticPopupDialogs[popup.which].OnAccept(nil,popup.args[3])
emit(E.IsQuestSkipped(101))
enter()
w.setXP(300)
emit(E.IsQuestSkipped(101))
leave()
emit({E.IsQuestSkipped(101),ns.CharState().dungeonXP.earned,E.GetLiveStep() or 0})
X.Undo(); stub.advance(0.6)
emit({E.IsQuestSkipped(101),E.GetLiveStep(),ns.CharState().dungeonXP.enabled})
`);
 assert.deepEqual(result,[{count:0,active:false,normal:'normal'},false,false,[true,300,0],[false,1,false]]);
});

test('records hand-ins once, ignores unrelated outdoor XP, and counts in-instance turn-ins only through XP updates',()=>{
 const result=sample(`
w.onQuest(900,{1}); X.Begin("test","boosted")
w.setXP(20)
enter()
w.setXP(120)
w.turnIn(900,80)
w.setXP(200)
leave()
emit(ns.CharState().dungeonXP.earned)
quests[#quests+1]={id=902,level=20,rewards={xp=75}}
w.onQuest(902,{1}); X.Begin("test","boosted")
w.turnIn(902,75); w.setXP(275)
stub.fire("QUEST_TURNED_IN",902,75)
w.setXP(3000)
emit(ns.CharState().dungeonXP.earned)
`);
 assert.deepEqual(result,[180,255]);
});

test('level boundaries, partial runs, another instance and restored quests do not overdraw the XP budget',()=>{
 const result=sample(`
X.Begin("test")
w.xp=w.xpMax-50
enter()
w.level,w.xp,w.xpMax=21,25,ns.Levels.LEVEL_XP[21]
stub.fire("PLAYER_XP_UPDATE","player")
emit(ns.CharState().dungeonXP.earned)
leave()
enter(99); w.setXP(1000); leave()
emit(ns.CharState().dungeonXP.earned)
enter(); w.setXP(1300); leave()
emit({ns.CharState().dungeonXP.earned,E.IsQuestSkipped(101)})
E.SkipQuest(101,false)
X.Reconcile()
emit({E.IsQuestSkipped(101),ns.CharState().dungeonXP.keep[101]})
`);
 assert.deepEqual(result,[75,75,[375,true],[false,true]]);
});

test('two consecutive dungeon outings preserve earned credit and outstanding hand-ins from both runs',()=>{
 const result=sample(`
local firstGet,firstQuests=D.Get,D.Quests
local second={key="second",name="Second test dungeon",map=43,kind="dungeon",players=5,minLevel=18,maxLevel=24,entrance={map=1436,x=45,y=50}}
local secondQuest={id=902,level=20,rewards={xp=700}}
D.Get=function(key) return key=="second" and second or firstGet(key) end
D.Quests=function(key) return key=="second" and {secondQuest} or firstQuests(key) end
w.onQuest(900,{1});assert(X.Begin("test","normal"))
enter(36);w.setXP(300);leave()
w.onQuest(902,{1});assert(X.Begin("second","normal"))
emit({ns.CharState().dungeonXP.earned,ns.CharState().dungeonXP.quests[900],ns.CharState().dungeonXP.quests[902]})
enter(43);w.setXP(500);leave()
w.turnIn(900,1000);w.setXP(1500)
w.turnIn(902,700);w.setXP(2200)
stub.fire("QUEST_TURNED_IN",900,1000);stub.fire("QUEST_TURNED_IN",902,700)
emit({ns.CharState().dungeonXP.earned,ns.CharState().dungeonXP.active.key})
X.Undo();emit({ns.CharState().dungeonXP.enabled,E.IsQuestSkipped(101)})
`);
 assert.deepEqual(result,[[300,true,true],[2200,'second'],[false,false]]);
});

test('explicit start command previews a carried-quest outing and requires Yes before tracking',()=>{
 const result=sample(`
w.onQuest(900,{1})
ns.RunCommand("dungeonxp start test")
local popup=stub.popups[#stub.popups]
emit({popup.args[3].key,ns.CharState().dungeonXP.active==nil,E.IsQuestSkipped(101)})
D.StartRun=function() return "lookup/run/test" end
StaticPopupDialogs[popup.which].OnAccept(nil,popup.args[3])
emit({ns.CharState().dungeonXP.active.key,ns.CharState().dungeonXP.earned,E.IsQuestSkipped(101)})
D.Find=function() return nil end
local count=#stub.popups
ns.RunCommand("dungeonxp start missing-dungeon")
ns.RunCommand("dungeonxp start")
emit(#stub.popups==count)
`);
 assert.deepEqual(result,[['test',true,false],['test',0,false],true]);
});

test('missing dependency data leaves quests in place, and boosted toggle still requires Yes',()=>{
 const result=sample(`
Q.IsLoaded=function() return false end
emit({#X.Plan(99999).quests,X.Plan(99999).missing})
assert(D.ConfirmRun("test"))
local p=stub.popups[#stub.popups]
StaticPopupDialogs[p.which].OnAlt(nil,p.args[3])
stub.advance(0.1)
emit({stub.popups[#stub.popups].args[3].mode,ns.CharState().dungeonXP.active~=nil})
`);
 assert.deepEqual(result,[[0,true],['boosted',false]]);
});

test('a saved instance session resumes with a fresh XP baseline and does not count offline gains',()=>{
 const saved=`PolestarCharDB={dungeonXP={earned=40,omitted={},keep={},quests={},enabled=true,
 active={key="test",map=36,mode="normal",inside=true,last={level=1,xp=1,need=400}}}}`;
 const result=runAddon({stubs:['stub_world.lua'],addons:['Polestar'],saved:{Polestar:saved},script:fixture+`
emit(ns.CharState().dungeonXP.earned)
enter(); w.setXP(50); leave()
emit(ns.CharState().dungeonXP.earned)
`}).emitted;
 assert.deepEqual(result,[40,90]);
});

test('accepted quests stay in the log and their omission cost counts only remaining work',()=>{
 const result=sample(`
w.onQuest(101,{{required=10,fulfilled=2}})
local p=X.Plan(2000)
emit({p.quests[1].cost,p.quests[1].progress})
local st=ns.CharState().dungeonXP
st.enabled,st.earned=true,2000
X.Reconcile(); stub.advance(0.6)
emit({E.IsQuestSkipped(101),ns.Compat.IsOnQuest(101)})
X.Undo(); stub.advance(0.6)
emit({E.IsQuestSkipped(101),ns.Compat.IsOnQuest(101)})
`);
 assert.deepEqual(result,[[1260,0.2],[true,true],[false,true]]);
});

test('declining the active dungeon stops tracking and a full tab bar cannot opt the player in',()=>{
 const result=sample(`
D.StartRun=function() return nil,"tabs" end
D.ConfirmRun("test")
local p=stub.popups[#stub.popups]
StaticPopupDialogs[p.which].OnAccept(nil,p.args[3])
emit(ns.CharState().dungeonXP.active==nil)
X.Begin("test")
enter(); w.setXP(100); leave()
ns.Fire("DUNGEON_ANSWERED",36,false)
enter(); w.setXP(1000); leave()
emit(ns.CharState().dungeonXP.earned)
`);
 assert.deepEqual(result,[true,100]);
});

test('explicitly restoring a manual skip protects the chosen quest from automatic omission',()=>{
 const [result]=sample(`
E.SkipQuest(101,true)
E.SkipQuest(101,false)
emit({#X.Plan(9999).quests,ns.CharState().dungeonXP.keep[101]})
`);
 assert.deepEqual(result,[0,true]);
});
