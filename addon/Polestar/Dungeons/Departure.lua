-- Alliance leveling suggestions use the journal and pickup planner. A missing
-- optional quest away from the route does not delay a run with carried quests.
local _, ns = ...
local D, L = ns.Dungeons, ns.L
local NEAR, DETOUR, AHEAD = 120, 75, 480 -- travel seconds

local function placed(p)
	return p and p.map and p.x and p.y
end

function D.AutomaticDungeon(d, side)
	return not D.EnemyCapital(d.key, side) and not (side == "A" and
		(d.map == 43 or d.map == 2999 or d.key == "wailing-caverns" or d.key == "ruins-of-lordaeron"))
end

local function entranceGuide(key)
	if not D.IsEnabled() then return nil, "off" end
	local d = D.Get(key)
	local e = d and d.entrance
	if not (d and d.kind == "dungeon" and placed(e)) then return nil, "missing" end
	local p = ns.Lookup.PlayerInfo()
	local level, floor = p.level or 0, math.max(d.floor or 0, d.minLevel or 0)
	if D.EnemyCapital(key, p.code) then return nil, "faction" end
	if level < floor then return nil, "level" end
	return { title = string.format(L["Run %s"], d.name), dungeon = key, steps = {
		{ title = d.name, note = L["After the run, choose Hand in the quests here or on the dungeon's page. Your outdoor guide stays in its tab."],
			goals = { { t = "goto", text = d.name, map = e.map, x = e.x, y = e.y, f = e.f == "e" and "e" or nil, entrance = true } } },
	} }
end

function D.DeparturePlan(key, level, target, summary)
	if ns.Compat.IsInInstance() or ns.Compat.InCombat() then return nil end
	local d = summary or D.Get(key)
	if not d or d.kind ~= "dungeon" or not placed(d.entrance) then return nil end
	local p = ns.Lookup.PlayerInfo()
	level = level or p.level
	local floor = math.max(d.floor or 0, d.minLevel or 0)
	if p.code ~= "A" or not D.AutomaticDungeon(d, "A") or not level or floor == 0
		or level < floor or not d.maxLevel or level > d.maxLevel or not d.quests or (d.quests.A or 0) == 0 then return nil end
	local state = ns.CharState()
	local answer = state.dungeons and state.dungeons[d.map]
	if answer == false or (answer ~= true and ns.Get("behavior.dungeons") == "skip") then return nil end
	for _, a in ipairs(D.Attunements(key, "A")) do
		if a.need == "each" and not D.AttunementState(a).done then return nil end
	end
	local here = ns.PlayerPoint()
	if not placed(here) then return nil end
	-- Legal availability, not the old quest-level-minus-one offer heuristic:
	-- preparation is useful when a route already passes the giver.
	local plan = D.PickupPlan(key)
	if not plan then return nil end
	local distance = ns.TravelCost(here, d.entrance)
	if not distance then return nil end
	local toward = placed(target) and ns.TravelCost(here, target)
	local selected, nearby, carried, remote = {}, 0, 0, 0
	local saved = state.dungeonPreparation and state.dungeonPreparation[key]
	local nearest = math.huge
	for _, q in ipairs(plan.carried) do
		if not ns.Compat.IsQuestReadyForTurnIn(q.id) and not ns.Compat.IsQuestFailed(q.id) then carried = carried + 1 end
	end
	for _, t in ipairs(plan.take) do
		local g = t.giver
		local cost = placed(g) and ns.TravelCost(here, g)
		local localStop = cost and cost <= NEAR
		if not localStop and cost and cost <= AHEAD and toward and toward < ns.TRAVEL_CROSS_CONTINENT then
			local onward = ns.TravelCost(g, target)
			localStop = onward and onward <= toward and cost + onward - toward <= DETOUR
		end
		-- An open chain is work beyond a nearby accept. The dungeon page can
		-- still plan the full chain when the player explicitly chooses it.
		if t.rec and #(t.pre or {}) == 0 and g and not g.dropBlocked and #(g.dropSteps or {}) == 0 and localStop then
			selected[t.quest.id] = true
			nearby = nearby + 1
			nearest = math.min(nearest, cost)
		else
			remote = remote + 1
		end
	end
	local outstanding = false
	for id in pairs(saved or {}) do
		if not ns.Compat.IsOnQuest(id) and not ns.Compat.IsQuestCompleted(id) then outstanding = true end
	end
	if nearby == 0 and (carried == 0 or outstanding) then return nil end
	-- Carrying a quest alone is not a reason to interrupt a distant circuit.
	-- Nearby preparation may happen well before the entrance becomes convenient.
	if nearby == 0 and distance > AHEAD then return nil end
	return { key = key, map = d.map, name = d.name, zoneName = d.zoneName, minLevel = d.minLevel,
		maxLevel = d.maxLevel, level = level, take = nearby, selected = selected, carried = carried,
		remote = remote, waiting = plan.later, phase = nearby > 0 and "prepare" or "ready",
		travel = nearby > 0 and nearest or distance }
end

function D.PrepareRun(key, ids)
	if type(ids) ~= "table" then return nil, "missing" end
	local st = ns.CharState()
	st.dungeonPreparation = st.dungeonPreparation or {}
	local previous = st.dungeonPreparation[key]
	local selected = {}
	for id in pairs(previous or {}) do selected[id] = true end
	for id in pairs(ids) do selected[id] = true end
	st.dungeonPreparation[key] = selected
	local gid, reason = ns.Lookup.Guide("prepare", key)
	if not gid then st.dungeonPreparation[key] = previous end
	return gid, reason
end

function D.StartRun(key)
	return ns.Lookup.Guide("run", key)
end

ns.Lookup.RegisterPlanner("run", entranceGuide)
ns.Lookup.RegisterPlanner("prepare", function(key)
	if not D.IsEnabled() then return nil, "off" end
	local st = ns.CharState()
	local ids = st.dungeonPreparation and st.dungeonPreparation[key]
	if not ids then return nil, "missing" end
	local guide, why = D.PickupGuide(key, ids)
	if why == "nothing" then return entranceGuide(key) end
	return guide, why
end)
