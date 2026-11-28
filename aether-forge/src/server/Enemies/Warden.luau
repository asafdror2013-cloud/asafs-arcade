--!nonstrict
-- The Shattered Warden (boss, every 5 waves).
--   Slam     parryable arc in front. In phase 2 it also sends out a shockwave ring.
--   Sweep    unparryable 360 spin: get out or dash through it.
--   Barrage  crystal meteors rain on marked circles around you.
--   Summon   (phase 2) calls a pack of Skitters.
-- Parries and heavy hits build its Break meter; a full meter leaves it Broken for a few seconds.

local MathUtil = require(game:GetService("ReplicatedStorage"):WaitForChild("AetherForge").MathUtil)

local Warden = {}

function Warden.onSpawn(e, api)
	e.mem.summonReady = 0
	e.mem.lastAttack = nil
	e.model:SetAttribute("Phase", 1)
	e.model:SetAttribute("Break", 0)
	e.model:SetAttribute("BossName", e.cfg.DisplayName)
	api.Net.Fx:FireAllClients("BossIntro", { enemy = e.model, name = e.cfg.DisplayName })
end

function Warden.onDamaged(e, api)
	if e.phase == 1 and e.hp <= e.maxHp * 0.5 then
		e.phase = 2
		e.model:SetAttribute("Phase", 2)
		e.mem.summonReady = api.now() + 3
		api.Net.Fx:FireAllClients("BossPhase", { enemy = e.model, phase = 2 })
	end
end

local function summonReady(e)
	return workspace:GetServerTimeNow() >= e.mem.summonReady
end

local function choose(e, dist)
	local options = {}
	if dist <= e.cfg.Engage then
		table.insert(options, { "Slam", 5 })
		table.insert(options, { "Sweep", if dist < 9 then 4 else 2 })
	else
		table.insert(options, { "Barrage", 4 })
	end
	if dist > 6 then
		table.insert(options, { "Barrage", 1 })
	end
	if e.phase >= 2 and summonReady(e) then
		table.insert(options, { "Summon", 3 })
	end
	local total = 0
	for _, o in options do
		if o[1] == e.mem.lastAttack then
			o[2] *= 0.4
		end
		total += o[2]
	end
	local r = math.random() * total
	for _, o in options do
		r -= o[2]
		if r <= 0 then
			return o[1]
		end
	end
	return options[1][1]
end

function Warden.chase(e, dt, api)
	local target, dist = api.nearestPlayer(e.root.Position)
	if not target then
		return nil
	end
	local tpos = api.rootOf(target).Position
	api.face(e, tpos, e.cfg.TurnSharpness, dt)
	if api.now() >= e.cooldownUntil and not api.passive() then
		local name = choose(e, dist)
		if name ~= "Barrage" or dist > e.cfg.Engage - 2 or math.random() < 0.3 then
			e.mem.lastAttack = name
			if name == "Summon" then
				e.mem.summonReady = api.now() + 22
			end
			api.startAttack(e, name, target)
			return nil
		end
	end
	if dist > e.cfg.Engage - 1.5 then
		return api.steer(e, tpos) * e.cfg.MoveSpeed * (if e.phase >= 2 then 1.25 else 1)
	end
	return nil
end

function Warden.onStrike(e, api)
	local name = e.attackName
	local threats = api.threats()
	local t = api.now()
	if name == "Slam" and e.phase >= 2 then
		threats.strike({
			shape = "ring",
			center = e.root.Position + MathUtil.dirFromYaw(e.yaw) * 6,
			inner = 7,
			outer = 12.5,
			t = t + 0.45,
			damage = math.floor(16 * e.damageScale + 0.5),
			parryable = false,
		})
	elseif name == "Barrage" then
		local count = if e.phase >= 2 then e.attack.meteorsPhase2 else e.attack.meteors
		local players = api.alivePlayers()
		for i = 1, count do
			local center
			local p = players[(i - 1) % math.max(#players, 1) + 1]
			local proot = p and api.rootOf(p)
			if proot and i <= #players * 2 then
				local a = math.random() * math.pi * 2
				local r = if i <= #players then 0.5 else 4 + math.random() * 4
				center = Vector3.new(proot.Position.X + math.sin(a) * r, 0, proot.Position.Z + math.cos(a) * r)
			else
				local a = math.random() * math.pi * 2
				local r = 8 + math.random() * 38
				center = Vector3.new(math.sin(a) * r, 0, math.cos(a) * r)
			end
			threats.strike({
				shape = "circle",
				center = center,
				radius = e.attack.meteorRadius,
				t = t + 0.85 + i * 0.13,
				damage = math.floor(e.attack.damage * e.damageScale + 0.5),
				parryable = false,
				element = "Meteor",
			})
		end
	elseif name == "Summon" then
		for i = 1, 2 do
			local a = e.yaw + (if i == 1 then 1.2 else -1.2)
			local p = e.root.Position + Vector3.new(math.sin(a) * 7, 0, math.cos(a) * 7)
			local flat = Vector3.new(p.X, 0, p.Z)
			if flat.Magnitude > 50 then
				flat = flat.Unit * 50
			end
			api.spawn("Skitter", flat, (e.model:GetAttribute("Wave") or 5))
		end
	end
end

function Warden.onDeath(e, api)
	api.Net.Fx:FireAllClients("BossSlain", { pos = e.root.Position, name = e.cfg.DisplayName })
end

return Warden
