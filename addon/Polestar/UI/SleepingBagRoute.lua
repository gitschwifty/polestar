-- Local optional side-chain integration. Reuses the shipped bag guide;
-- never rewrites generated leveling routes, accepts quests or changes hearths.
local _,ns=...
local S={guide="forever/miscellaneous/cozy-sleeping-bag"};ns.SleepingBagRoute=S
local C,E=ns.Compat,ns.Engine
local chain={79008,79192,79980,79974,79975,79976}
local protected={};for _,q in ipairs(chain) do protected[q]=true end
function S.Protected(q) return protected[q]==true end
local function state()
    local st=ns.CharState();st.sleepingBagRoute=st.sleepingBagRoute or {enabled=true,seen={}}
    st.sleepingBagRoute.seen=st.sleepingBagRoute.seen or {};return st.sleepingBagRoute
end
local function player() return C.GetPlayerInfo() end
function S.Stage()
    if C.IsQuestCompleted(79976) or C.GetItemCount(211527,true)>0 then return "done" end
    if C.IsQuestCompleted(79975) or C.IsOnQuest(79975) or C.IsOnQuest(79976) then return "wall" end
    if C.IsQuestCompleted(79974) or C.IsOnQuest(79974) then return "dam" end
    if C.IsQuestCompleted(79192) or C.IsOnQuest(79980) or C.IsQuestCompleted(79980) or C.IsOnQuest(79192) then return "stonetalon" end
    if C.IsOnQuest(79008) or C.IsQuestCompleted(79008) then return "barrens" end
    return "westfall"
end
local groups={westfall="westfall",barrens="kalimdor",stonetalon="kalimdor",dam="eastern",wall="eastern"}
local info={
 westfall={title="Pick up the Sleeping Bag note",text="The note opens at 14. Take it alongside the west Westfall loop; then return to your outdoor guide.",map=1436,x=37.38,y=50.76},
 barrens={title="Sleeping Bag: the Kalimdor outing",text="Southern Barrens note, then Stonetalon via Ashenvale's northern approach. This is a long optional trip through higher-level territory. Return to the outdoor guide once you carry Wet Job."},
 stonetalon={title="Sleeping Bag: the Stonetalon camp",text="Follow the existing guide through the Talondeep Path or a known flight. Finish the camp and ledge, then carry Wet Job back to the Eastern Kingdoms."},
 dam={title="Sleeping Bag: dam and wall outing",text="Join the Stonewrought Dam visit, then finish at Thoradin's Wall. Check your hearth/flight return first; none is assumed or changed.",map=1432,x=49.41,y=12.96},
 wall={title="Finish the Sleeping Bag chain",text="Use the guide's fallen-cart approach on the Hillsbrad side of Thoradin's Wall. After the final reward, return to your saved outdoor tab."},
}
function S.Return(manual)
    local st=state();local id=st.returnGuide;if not id then return false end
    for i,t in ipairs(E.GetTabs()) do
        if t.guideId==id then st.outing=nil;E.SelectTab(i);return true end
    end
    if manual and E.OpenTab(id) then st.outing=nil;return true end
    return false
end
function S.Begin(stage)
    local p=player();local current=S.Stage()
    if p.faction~="Alliance" or p.level<14 or current~=stage or current=="done" or C.InCombat() or C.IsInInstance() then return false end
    local from=E.GetGuide();local st=state()
    local index=E.OpenTab(S.guide,true)
    if not index then ns.Print("Sleeping Bag guide unavailable or all guide tabs are full. Enable Polestar Guides and close a tab if needed.");return false end
    if from and from.id~=S.guide then st.returnGuide=from.id end
    st.outing=groups[stage];st.seen[stage]=true
    ns.Set("ui.shown",true)
    if ns.UI.ClassToast then ns.UI.ClassToast.Hide() end
    return true
end
function S.Candidate(manual)
    local p=player();local st=state();local stage=S.Stage()
    if st.enabled==false or p.faction~="Alliance" or p.level<14 or stage=="done" or C.InCombat() or C.IsInInstance() then return end
    if not manual and (p.level>32 or st.seen[stage]) then return end
    if not manual then
        local g=E.GetGuide();if not g or g.id==S.guide or (g.category and g.category~="Leveling") then return end
        local map=C.GetPlayerMapPosition()
        local target=info[stage]
        if target.map then
            local here=ns.PlayerPoint();local cost=here and ns.TravelCost(here,target)
            if map~=target.map or not cost or cost>120 then return end
        elseif groups[stage]=="kalimdor" then
            if map~=1413 and map~=1442 and map~=1440 and map~=1439 then return end
            if map==1439 and p.level<18 then
                local steps=g.steps or {};if #steps==0 or (E.GetStepIndex() or 0)<#steps*0.75 then return end
            end
        elseif map~=1417 and map~=1424 then return end
    end
    return stage
end
function S.Show(manual)
    local stage=S.Candidate(manual);local T=ns.UI.ClassToast
    if not stage or not T or not T.ShowCard or T.current then return false end
    local st=state();local row=info[stage]
    local model={sleepingBag=true,stage=stage,head="SLEEPING BAG / OPTIONAL ROUTE",facts="Level 14+ / chain protected",title=row.title,
        giver=row.text,icon=133642,quiet=true,
        act={label="Follow this stage",run=function() return S.Begin(stage) end},
        more={label="Dungeon quests",run=function()
            local key=player().level<=16 and "the-hall-of-thanes" or "deadmines"
            if ns.Dungeons and ns.Dungeons.Open then ns.Dungeons.Open(key) end
        end},
        later={label="Later",run=function() st.seen[stage]=true end},
        off={label="Turn these off",run=function() st.enabled=false end}}
    local shown=T.ShowCard(model)
    if shown or T.current==model then st.seen[stage]=true end
    return shown
end
local queued=false
function S.Check()
    if not ns.IsLoggedIn() or C.InCombat() or C.IsInInstance() then return end
    local st=state();local stage=S.Stage();local g=E.GetGuide()
    local T=ns.UI.ClassToast
    if T and T.current and T.current.sleepingBag and T.current.stage~=stage then T.Hide() end
    if st.outing and (stage=="done" or groups[stage]~=st.outing) then
        if g and g.id==S.guide then
            if not S.Return(false) then ns.Print("Sleeping Bag stage finished. Your saved outdoor tab is closed; /polestar sleepingbag return can reopen it.");st.outing=nil end
        else st.outing=nil end -- never switch away from a player-selected dungeon/other tab
    end
    S.Show(false)
end
local function soon()
    if queued then return end;queued=true
    ns.After(0.5,function() queued=false;S.Check() end)
end
for _,event in ipairs({"PLAYER_ENTERING_WORLD","PLAYER_LEVEL_UP","QUEST_LOG_UPDATE","ZONE_CHANGED_NEW_AREA","ZONE_CHANGED","PLAYER_REGEN_ENABLED"}) do ns.RegisterEvent(event,soon) end
for _,event in ipairs({"GUIDE_CHANGED","STEP_CHANGED","HEADS_UP_HIDDEN"}) do ns.On(event,soon) end
ns.On("HEADS_UP_HIDDEN",function(m) if m and m.sleepingBag then state().seen[m.stage]=true end end)
ns.RegisterCommand("sleepingbag",function(rest)
    rest=(rest or ""):lower():match("^%s*(.-)%s*$")
    local st=state()
    if rest=="off" then st.enabled=false;ns.Print("Sleeping Bag route offers off.");return end
    if rest=="on" then st.enabled=true;st.seen={};S.Show(true);return end
    if rest=="return" then if not S.Return(true) then ns.Print("No saved outdoor guide to return to.") end;return end
    if not S.Show(true) then ns.Print("Sleeping Bag stage: "..S.Stage()..". Offers require Alliance, level 14+, outside combat/instances. /polestar sleepingbag on, off, or return.") end
end,"Sleeping Bag stages alongside your outdoor route")
