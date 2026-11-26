'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');
const { TEST_PACK } = require('./helpers/packs');

const fixture = `
local ns, w = Polestar, stub.world
local E = ns.Engine
w.race, w.faction, w.class, w.className, w.level = "Dwarf", "Alliance", "WARRIOR", "Warrior", 20
w.addMap(1436, {name="Westfall",c=0,left=1500,right=-1500,top=500,bottom=-1500})
w.moveTo(1436, 20, 50)
ns.RegisterDefaults("dungeons", { enabled=true, routePreparation=true })
${TEST_PACK}
assert(ns.RegisterGuide({pack="test",id="test/dungeon-route",title="Outdoor route",faction="Alliance",zone=1436,minLevel=1,maxLevel=60,steps={
 {title="Prepare",when={{k="dungeon",name="The Deadmines",map=36}},goals={
  {t="accept",quest=1001,title="Dungeon quest",minLevel=18,map=1436,x=20,y=50}}},
 {title="Run",when={{k="dungeon",name="The Deadmines",map=36},{k="onquest",q={1001}},{k="level",op=">=",n=18}},goals={
  {t="enter",location="The Deadmines",area=1581,map=1436,x=42.5,y=71.7}}},
 {title="Continue outdoors",goals={{t="accept",quest=1002,title="Outdoor quest",map=1436,x=80,y=50}}},
}}))
`;

function run(script) {
 return runAddon({stubs:['stub_world.lua'],addons:[{name:'Polestar',files:['Core/Core.xml']}],script:fixture+script}).emitted;
}

test('Alliance prepares on-route quests by default, but skip and opt-out choices remain authoritative', () => {
 const out=run(`
stub.login()
E.SetGuide("test/dungeon-route")
emit({on=E.DungeonRouteOn(),answer=E.DungeonAnswer(36),live=E.GetLiveStep(),question=E.DungeonQuestion()~=nil})
E.ChooseDungeon(36,false)
stub.advance(0.6)
emit({answer=E.DungeonAnswer(36),live=E.GetLiveStep()})
E.ChooseDungeon(36,nil)
ns.Set("behavior.dungeons","skip")
stub.advance(0.6)
emit({answer=E.DungeonAnswer(36),live=E.GetLiveStep()})
ns.Set("behavior.dungeons","prepare")
ns.Set("dungeons.routePreparation",false)
emit({on=E.DungeonRouteOn(),answer=E.DungeonAnswer(36)})
`);
 assert.deepEqual(out,[{on:true,answer:true,live:1,question:false},{answer:false,live:3},{answer:false,live:3},{on:false,answer:false}]);
});

test('Wailing Caverns needs explicit selection and enemy capitals stay excluded', () => {
 const out=run(`stub.login()
emit({wc=E.DungeonAnswer(43),ruins=E.DungeonAnswer(2999)})
E.ChooseDungeon(43,true)
E.ChooseDungeon(2999,true)
emit({wc=E.DungeonAnswer(43),ruins=E.DungeonAnswer(2999)})
`);
 assert.deepEqual(out,[{wc:false,ruins:false},{wc:true,ruins:false}]);
});

test('Horde route rollout remains held back', () => {
 const [out]=run(`w.race,w.faction="Orc","Horde"
stub.login()
emit({on=E.DungeonRouteOn(),answer=E.DungeonAnswer(43)})`);
 assert.deepEqual(out,{on:false,answer:false});
});

test('skipping a departure keeps collected quests and continues the outdoor guide', () => {
 const [out]=run(`w.onQuest(1001,{1},"Dungeon quest")
stub.login()
E.SetGuide("test/dungeon-route")
local before=E.DungeonRun()
local kept=E.SkipDungeon(36)
stub.advance(0.6)
emit({map=before and before.map,kept=kept,carried=ns.Compat.IsOnQuest(1001),live=E.GetLiveStep(),guide=E.GetGuide().id})`);
 assert.deepEqual(out,{map:36,kept:['Dungeon quest'],carried:true,live:3,guide:'test/dungeon-route'});
});
