--!nonstrict
-- WaveService: the run loop. Countdown -> wave -> breather (forge!) -> next. Every 5th wave is a
-- boss wave. When every player is down the run ends, the summary shows, then everything resets.
--
-- workspace attributes (replicated): Wave, Phase ("Countdown" | "Wave" | "Breather" | "Defeat"),
-- EnemiesLeft, PhaseEnds (server time), WavesPaused

local Players = game:GetService("Players")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local ArenaLayout = require(Shared.ArenaLayout)
local Net = require(Shared.Net)

local WaveService = {}
WaveService.paused = false

local ctx
local runId = 0
local toSpawn = 0

local function now()
	return workspace:GetServerTimeNow()
end

local function setPhase(phase, duration)
	workspace:SetAttribute("Phase", phase)
	workspace:SetAttribute("PhaseEnds", if duration then now() + duration else 0)
end

local function updateLeft()
	workspace:SetAttribute("EnemiesLeft", ctx.Enemies.count() + toSpawn)
end

-- Pick the portal farthest from the players so enemies never pop out on top of someone.
local function pickPortal()
	local best, bestScore = ArenaLayout.Portals[1], -math.huge
	for _, portal in ArenaLayout.Portals do
		local score = math.random() * 12
		for _, p in Players:GetPlayers() do
			local root = p.Character and p.Character.PrimaryPart
			if root then
				score += math.min((root.Position - portal).Magnitude, 40)
			end
		end
		if score > bestScore then
			best, bestScore = portal, score
		end
	end
	return best
end

local function anyAlive()
	return #ctx.Characters.alivePlayers() > 0
end

-- What a wave is made of. Each wave spends a budget: Brute 2, Skitter pack (2) 2, Caster 2 (wave 3+).
function WaveService.composition(wave)
	if wave % Config.Waves.BossEvery == 0 then
		local list = { "Warden" }
		if wave >= Config.Waves.BossEvery * 2 then
			table.insert(list, "Skitter")
			table.insert(list, "Skitter")
		end
		return list
	end
	local budget = math.floor(Config.Waves.BudgetBase + (wave - 1) * Config.Waves.BudgetPerWave + 0.5)
	-- every wave starts with at least one Brute
	local groups = { { "Brute" } }
	budget -= 2
	while budget >= 2 do
		local r = math.random()
		if wave >= 3 and r < 0.3 then
			table.insert(groups, { "Caster" })
		elseif wave >= 2 and r < 0.65 then
			table.insert(groups, { "Skitter", "Skitter" })
		else
			table.insert(groups, { "Brute" })
		end
		budget -= 2
	end
	-- shuffle the groups so packs and casters arrive mixed in (packs stay together)
	for i = #groups, 2, -1 do
		local j = math.random(1, i)
		groups[i], groups[j] = groups[j], groups[i]
	end
	local list = {}
	for _, g in groups do
		for _, kind in g do
			table.insert(list, kind)
		end
	end
	return list
end

function WaveService.onEnemyDied(e, reason)
	task.defer(updateLeft)
	if e.cfg.Boss and reason ~= "Debug" then
		-- boss loot for everyone still standing
		for _, p in ctx.Characters.alivePlayers() do
			local run = ctx.Characters.runStats(p)
			if run then
				run.bosses = (run.bosses or 0) + 1
			end
			ctx.Characters.addOre(p, 12, "Aether")
			for _, el in { "Fire", "Storm", "Frost" } do
				ctx.Characters.addOre(p, 3, el)
			end
			ctx.Characters.heal(p, 10000)
		end
	end
end

function WaveService.onPlayerDied(_player)
	-- the run loop polls for defeat
end

local function waitWhile(cond, myRun)
	while cond() and runId == myRun do
		task.wait(0.1)
	end
	return runId == myRun
end

-- End-of-run summary for one player.
local function summaryFor(player, wave)
	local run = ctx.Characters.runStats(player) or {}
	local data = {
		wave = wave,
		kills = run.kills or 0,
		damage = math.floor(run.damage or 0),
		bestCombo = run.bestCombo or 0,
		bosses = run.bosses or 0,
		crystals = run.crystals or 0,
		ore = run.ore or {},
		parries = run.parries or 0,
		forged = run.forged or 0,
		build = player:GetAttribute("Build") or "",
		weapon = player:GetAttribute("Weapon") or "EmberBlade",
		time = math.floor(now() - (run.started or now())),
	}
	if ctx.Meta then
		local ok, err = pcall(function()
			data.meta = ctx.Meta.onRunEnd(player, data)
		end)
		if not ok then
			warn("[Aether Forge] meta save failed: ", err)
		end
	end
	return data
end

function WaveService.resetRun(respawnPlayers)
	runId += 1
	toSpawn = 0
	ctx.Enemies.killAll()
	ctx.Crystals.reset()
	ctx.Forge.reset()
	ctx.Procs.reset()
	ctx.Threats.reset()
	workspace:SetAttribute("Wave", 0)
	updateLeft()
	if respawnPlayers then
		for _, p in Players:GetPlayers() do
			ctx.Characters.spawn(p)
		end
	end
	Net.Run:FireAllClients("Reset", {})
	local myRun = runId
	task.spawn(function()
		WaveService.loop(myRun)
	end)
end

function WaveService.loop(myRun)
	-- wait for someone to press Play on the title screen
	workspace:SetAttribute("Phase", "Lobby")
	if not waitWhile(function()
		return not (anyAlive() and ctx.Meta.anyReady())
	end, myRun) then
		return
	end
	-- fresh characters so perks bought on the title screen apply to this run
	for _, p in Players:GetPlayers() do
		ctx.Characters.spawn(p)
	end
	task.wait(0.5)
	setPhase("Countdown", Config.Waves.FirstDelay)
	Net.Run:FireAllClients("Countdown", { duration = Config.Waves.FirstDelay })
	task.wait(Config.Waves.FirstDelay)

	local wave = 0
	while runId == myRun do
		if not waitWhile(function()
			return WaveService.paused
		end, myRun) then
			return
		end
		wave += 1
		local list = WaveService.composition(wave)
		local boss = list[1] == "Warden"
		workspace:SetAttribute("Wave", wave)
		setPhase("Wave")
		toSpawn = #list
		updateLeft()
		local counts = {}
		for _, kind in list do
			counts[kind] = (counts[kind] or 0) + 1
		end
		Net.Run:FireAllClients("Wave", { wave = wave, count = #list, counts = counts, boss = boss })
		ctx.Crystals.onWave()
		if boss then
			task.wait(1.2)
		end

		for i, kind in list do
			if runId ~= myRun or not anyAlive() then
				break
			end
			-- don't flood the arena: wait for room
			waitWhile(function()
				return ctx.Enemies.count() >= Config.Waves.MaxAlive
			end, myRun)
			local pos
			if kind == "Warden" then
				pos = Vector3.new(0, 0, -36)
			else
				pos = pickPortal()
				-- packs arrive together
				if kind == "Skitter" and list[i - 1] == "Skitter" then
					pos += Vector3.new(math.random(-3, 3), 0, math.random(-3, 3))
				end
			end
			ctx.Enemies.spawn(kind, pos, wave)
			toSpawn -= 1
			updateLeft()
			if not (kind == "Skitter" and list[i + 1] == "Skitter") then
				task.wait(Config.Waves.SpawnInterval)
			end
		end
		toSpawn = 0

		-- fight until the wave is gone or everyone is down
		if not waitWhile(function()
			return ctx.Enemies.count() > 0 and anyAlive()
		end, myRun) then
			return
		end

		if not anyAlive() then
			setPhase("Defeat", 9)
			Net.Run:FireAllClients("Defeat", { wave = wave })
			for _, p in Players:GetPlayers() do
				Net.Run:FireClient(p, "Summary", summaryFor(p, wave))
			end
			task.wait(9)
			ctx.Meta.clearReady()
			if runId == myRun then
				WaveService.resetRun(true)
			end
			return
		end

		setPhase("Breather", Config.Waves.Breather)
		Net.Run:FireAllClients("WaveCleared", { wave = wave, breather = Config.Waves.Breather })
		for _, p in ctx.Characters.alivePlayers() do
			ctx.Characters.heal(p, 15)
		end
		task.wait(Config.Waves.Breather)
	end
end

function WaveService.init(context)
	ctx = context
	workspace:SetAttribute("WavesPaused", false)
	task.defer(WaveService.resetRun, false)
end

return WaveService
