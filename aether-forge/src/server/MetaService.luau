--!nonstrict
-- MetaService: saved profiles (DataStore), Aether Shards, permanent perks, settings, leaderstats.
--
-- If DataStores are unavailable (e.g. Studio without "Enable Studio Access to API Services"), the
-- game still works: progress is kept for the session and the client shows that it won't be saved.
-- Replicated to the player as attributes: Shards, BestWave, Perk_<id>, Settings, MetaOffline,
-- MetaSpeed, ForgeDiscount, Ready.

local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Meta = require(Shared.Meta)
local Net = require(Shared.Net)

local MetaService = {}

local STORE_NAME = "AetherForge_Profiles_v1"
local ctx
local store = nil
local profiles = {} -- [player] = { data, offline, dirty }

local function key(player)
	return "u_" .. player.UserId
end

local function perkLevel(player, id)
	local p = profiles[player]
	return if p then (p.data.perks[id] or 0) else 0
end

local function publish(player)
	local p = profiles[player]
	if not p then
		return
	end
	local d = p.data
	player:SetAttribute("Shards", d.shards)
	player:SetAttribute("BestWave", d.bestWave)
	player:SetAttribute("Runs", d.runs)
	for _, perk in Meta.perks do
		player:SetAttribute("Perk_" .. perk.id, d.perks[perk.id] or 0)
	end
	player:SetAttribute("Settings", d.settings)
	player:SetAttribute("MetaOffline", p.offline)
	player:SetAttribute("MetaSpeed", 1 + 0.04 * (d.perks.fleet or 0))
	player:SetAttribute("ForgeDiscount", d.perks.smith or 0)
	local ls = player:FindFirstChild("leaderstats")
	if ls then
		ls["Best Wave"].Value = d.bestWave
		ls.Shards.Value = d.shards
	end
end

local function save(player)
	local p = profiles[player]
	if not p or p.offline or not store then
		return
	end
	p.dirty = false
	local data = p.data
	local ok, err = pcall(function()
		store:UpdateAsync(key(player), function()
			return data
		end)
	end)
	if not ok then
		warn("[Aether Forge] profile save failed (will retry): " .. tostring(err))
		p.dirty = true
	end
end
MetaService.save = save

local function load(player)
	local data, offline = nil, false
	if store then
		for attempt = 1, 3 do
			local ok, result = pcall(function()
				return store:GetAsync(key(player))
			end)
			if ok then
				data = result
				break
			end
			if attempt == 3 then
				offline = true
			else
				task.wait(1)
			end
		end
	else
		offline = true
	end
	if type(data) ~= "table" then
		data = Meta.defaultProfile()
	end
	-- fill in fields added in later versions
	for k, v in Meta.defaultProfile() do
		if data[k] == nil then
			data[k] = v
		end
	end
	if type(data.perks) ~= "table" then
		data.perks = {}
	end
	return data, offline
end

local function onPlayer(player)
	local ls = Instance.new("Folder")
	ls.Name = "leaderstats"
	local best = Instance.new("IntValue")
	best.Name = "Best Wave"
	best.Parent = ls
	local shards = Instance.new("IntValue")
	shards.Name = "Shards"
	shards.Parent = ls
	ls.Parent = player
	player:SetAttribute("Ready", false)
	local data, offline = load(player)
	if not player.Parent then
		return
	end
	profiles[player] = { data = data, offline = offline, dirty = false }
	publish(player)
end

------------------------------------------------------------------------ hooks used by other services

function MetaService.hpBonus(player)
	return 10 * perkLevel(player, "vitality")
end

function MetaService.damageMult(player)
	return 1 + 0.05 * perkLevel(player, "edge")
end

function MetaService.startOre(player)
	return 3 * perkLevel(player, "prospector")
end

function MetaService.forgeDiscount(player)
	return perkLevel(player, "smith")
end

-- A run ended: pay shards, record bests, save.
function MetaService.onRunEnd(player, summary)
	local p = profiles[player]
	if not p then
		return nil
	end
	local d = p.data
	local earned = Meta.shardsFor(summary)
	local newBest = summary.wave > d.bestWave
	d.shards += earned
	d.bestWave = math.max(d.bestWave, summary.wave)
	d.runs += 1
	d.totalKills += summary.kills or 0
	d.bosses += summary.bosses or 0
	publish(player)
	task.spawn(save, player)
	return { earned = earned, shards = d.shards, newBest = newBest, bestWave = d.bestWave, offline = p.offline }
end

local function onClient(player, kind, arg)
	local p = profiles[player]
	if not p then
		return
	end
	if kind == "Ready" then
		player:SetAttribute("Ready", true)
	elseif kind == "Buy" and typeof(arg) == "string" then
		local perk = Meta.byId[arg]
		if not perk then
			return
		end
		local lvl = p.data.perks[arg] or 0
		local cost = Meta.cost(perk, lvl)
		if lvl >= perk.max or p.data.shards < cost then
			Net.Meta:FireClient(player, "Denied", { reason = "Not enough Aether Shards" })
			return
		end
		p.data.shards -= cost
		p.data.perks[arg] = lvl + 1
		publish(player)
		Net.Meta:FireClient(player, "Bought", { id = arg, level = lvl + 1 })
		task.spawn(save, player)
	elseif kind == "Settings" and typeof(arg) == "string" and #arg < 120 then
		p.data.settings = Meta.encodeSettings(Meta.parseSettings(arg))
		p.dirty = true
		player:SetAttribute("Settings", p.data.settings)
	end
end

function MetaService.anyReady()
	for _, pl in Players:GetPlayers() do
		if pl:GetAttribute("Ready") == true then
			return true
		end
	end
	return false
end

function MetaService.clearReady()
	for _, pl in Players:GetPlayers() do
		pl:SetAttribute("Ready", false)
	end
end

function MetaService.init(context)
	ctx = context
	local ok, result = pcall(function()
		return DataStoreService:GetDataStore(STORE_NAME)
	end)
	if ok then
		store = result
	else
		warn("[Aether Forge] DataStores unavailable, progress will not be saved this session")
	end
	-- the character service asks us for perk effects
	ctx.Characters.metaHpBonus = MetaService.hpBonus
	Players.PlayerAdded:Connect(onPlayer)
	for _, pl in Players:GetPlayers() do
		task.spawn(onPlayer, pl)
	end
	Players.PlayerRemoving:Connect(function(player)
		save(player)
		profiles[player] = nil
	end)
	Net.Meta.OnServerEvent:Connect(onClient)
	-- periodic save of settings changes
	task.spawn(function()
		while true do
			task.wait(60)
			for pl, p in profiles do
				if p.dirty then
					save(pl)
				end
			end
		end
	end)
	game:BindToClose(function()
		for pl in profiles do
			save(pl)
		end
	end)
end

return MetaService
