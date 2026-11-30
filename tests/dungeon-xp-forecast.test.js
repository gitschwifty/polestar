'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runAddon } = require('./helpers/lua');

function sample(script) {
	return runAddon({ stubs: ['stub_world.lua'], addons: ['Polestar'], login: true, script: `
local D, C = Polestar.Dungeons, Polestar.Compat
local d = {kind="dungeon", players=5, minLevel=20, maxLevel=20}
local p = {level=20, xp=0, faction="Alliance"}
local quests, bosses = {}, {}
D.Get = function(key) if key=="test" then return d end end
D.Quests = function(key,side) assert(side=="A"); return quests end
D.Bosses = function() return bosses end
D.QuestFor = function(q) return nil,q.block end
C.IsOnQuest = function(id) return id~=2 and id~=3 end
C.IsQuestReadyForTurnIn = function(id) return id==2 end
C.IsQuestCompleted = function(id) return id==4 end
C.IsQuestFailed = function(id) return id==5 end
local forecastRunXP = D.ForecastRunXP or D.RunXP -- 0.4.3 release patches use the older name
local function forecast(mode) return forecastRunXP("test",mode,p) end
` + script }).emitted;
}

test('forecasts carried and ready hand-ins once and only models full-party kills in normal mode', () => {
	const result = sample(`
for id=1,8 do quests[id]={id=id,level=20,rewards={xp=100}} end
quests[6].block="race"; quests[7].block="class"; quests[8].rewards=nil
quests[9]=quests[1]
bosses={{npc=100,level=20},{npc=101,level=20,role="optional"},{object=103,level=20}}
local a,b=forecast(),forecast("boosted")
emit({a.questIds,a.questXP,a.killLow,a.killHigh,a.unknown,a.mode})
emit({b.low,b.high,b.mode})
d.playersMax=10
emit(forecast().killHigh)
`);
	assert.deepEqual(result, [[[1,2,8],200,51*49,91*49,1,'normal'], [200,200,'boosted'], 0]);
});

test('missing level sources leave kills unknown, and level changes reduce the hand-in estimate', () => {
	const result = sample(`
d.minLevel=nil; d.maxLevel=nil
emit({forecast().unknown,forecast().killHigh})
bosses={{npc=100,level=20}}
quests={{id=1,level=15,rewards={xp=1000}}}
p.xp=Polestar.Levels.LEVEL_XP[20]-1
emit({forecast().questXP, forecast("boosted").questXP})
p.level=59; p.xp=Polestar.Levels.LEVEL_XP[59]-10
emit(forecast("boosted").high)
p.level=60
emit({forecast().low,forecast().high})
emit(forecastRunXP("missing",nil,p)==nil)
`);
	assert.deepEqual(result, [[1,0],[800,1000],10,[0,0],true]);
});

test('each enemy compares its level with the highest known group member', () => {
	const result = sample(`
p.highestPartyLevel=33
bosses={{npc=100,level=21}}
emit({forecast().killLow,forecast().killHigh})
p.highestPartyLevel=nil
GetNumGroupMembers=function() return 3 end
UnitLevel=function(unit) return unit=="party2" and 34 or 20 end
emit(forecast().killHigh)
`);
	assert.deepEqual(result, [[51,51],0]);
});

test('the 0.4.4 forecast leaves the upstream dungeon XP formatter intact', {
	skip: process.env.POLESTAR_ADDON_DIR && !/## Version: 0\.4\.4\s/.test(require('node:fs').readFileSync(
		require('node:path').join(process.env.POLESTAR_ADDON_DIR, 'Polestar/Polestar.toc'), 'utf8')),
}, () => {
	assert.deepEqual(sample('emit({D.RunXP(5300), forecast().mode})'), [['5k', 'normal']]);
});
