'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {runAddon}=require('./helpers/lua');
const fixture=`
local ns,S=Polestar,Polestar.SleepingBagRoute
local complete,on={},{}
local p={faction="Alliance",level=18}
local guide={id="outdoor",category="Leveling",steps={{},{},{},{}}}
local tabs={{guideId="outdoor"},{guideId="dungeon"}}
local selected,opened=nil,0
local map,cost=1436,60
ns.Compat.GetPlayerInfo=function() return p end
ns.Compat.GetPlayerMapPosition=function() return map end
ns.Compat.GetItemCount=function() return 0 end
ns.Compat.IsQuestCompleted=function(q) return complete[q]==true end
ns.Compat.IsOnQuest=function(q) return on[q]==true end
ns.Compat.InCombat=function() return false end
ns.Compat.IsInInstance=function() return false end
ns.PlayerPoint=function() return {map=map,x=1,y=1} end
ns.TravelCost=function() return cost end
ns.Engine.GetGuide=function() return guide end
ns.Engine.GetStepIndex=function() return 4 end
ns.Engine.GetTabs=function() return tabs,1 end
ns.Engine.SelectTab=function(i) selected=i;guide={id=tabs[i].guideId,category="Leveling"} end
ns.Engine.OpenTab=function(id) opened=opened+1;guide={id=id};return 3 end
local T=ns.UI.ClassToast;T.current=nil
T.ShowCard=function(m) T.current=m;return true end
T.Hide=function() T.current=nil end
local st=ns.CharState();st.sleepingBagRoute={enabled=true,seen={}}
`;
function sample(script){return runAddon({stubs:['stub_world.lua'],addons:['Polestar'],login:true,script:fixture+script}).emitted;}
test('offers only eligible local stages and never a new guide on movement',()=>{
 assert.deepEqual(sample(`
 emit(S.Stage());emit(S.Candidate());emit(opened)
 p.level=13;emit(S.Candidate()==nil);p.level=18
 p.faction="Horde";emit(S.Candidate()==nil);p.faction="Alliance"
 cost=500;emit(S.Candidate()==nil);emit(S.Candidate(true));cost=60
 emit(S.Show(false));emit(T.current.stage);emit(S.Show(false));emit(opened)
 `),['westfall','westfall',0,true,true,true,'westfall',true,'westfall',false,0]);
});
test('opening one stage preserves outdoor tab and returns after the pickup',()=>{
 assert.deepEqual(sample(`
 emit(S.Begin('westfall'));emit(st.sleepingBagRoute.returnGuide);emit(#tabs)
 on[79008]=true;S.Check();emit(selected);emit(st.sleepingBagRoute.outing==nil);emit(S.Stage())
 `),[true,'outdoor',2,1,true,'barrens']);
});
test('Kalimdor camp stays one outing; Wet Job acceptance returns outdoors',()=>{
 assert.deepEqual(sample(`
 on[79008]=true;map=1439;emit(S.Begin('barrens'))
 complete[79008]=true;on[79008]=nil;assert(S.Stage()=='barrens','must still pick up the adjacent plank quest');on[79192]=true;S.Check();emit(selected==nil);emit(S.Stage())
 complete[79192]=true;on[79192]=nil;on[79974]=true;S.Check();emit(selected);emit(S.Stage())
 `),[true,true,'stonetalon',1,'dam']);
});
test('never steals an active dungeon tab or changes state on failed guide opening',()=>{
 assert.deepEqual(sample(`
 on[79974]=true;map=1432;emit(S.Begin('dam'))
 guide={id="dungeon",category="Dungeons"};complete[79976]=true;S.Check();emit(selected==nil);emit(#tabs)
 complete[79976]=nil;st.sleepingBagRoute.returnGuide="original";st.sleepingBagRoute.outing=nil
 ns.Engine.OpenTab=function() return nil end
 emit(S.Begin('dam'));emit(st.sleepingBagRoute.returnGuide);emit(st.sleepingBagRoute.outing==nil)
 `),[true,true,2,false,'original',true]);
});
test('completion, combat, closed return tabs and all protected chain identities',()=>{
 assert.deepEqual(sample(`
 for _,q in ipairs({79008,79192,79980,79974,79975,79976}) do assert(S.Protected(q)) end
 emit(S.Protected(123));ns.Compat.InCombat=function() return true end;emit(S.Begin('westfall'));emit(S.Candidate(true)==nil)
 ns.Compat.InCombat=function() return false end
 st.sleepingBagRoute.returnGuide="closed";emit(S.Return(false));emit(opened);emit(S.Return(true));emit(opened)
 complete[79976]=true;emit(S.Stage());emit(S.Candidate(true)==nil)
 `),[false,false,true,false,0,true,1,'done',true]);
});
