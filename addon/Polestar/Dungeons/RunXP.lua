-- One run, including the hand-ins already in the player's log. Kill counts
-- follow Forge's dungeonTrash calibration (70 +/- 20), not a census.
local _, ns = ...
local D, Levels, L = ns.Dungeons, ns.Levels, ns.L
local floor, min, max = math.floor, math.min, math.max
local SIDE = { Alliance = "A", Horde = "H" }
-- Forecast assumption, not a guaranteed per-enemy award. The dungeon XP
-- baseline has changed; only observed XP funds route omissions (XPRouting).
local DUNGEON_SCALE = 0.6

local function progress(p)
	return {level = p.level, xp = p.xp or 0, need = (p.xpMax or 0) > 0 and p.xpMax or Levels.LEVEL_XP[p.level]}
end

-- Return only XP the player can actually earn before the level cap.
local function gain(t, amount)
	local left = amount
	while left > 0 and t.level < Levels.MAX_LEVEL do
		local step = min(left, t.need - t.xp)
		t.xp, left = t.xp + step, left - step
		if t.xp >= t.need then
			t.level, t.xp = t.level + 1, 0
			t.need = Levels.LEVEL_XP[t.level]
		end
	end
	return amount - left
end

local function highestPartyLevel(p)
	if p.highestPartyLevel then return max(p.highestPartyLevel, p.level) end
	local highest = p.level
	if UnitLevel and GetNumGroupMembers then
		local raid = IsInRaid and IsInRaid()
		local members = GetNumGroupMembers() or 0
		for i = 1, raid and members or members - 1 do
			highest = max(highest, UnitLevel((raid and "raid" or "party") .. i) or 0)
		end
	end
	return highest
end

local function killRun(t, count, mob, bosses, highest)
	local total = 0
	local function kill(level)
		if max(highest, t.level) > level + 12 then return end
		local one = floor(Levels.MobXP(t.level, level, true) * 0.28 * DUNGEON_SCALE + 0.5)
		total = total + gain(t, one)
	end
	for i = 1, count do kill(mob) end
	for _, level in ipairs(bosses) do kill(level) end
	return total
end

function D.ForecastRunXP(key, mode, p)
	local d = D.Get(key)
	if not d then return nil end
	p = p or Levels.Player()
	mode = mode == "boosted" and "boosted" or "normal"
	local s = {mode = mode, low = 0, high = 0, killLow = 0, killHigh = 0, questXP = 0, questIds = {}, unknown = 0,
		assumptions = L["Carried dungeon quests are completed and handed in. Only quest XP is included."]}
	if p.level >= Levels.MAX_LEVEL then return s end
	local lower, upper = progress(p), progress(p)
	if mode == "normal" and d.kind ~= "raid" and d.players == 5 and (d.playersMax or 5) == 5 then
		s.assumptions = L["Heuristic for five similar-level players. Assumes 50–90 elite trash kills, encounter bosses, a 28% party share and a 60% dungeon XP factor. No rested or other bonuses. Trash counts and XP factors are estimates. Carried dungeon quests are handed in."]
		local bosses, first, last = {}, nil, nil
		for _, b in ipairs(D.Bosses(key)) do
			if b.npc and not b.role then
				if (b.level or 0) > 0 then
					bosses[#bosses + 1] = b.level
					first, last = min(first or b.level, b.level), max(last or b.level, b.level)
				else
					s.unknown = s.unknown + 1
				end
			end
		end
		local lo, hi = d.minLevel, d.maxLevel
		if not (lo and hi and lo > 0 and hi >= lo) then lo, hi = first, last end
		if lo then
			local highest = highestPartyLevel(p)
			s.killLow = killRun(lower, 50, lo, bosses, highest)
			s.killHigh = killRun(upper, 90, hi, bosses, highest)
		else
			s.unknown = s.unknown + 1
		end
	elseif mode == "normal" and not d.players then
		s.unknown = s.unknown + 1
	end
	local C, seen = ns.Compat, {}
	s.low, s.high = s.killLow, s.killHigh
	for _, q in ipairs(D.Quests(key, SIDE[p.faction] or p.code)) do
		local id = q.id
		if id and not seen[id] and (C.IsOnQuest(id) or C.IsQuestReadyForTurnIn(id))
			and not C.IsQuestCompleted(id) and not C.IsQuestFailed(id) then
			seen[id] = true
			local _, blocked = D.QuestFor(q)
			if not blocked then
				s.questIds[#s.questIds + 1] = id
				local full = q.rewards and q.rewards.xp
				if type(full) == "number" and full > 0 and (q.level or 0) > 0 then
					-- Apply the higher possible turn-in level to the lower bound.
					local lowPay = floor(full * Levels.Share(upper.level, q.level) + 0.5)
					local highPay = floor(full * Levels.Share(lower.level, q.level) + 0.5)
					local earned = gain(lower, lowPay)
					s.questXP, s.low = s.questXP + earned, s.low + earned
					s.high = s.high + gain(upper, highPay)
				else
					s.unknown = s.unknown + 1
				end
			end
		end
	end
	return s
end
