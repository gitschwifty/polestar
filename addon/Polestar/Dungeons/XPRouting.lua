-- Dungeon forecasts are previews. Only observed instance XP and dungeon
-- hand-ins pay for outdoor omissions; accepted quests are never abandoned.
local _, ns = ...
local D, C, G, L, Lv = ns.Dungeons, ns.Compat, ns.Guides, ns.L, ns.Levels
local X = {}
ns.DungeonXP = X
local floor, max, min = math.floor, math.max, math.min
local NONE = {}
local index

local function state()
	local st = ns.CharState()
	st.dungeonXP = st.dungeonXP or { earned = 0, omitted = {}, keep = {}, quests = {} }
	return st.dungeonXP
end

local function loaded()
	local Q, CX = ns.QuestDB, ns.Codex
	return Q and Q.IsLoaded() and CX and CX.IsLoaded() and Q, CX
end

local function any(t) return type(t) == "table" and next(t) ~= nil end
local function mark(set, ids)
	for _, id in ipairs(type(ids) == "table" and ids or NONE) do set[id] = true end
end

-- Only built on a plan/data change, never on position updates. Keep small
-- summaries, not decoded guide tables that would defeat Guides.Release.
local function routeIndex()
	if index then return index end
	local out, protected = {}, {}
	local p = Lv.Player()
	for _, h in ipairs(G.List()) do
		local g = G.Get(h.id)
		if g and G.GuideMatches(g, p) then
			local wasLoaded = rawget(g, "steps")
			for si, step in ipairs(g.steps) do
				local conditional = any(step.when) or any(step.only)
				for _, pred in ipairs(step.when or NONE) do mark(protected,pred.q) end
				for gi, goal in ipairs(step.goals) do
					mark(protected, goal.pre); mark(protected, goal.preAll)
					if goal.parent then protected[goal.parent] = true end
					local q = goal.quest
					if q and g.pack == "guides" and g.id:match("^forever/alliance/") and g.category == "Leveling" then
						local r = out[q]
						if not r then r = { id=q, goals={}, refs={}, mobs={} }; out[q] = r end
						r.title = r.title or goal.title
						r.level = r.level or goal.qlvl
						r.refs[#r.refs+1] = { guide=g.id, step=si, key=si..":"..gi }
						if conditional or any(goal.only) or goal.group or goal.escort or goal.limit or goal.parent
							or any(goal.pre) or any(goal.preAll) then r.protected = true end
						if goal.t == "accept" then r.accept = true end
						if goal.t == "turnin" then r.turnin = true end
						if goal.t ~= "accept" and goal.t ~= "turnin" and goal.t ~= "note" then
							r.goals[#r.goals+1] = { t=goal.t, oi=goal.oi, npc=goal.npc, item=goal.item,
								fromKind=goal.fromKind, fromId=goal.fromId, count=goal.count, lvl=goal.lvl, map=goal.map, x=goal.x, y=goal.y }
						end
					end
				end
			end
			if not wasLoaded then G.Release(g.id) end
		end
	end
	-- An independent dungeon quest still is not outdoor filler. Protect every
	-- page and its prerequisites, including pages with no authored run anchor.
	for _, d in ipairs(D.List()) do
		for _, q in ipairs(D.Quests(d.key, "A")) do
			protected[q.id] = true; mark(protected, q.chain)
		end
	end
	index = { quests=out, protected=protected }
	return index
end

local function invalidate() index = nil end
for _, ev in ipairs({ "GUIDE_REGISTERED", "GUIDES_REGISTERED", "PACKS_CHANGED", "CODEX_LOADED", "QUESTDB_LOADED" }) do ns.On(ev, invalidate) end

local function progress(q)
	if not C.IsOnQuest(q) then return {}, 0 end
	local rows = C.GetQuestObjectives(q)
	if not rows then return nil end -- unknown work is not free work
	local fraction = 0
	for _, row in ipairs(rows) do
		fraction = max(fraction, row.numRequired > 0 and row.numFulfilled / row.numRequired or 0)
	end
	return rows, fraction
end

local function mob(CX, id)
	local n = id and CX.Npc(id)
	return n and n.level and floor((n.level + (n.levelMax or n.level)) / 2), n and n.elite
end

local function candidate(r, p, Q, CX, idx, st)
	local q, ch = r.id, ns.CharState()
	if r.protected or idx.protected[q] or not r.accept or not r.turnin or #r.goals == 0
		or (r.level and r.level > 0 and (r.level > p.level+2 or r.level < p.level-5))
		or st.keep[q] or st.omitted[q] or (ch.skippedQuests or NONE)[q] or (ch.pinnedQuests or NONE)[q]
		or C.IsQuestCompleted(q) or C.IsQuestFailed(q) or C.IsQuestReadyForTurnIn(q) then return nil end
	local rec, cx = Q.GetQuest(q), CX.Quest(q)
	if not rec or not cx or any(rec.pre) or any(rec.preAll) or any(rec.excl) or rec.parent or cx.parent
		or any(cx.pre) or any(cx.preAny) or any(cx.closedBy) or rec.skill or rec.holiday or rec.limit
		or (rec.classes or 0) ~= 0 or (cx.classes or 0) ~= 0
		or any(Q.FollowUps(q)) or any(CX.FollowUps(q)) then return nil end
	for _, ref in ipairs(r.refs) do
		local skipped = (ch.skipped[ref.guide] or NONE)
		local manual = (ch.manual[ref.guide] or NONE)
		if skipped[ref.step] or skipped[ref.key] or manual[ref.key] then return nil end
	end
	local level = cx.level or rec.level
	if not level or level > p.level + 2 or level < p.level - 5 or not cx.xp or cx.xp <= 0 then return nil end
	local rows, fraction = progress(q)
	if not rows or fraction >= 0.5 then return nil end
	local reward = floor(cx.xp * Lv.Share(p.level, level) + 0.5)
	local cost, rank, work, mobs, seen, at = reward, 3, 0, {}, {}, nil
	for _, goal in ipairs(r.goals) do
		local key = goal.oi or (goal.t .. ":" .. tostring(goal.npc or goal.item))
		if not seen[key] then
			seen[key] = true
			local row = goal.oi and rows[goal.oi]
			local n = max(0, (row and row.numRequired or goal.count or 1) - (row and row.numFulfilled or 0))
			if not at and goal.map and goal.x and goal.y then at={map=goal.map,x=goal.x,y=goal.y} end
			local id, chance
			if goal.t == "kill" then
				id, rank = goal.npc, min(rank, 2)
			elseif goal.t == "collect" and goal.fromKind == "npc" then
				id = goal.fromId
				chance = goal.item and id and Q.GetDropChance(goal.item, id)
				if not chance or chance <= 0 or chance > 100 then return nil end
				n = math.ceil(n / (chance / 100))
				rank = min(rank, chance < 35 and 0 or 3)
			elseif goal.t == "collect" and goal.fromKind == "object" then
				-- Gathering has no predictable kill XP. Its route reward alone pays for it.
			elseif goal.t ~= "complete" then return nil end
			if id then
				local ml, elite = mob(CX, id)
				if not ml then return nil end
				mobs[id] = true
				work = work + n
				cost = cost + n * Lv.MobXP(p.level, ml, elite)
			elseif goal.t == "complete" then return nil end
		end
	end
	if cost <= 0 then return nil end
	local here = ns.PlayerPoint()
	local travel = here and at and ns.TravelCost(here, at) or 0
	return { id=q, title=r.title or rec.title or tostring(q), cost=cost, questXP=reward,
		rank=rank, work=work, mobs=mobs, travel=travel or 0, progress=fraction }
end

function X.Plan(budget)
	local Q, CX = loaded()
	local p, st = Lv.Player(), state()
	if not Q or p.faction ~= "Alliance" or p.level >= Lv.MAX_LEVEL then return {quests={},xp=0,missing=not Q} end
	local idx, list = routeIndex(), {}
	for _, r in pairs(idx.quests) do
		local e = candidate(r, p, Q, CX, idx, st)
		if e then list[#list+1] = e end
	end
	-- Do not drop a collection that is free alongside another retained quest.
	local users = {}
	for q, r in pairs(idx.quests) do
		if not C.IsQuestCompleted(q) and not st.omitted[q] then
			for _, g in ipairs(r.goals) do
				local id = g.t == "kill" and g.npc or g.fromKind == "npc" and g.fromId
				if id then users[id] = users[id] or {}; users[id][q] = true end
			end
		end
	end
	table.sort(list, function(a,b)
		if a.rank ~= b.rank then return a.rank < b.rank end
		if a.progress ~= b.progress then return a.progress < b.progress end
		if a.travel ~= b.travel then return a.travel > b.travel end
		if a.work ~= b.work then return a.work > b.work end
		return a.id < b.id
	end)
	local chosen, spent = {}, 0
	for _, e in ipairs(list) do
		local shared
		for id in pairs(e.mobs) do
			for other in pairs(users[id] or NONE) do if other ~= e.id then shared = true end end
		end
		if not shared and spent + e.cost <= max(0,budget or 0) then
			chosen[#chosen+1], spent = e, spent + e.cost
		end
	end
	return { quests=chosen, xp=spent }
end

function X.IsOmitted(q) return state().omitted[q] ~= nil end
function X.RestoreQuest(q)
	local st = state()
	local was = st.omitted[q] ~= nil
	st.omitted[q], st.keep[q] = nil, true
	return was
end

function X.Reconcile()
	local st = state()
	if not st.enabled or not D.IsEnabled() or C.IsInInstance() or C.InCombat() then return end
	local g = ns.Engine.GetGuide()
	if not g or g.category ~= "Leveling" or not g.id:match("^forever/alliance/") then return end
	local spent = 0
	for _, e in pairs(st.omitted) do spent = spent + e.cost end
	if st.earned <= spent then return end
	local plan = X.Plan(st.earned-spent)
	for _, e in ipairs(plan.quests) do st.omitted[e.id] = e end
	if #plan.quests > 0 then
		ns.Print(L["Dungeon XP replaced %d optional outdoor quests. Accepted quests stay in your log. /polestar dungeonxp lists them; /polestar dungeonxp undo restores them."]:format(#plan.quests))
		ns.Fire("DUNGEON_XP_CHANGED")
	end
end

local function snapshot()
	local p = Lv.Player()
	return {level=p.level,xp=p.xp or 0,need=(p.xpMax or 0)>0 and p.xpMax or Lv.LEVEL_XP[p.level] or 0}
end

local function delta(a,b)
	if not a or b.level < a.level then return 0 end
	if b.level == a.level then return max(0,b.xp-a.xp) end
	local n = a.need-a.xp+b.xp
	for level=a.level+1,b.level-1 do n=n+(Lv.LEVEL_XP[level] or 0) end
	return max(0,n)
end

function X.Sample()
	local st, now = state(), snapshot()
	local run = st.active
	if not run then return end
	local inside = C.IsInInstance() and C.GetInstanceMapID() == run.map
	if inside and run.inside then st.earned = st.earned + delta(run.last,now) end
	run.last, run.inside = now, inside and true or false
end

function X.Begin(key,mode)
	local d, forecast = D.Get(key), D.ForecastRunXP(key,mode)
	if not d or not forecast or Lv.Player().faction ~= "Alliance" then return nil,"missing" end
	local st = state()
	st.enabled = true
	st.active = {key=key,map=d.map,mode=forecast.mode,last=snapshot(),inside=false}
	for _, id in ipairs(forecast.questIds) do st.quests[id] = true end
	return true
end

function X.Cancel()
	local st = state()
	st.active = nil -- credit already earned remains valid; unearned forecast never counts
end

ns.On("DUNGEON_ANSWERED",function(map,answer)
	local run=state().active
	if answer==false and run and run.map==map then X.Cancel() end
end)

function X.Undo()
	local st = state()
	for q in pairs(st.omitted) do st.keep[q] = true end
	st.omitted, st.enabled, st.active = {}, false, nil
	ns.Fire("DUNGEON_XP_CHANGED")
end

local scheduled
local function later()
	if scheduled then return end
	scheduled = true
	ns.After(0.3,function() scheduled=nil; X.Reconcile() end)
end
ns.RegisterEvent("PLAYER_XP_UPDATE",function(_,unit) if not unit or unit=="player" then X.Sample() end end)
ns.RegisterEvent("PLAYER_LEVEL_UP",later)
for _, event in ipairs({"PLAYER_ENTERING_WORLD","ZONE_CHANGED_NEW_AREA"}) do
	ns.RegisterEvent(event,function() X.Sample(); later() end)
end
ns.OnLogin(function()
	-- Never charge offline progress to a saved instance session.
	local run=state().active
	if run then run.last,run.inside=snapshot(),false end
	later()
end)
ns.RegisterEvent("QUEST_ACCEPTED",function(_,q)
	local st=state()
	local run=st.active
	if run and C.IsInInstance() and C.GetInstanceMapID()==run.map and D.Quest(run.key,q) then st.quests[q]=true end
end)
ns.RegisterEvent("QUEST_TURNED_IN",function(_,q,xp)
	local st=state()
	if st.quests[q] then
		st.quests[q]=nil
		-- Instance XP sampling already includes any hand-ins inside.
		if not C.IsInInstance() and type(xp)=="number" and xp>0 then st.earned=st.earned+xp end
	end
	later()
end)
ns.RegisterEvent("PLAYER_REGEN_ENABLED",later)
for _, ev in ipairs({"GUIDE_CHANGED","STEP_CHANGED","CODEX_LOADED","QUESTDB_LOADED"}) do ns.On(ev,later) end

local POPUP="POLESTAR_DUNGEON_XP"
function D.ConfirmRun(key,mode)
	mode=mode=="boosted" and "boosted" or "normal"
	local forecast=D.ForecastRunXP(key,mode)
	if not forecast or not D.IsEnabled() then return nil,"missing" end
	if not (StaticPopupDialogs and StaticPopup_Show) then return nil,"dialog" end
	local plan=X.Plan(forecast.low)
	X.preview={forecast=forecast,plan=plan}
	local d=D.Get(key)
	local text=L["Go to %s? Estimated XP: %s–%s. Quest rewards: %s."]:format(d.name,ns.Thousands(forecast.low),ns.Thousands(forecast.high),ns.Thousands(forecast.questXP))
	text=text.."\n"..(mode=="boosted" and L["Boosted: quest XP only."] or L["Normal group: approximate kill XP plus quest rewards."])
	if forecast.unknown>0 then text=text.."\n"..L["Some XP data is unknown and is not counted."] end
	text=text.."\n"..L["Only earned XP replaces independent outdoor quests. Chains stay protected. Accepted quests stay in your log."]
	if plan.missing then text=text.."\n"..L["Quest data is unavailable: no outdoor quests can be omitted yet."]
	elseif #plan.quests>0 then
		local titles={}
		for i=1,min(3,#plan.quests) do titles[#titles+1]=plan.quests[i].title end
		text=text.."\n"..L["Preview (%d quests): %s"]:format(#plan.quests,table.concat(titles,", "))
	else text=text.."\n"..L["No safe optional quests fit this estimate right now."] end
	text=text.."\n"..L["Full estimate and list: /polestar dungeonxp preview"]
	StaticPopupDialogs[POPUP]={text="%s",button1=L["Yes"],button2=L["No"],
		button3=mode=="normal" and L["Being boosted"] or L["Normal group"],
		OnAccept=function(_,data)
			local gid,why=D.StartRun(data.key)
			if gid then X.Begin(data.key,data.mode)
			else ns.Print(L["No guide could be made for this (%s)."]:format(tostring(why))) end
		end,
		OnAlt=function(_,data) ns.After(0,function() D.ConfirmRun(data.key,data.mode=="normal" and "boosted" or "normal") end) end,
		timeout=0,whileDead=true,hideOnEscape=true,preferredIndex=3}
	StaticPopup_Show(POPUP,text,nil,{key=key,mode=mode})
	return true
end

ns.RegisterCommand("dungeonxp",function(rest)
	local want=rest:match("^start%s+(.+)$")
	if want then
		if Lv.Player().faction~="Alliance" then ns.Print(L["Dungeon XP route omissions are available for Alliance characters."]); return end
		local key=D.Get(want) and want or D.Find(want)
		if not key then ns.Print(L["Dungeon not found. Use dungeonxp start followed by a dungeon name or key."]); return end
		local ok,why=D.ConfirmRun(key)
		if not ok then ns.Print(L["No guide could be made for this (%s)."]:format(tostring(why))) end
		return
	end
	if rest=="start" then ns.Print(L["Use dungeonxp start followed by a dungeon name or key."]); return end
	if rest=="undo" then X.Undo(); ns.Print(L["Dungeon XP omissions restored."]); return end
	if rest=="cancel" then X.Cancel(); ns.Print(L["Dungeon XP run tracking stopped."]); return end
	if rest=="preview" and X.preview then
		ns.Print(X.preview.forecast.assumptions)
		for _,e in ipairs(X.preview.plan.quests) do ns.Print(L["Preview: %s (%s XP of remaining work)"]:format(e.title,ns.Thousands(e.cost))) end
		return
	end
	local st,n=state(),0
	for _,e in pairs(st.omitted) do n=n+1; ns.Print(L["Omitted: %s (%s XP of remaining work)"]:format(e.title,ns.Thousands(e.cost))) end
	ns.Print(L["Dungeon XP recorded: %s. Optional quests omitted: %d. Use dungeonxp undo to restore, or dungeonxp cancel to stop tracking this run."]:format(ns.Thousands(st.earned),n))
end,L["Dungeon XP omissions: start a run, list, undo, or cancel"])
