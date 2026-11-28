--!nonstrict
-- EnemyService: spawns enemies and runs their AI on the server.
--
-- An enemy is a physics body (invisible collider "Root", pushed by a LinearVelocity, kept upright and
-- facing by an AlignOrientation) with a visual rig welded on. Clients animate the rig from replicated
-- attributes, so state changes are timestamped with server time:
--   State      Spawn | Chase | Windup | Strike | Recover | Stunned | Flinch | Dead
--   StateT     server time the state began
--   Attack     name of the current attack (Config.Enemy[kind].Attacks)
--   StrikeT    server time the current windup lands
--   HP / MaxHP, Kind, Phase (boss), Break (boss break meter 0..1)
--   Burning / Chilled / Frozen   server time each status effect lasts until
--
-- The attack timeline (windup -> strike -> recover) is generic; each kind's behavior module in
-- Enemies/ decides how it moves and which attack it starts, and what happens when its strike lands.
-- Hits on players go through Threats.

local RunService = game:GetService("RunService")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local Rigs = require(Shared.Rigs)
local RigBuilder = require(Shared.RigBuilder)
local ArenaLayout = require(Shared.ArenaLayout)
local MathUtil = require(Shared.MathUtil)
local Net = require(Shared.Net)

local Behaviors = {}
for _, m in script.Parent:WaitForChild("Enemies"):GetChildren() do
	if m:IsA("ModuleScript") then
		Behaviors[m.Name] = require(m)
	end
end

local EnemyService = {}
EnemyService.list = {} -- [model] = enemy
EnemyService.passive = false -- debug: enemies never attack

local ctx
local folder

local function now()
	return workspace:GetServerTimeNow()
end

local function setState(e, state, extra)
	local prev = e.state
	if prev == "Windup" and state ~= "Strike" and e.threatId then
		-- the attack was interrupted before it landed
		ctx.Threats.cancel(e.threatId)
		e.threatId = nil
	end
	e.state = state
	e.stateT = now()
	e.model:SetAttribute("State", state)
	e.model:SetAttribute("StateT", e.stateT)
	if extra then
		for k, v in extra do
			e.model:SetAttribute(k, v)
		end
	end
end

local function flatDir(from, to)
	return MathUtil.flatUnit(to - from)
end

function EnemyService.count()
	local n = 0
	for _, e in EnemyService.list do
		if e.state ~= "Dead" then
			n += 1
		end
	end
	return n
end

function EnemyService.boss()
	for _, e in EnemyService.list do
		if e.cfg.Boss and e.state ~= "Dead" then
			return e
		end
	end
	return nil
end

function EnemyService.spawn(kind, position, wave, opts)
	kind = kind or "Brute"
	opts = opts or {}
	local cfg = Config.Enemy[kind]
	wave = math.max(1, wave or 1)
	local hpScale = 1 + (wave - 1) * Config.Waves.HPScale
	local model, built = RigBuilder.build(Rigs[kind], { name = kind, collisionGroup = "Enemy" })
	local root = built.parts.Root
	root.CustomPhysicalProperties = PhysicalProperties.new(4, 0, 0, 1, 1)
	root.CanQuery = true

	local att = Instance.new("Attachment")
	att.Name = "RootAttachment"
	att.Parent = root

	local lv = Instance.new("LinearVelocity")
	lv.Name = "Drive"
	lv.Attachment0 = att
	lv.RelativeTo = Enum.ActuatorRelativeTo.World
	lv.VelocityConstraintMode = Enum.VelocityConstraintMode.Plane
	lv.PrimaryTangentAxis = Vector3.xAxis
	lv.SecondaryTangentAxis = Vector3.zAxis
	lv.PlaneVelocity = Vector2.zero
	lv.MaxForce = if cfg.Boss then 1e8 else 1e6
	lv.Parent = root

	local ao = Instance.new("AlignOrientation")
	ao.Name = "Face"
	ao.Mode = Enum.OrientationAlignmentMode.OneAttachment
	ao.Attachment0 = att
	ao.MaxTorque = if cfg.Boss then 1e9 else 1e7
	ao.MaxAngularVelocity = math.huge
	ao.Responsiveness = 60
	ao.Parent = root

	local toCenter = flatDir(position, Vector3.zero)
	local yaw = MathUtil.yawFromDir(toCenter)
	model:PivotTo(CFrame.new(position + Vector3.new(0, 0.05, 0)) * CFrame.Angles(0, yaw, 0))
	ao.CFrame = CFrame.Angles(0, yaw, 0)

	local hp = math.floor(cfg.MaxHP * hpScale * (opts.hpMult or 1) + 0.5)
	model:SetAttribute("Kind", kind)
	model:SetAttribute("MaxHP", hp)
	model:SetAttribute("HP", hp)
	model:SetAttribute("Radius", cfg.Radius)
	model:SetAttribute("Wave", wave)
	model.Parent = folder
	root:SetNetworkOwner(nil)

	local e = {
		model = model,
		root = root,
		lv = lv,
		ao = ao,
		cfg = cfg,
		kind = kind,
		hp = hp,
		maxHp = hp,
		yaw = yaw,
		windupScale = math.max(Config.Waves.MinWindupScale, 1 - (wave - 1) * Config.Waves.WindupScale),
		damageScale = 1 + (wave - 1) * Config.Waves.DamageScale,
		cooldownUntil = now() + (cfg.SpawnTime or 1) + math.random() * 0.6,
		knock = Vector3.zero,
		slowUntil = 0,
		flinchUntil = 0,
		stunUntil = 0,
		target = nil,
		attack = nil,
		attackName = nil,
		threatId = nil,
		strikeT = nil,
		burnUntil = 0,
		burnNext = 0,
		burnDmg = 0,
		burnBy = nil,
		chillUntil = 0,
		frozenUntil = 0,
		breakMeter = 0,
		phase = 1,
		mem = {}, -- behavior scratch space
	}
	EnemyService.list[model] = e
	setState(e, "Spawn")
	local b = Behaviors[kind]
	if b and b.onSpawn then
		b.onSpawn(e, EnemyService.api)
	end
	return e
end

local function die(e, killer, reason)
	if e.state == "Dead" then
		return
	end
	setState(e, "Dead")
	e.model:SetAttribute("HP", 0)
	e.lv.PlaneVelocity = Vector2.zero
	Net.Fx:FireAllClients("EnemyDied", { pos = e.root.Position, reason = reason, kind = e.kind })
	if killer and ctx.Characters.state[killer] then
		ctx.Characters.addOre(killer, 1)
		ctx.Characters.state[killer].run.kills += 1
	end
	local b = Behaviors[e.kind]
	if b and b.onDeath and reason ~= "Debug" then
		b.onDeath(e, EnemyService.api, killer)
	end
	task.delay(if e.cfg.Boss then 1.6 else 0.8, function()
		EnemyService.list[e.model] = nil
		e.model:Destroy()
	end)
	if ctx.Waves then
		ctx.Waves.onEnemyDied(e, reason)
	end
end

function EnemyService.killAll()
	for _, e in EnemyService.list do
		die(e, nil, "Debug")
	end
end

-- Enemies within `radius` of `pos` (closest first), optionally excluding one and capped at `max`.
function EnemyService.nearby(pos, radius, exclude, max)
	local list = {}
	for _, e in EnemyService.list do
		if e ~= exclude and e.state ~= "Dead" then
			local d = (e.root.Position - pos).Magnitude
			if d <= radius then
				table.insert(list, { e = e, d = d })
			end
		end
	end
	table.sort(list, function(a, b)
		return a.d < b.d
	end)
	local out = {}
	for i, it in list do
		if max and i > max then
			break
		end
		table.insert(out, it.e)
	end
	return out
end

-- Status effects from forged upgrades.
--   "burn"   { tick, duration }   damage every 0.5s, refreshes
--   "chill"  { duration }         slower movement and windups
--   "freeze" { duration }         can't move or attack, takes +25% damage (bosses get chilled instead)
function EnemyService.applyStatus(e, kind, player, opts)
	if e.state == "Dead" then
		return
	end
	local t = now()
	if kind == "burn" then
		e.burnUntil = t + opts.duration
		e.burnDmg = math.max(e.burnDmg, opts.tick)
		e.burnBy = player
		if e.burnNext < t then
			e.burnNext = t + 0.5
		end
		e.model:SetAttribute("Burning", e.burnUntil)
	elseif kind == "chill" then
		e.chillUntil = math.max(e.chillUntil, t + opts.duration)
		e.model:SetAttribute("Chilled", e.chillUntil)
	elseif kind == "freeze" then
		if e.cfg.Boss then
			EnemyService.applyStatus(e, "chill", player, { duration = opts.duration })
			return
		end
		local wasFrozen = t < e.frozenUntil
		e.frozenUntil = math.max(e.frozenUntil, t + opts.duration)
		e.model:SetAttribute("Frozen", e.frozenUntil)
		if not wasFrozen and (e.state == "Windup" or e.state == "Strike") then
			setState(e, "Chase")
		end
	end
end

local function addBreak(e, amount)
	if not e.cfg.Boss or e.state == "Stunned" or e.state == "Dead" then
		return
	end
	e.breakMeter = math.min(e.cfg.BreakMax, e.breakMeter + amount)
	e.model:SetAttribute("Break", e.breakMeter / e.cfg.BreakMax)
	if e.breakMeter >= e.cfg.BreakMax then
		e.breakMeter = 0
		e.model:SetAttribute("Break", 0)
		e.stunUntil = now() + e.cfg.BrokenTime
		setState(e, "Stunned", { Broken = true })
		Net.Fx:FireAllClients("BossBroken", { enemy = e.model })
	end
end

-- Player damage. `opts` = { knockDir, knockback, launch, stagger, breaksWindup, hitstop, dot, proc, heavy }
function EnemyService.damage(e, amount, player, opts)
	if e.state == "Dead" or e.state == "Spawn" then
		return false
	end
	opts = opts or {}
	if e.state == "Stunned" then
		amount *= if e.cfg.Boss then 1.5 else 1.25
	end
	if now() < e.frozenUntil then
		amount *= 1.25
	end
	amount = math.floor(amount + 0.5)
	e.hp -= amount
	e.model:SetAttribute("HP", math.max(0, e.hp))
	if player then
		if opts.dot or opts.proc then
			local run = ctx.Characters.runStats(player)
			if run then
				run.damage += amount
			end
		else
			ctx.Characters.noteHit(player, amount)
		end
	end
	if e.hp <= 0 then
		die(e, player, "Killed")
		e.knock = (opts.knockDir or Vector3.zero) * (opts.knockback or 0) * 0.5
		return true
	end
	local b = Behaviors[e.kind]
	if b and b.onDamaged then
		b.onDamaged(e, EnemyService.api, amount)
	end
	if e.cfg.Boss and not opts.dot then
		addBreak(e, if opts.heavy then e.cfg.BreakHeavy else e.cfg.BreakLight)
	end

	-- Knockback lands after the attacker's hitstop so the freeze frame reads first.
	local delay = opts.hitstop or 0
	task.delay(delay, function()
		if e.state == "Dead" then
			return
		end
		local massScale = 30 / (e.cfg.Mass or 30)
		e.knock += (opts.knockDir or Vector3.zero) * (opts.knockback or 0) * massScale
		if opts.launch and opts.launch > 0 and massScale > 0.2 then
			local v = e.root.AssemblyLinearVelocity
			e.root.AssemblyLinearVelocity = Vector3.new(v.X, opts.launch * math.min(massScale, 1.6), v.Z)
		end
	end)

	local stagger = opts.stagger or 0
	if opts.dot or now() < e.frozenUntil then
		return true
	end
	if e.state == "Windup" and not opts.breaksWindup then
		-- super armor: light hits do not interrupt a windup (parry or slam it instead)
		return true
	end
	if e.state == "Stunned" then
		return true
	end
	if stagger > 0 and stagger >= (e.cfg.StaggerThreshold or 0) then
		e.flinchUntil = now() + stagger + delay
		if e.state ~= "Flinch" then
			setState(e, "Flinch")
		else
			e.model:SetAttribute("StateT", now())
		end
	end
	return true
end

local function slowNearby(pos, untilT)
	for _, other in EnemyService.list do
		if other.state ~= "Dead" and (other.root.Position - pos).Magnitude < Config.Enemy.ParrySlowRadius then
			other.slowUntil = math.max(other.slowUntil, untilT)
		end
	end
end

-- A player parried this enemy's strike.
function EnemyService.onParried(e, player)
	if e.state == "Dead" then
		return
	end
	local t = now()
	local st = ctx.Characters.state[player]
	if st then
		st.riposteUntil = t + Config.Player.RiposteDuration
		st.run.parries += 1
	end
	slowNearby(e.root.Position, t + Config.Feel.ParrySlowmoDuration)
	Net.Fx:FireAllClients("Parried", { player = player, enemy = e.model })
	if e.cfg.Boss then
		local root = ctx.Characters.rootOf(player)
		if root then
			e.knock += flatDir(root.Position, e.root.Position) * 6
		end
		addBreak(e, e.cfg.BreakParry)
		if e.state ~= "Stunned" then
			-- a parried boss slam still recoils it
			setState(e, "Recover")
		end
	else
		e.stunUntil = t + e.cfg.ParryStun
		setState(e, "Stunned")
		local root = ctx.Characters.rootOf(player)
		if root then
			e.knock += flatDir(root.Position, e.root.Position) * 18
		end
	end
	if ctx.Procs then
		ctx.Procs.onParry(player, e)
	end
end

------------------------------------------------------------------------ behavior API

local api = {}
EnemyService.api = api
api.now = now
api.setState = setState
api.Config = Config
api.Net = Net

function api.rootOf(player)
	return ctx.Characters.rootOf(player)
end

function api.nearestPlayer(pos)
	local best, bestD = nil, math.huge
	for _, p in ctx.Characters.alivePlayers() do
		local root = ctx.Characters.rootOf(p)
		if root then
			local d = (root.Position - pos).Magnitude
			if d < bestD then
				best, bestD = p, d
			end
		end
	end
	return best, bestD
end

function api.alivePlayers()
	return ctx.Characters.alivePlayers()
end

function api.face(e, pos, sharpness, dt)
	e.yaw = MathUtil.dampAngle(e.yaw, MathUtil.yawFromDir(flatDir(e.root.Position, pos)), sharpness, dt)
end

function api.passive()
	return EnemyService.passive
end

function api.spawn(kind, pos, wave)
	return EnemyService.spawn(kind, pos, wave)
end

function api.threats()
	return ctx.Threats
end

function api.enemies()
	return EnemyService.list
end

-- Steering: seek a point, slide around the anvil, keep space between enemies. Returns a unit vector.
function api.steer(e, targetPos, away)
	local pos = e.root.Position
	local desired = flatDir(pos, targetPos)
	if away then
		desired = -desired
	end
	local toAnvil = Vector3.new(ArenaLayout.AnvilPos.X - pos.X, 0, ArenaLayout.AnvilPos.Z - pos.Z)
	local anvilDist = toAnvil.Magnitude
	local avoidR = ArenaLayout.AnvilRadius + e.cfg.Radius + 1
	if anvilDist < avoidR + 6 and desired:Dot(toAnvil / math.max(anvilDist, 1e-3)) > 0.3 then
		local side = Vector3.new(-toAnvil.Z, 0, toAnvil.X).Unit
		if side:Dot(desired) < 0 then
			side = -side
		end
		local w = math.clamp((avoidR + 6 - anvilDist) / 6, 0, 1)
		desired = (desired * (1 - w) + side * w)
	end
	-- keep away from the edge (enemies only fall when knocked)
	local flatPos = Vector3.new(pos.X, 0, pos.Z)
	local edge = flatPos.Magnitude - (ArenaLayout.Radius - 6)
	if edge > 0 then
		desired += -flatPos.Unit * math.clamp(edge / 4, 0, 1.5)
	end
	local sep = Vector3.zero
	for _, o in EnemyService.list do
		if o ~= e and o.state ~= "Dead" then
			local d = Vector3.new(pos.X - o.root.Position.X, 0, pos.Z - o.root.Position.Z)
			local m = d.Magnitude
			local minD = e.cfg.Radius + o.cfg.Radius + 1.5
			if m > 1e-3 and m < minD then
				sep += d / m * (minD - m) / minD
			end
		end
	end
	desired += sep * 1.6
	if desired.Magnitude > 1e-3 then
		desired = desired.Unit
	end
	return desired
end

-- Begin an attack from Config.Enemy[kind].Attacks[name] against `target` (a player).
function api.startAttack(e, name, target, extra)
	local a = e.cfg.Attacks[name]
	local windup = a.windup * e.windupScale * (if e.phase >= 2 then 0.85 else 1)
	e.attack = a
	e.attackName = name
	e.target = target
	e.strikeT = now() + windup
	e.mem.attackExtra = extra
	setState(e, "Windup", { StrikeT = e.strikeT, Attack = name })
	e.threatId = ctx.Threats.strike({
		enemy = e,
		shape = a.shape,
		range = a.range,
		arc = a.arc,
		length = a.length,
		width = a.width,
		radius = a.radius,
		inner = a.inner,
		outer = a.outer,
		t = e.strikeT,
		damage = math.floor(a.damage * e.damageScale + 0.5),
		parryable = a.parryable,
		visualOnly = a.visualOnly,
		attack = name,
	})
end

------------------------------------------------------------------------ update

local function update(e, dt)
	if e.state == "Dead" then
		e.knock *= math.exp(-4 * dt)
		e.lv.PlaneVelocity = Vector2.new(e.knock.X, e.knock.Z)
		return
	end
	local t = now()
	local cfg = e.cfg
	local pos = e.root.Position
	local behavior = Behaviors[e.kind]

	if pos.Y < ArenaLayout.KillY then
		die(e, nil, "RingOut")
		return
	end

	-- damage over time
	if t < e.burnUntil and t >= e.burnNext then
		e.burnNext = t + 0.5
		EnemyService.damage(e, e.burnDmg, e.burnBy, { dot = true, stagger = 0 })
		if e.state == "Dead" then
			return
		end
	end
	-- frozen solid: no movement, every timer pauses
	if t < e.frozenUntil then
		e.stateT += dt
		e.cooldownUntil += dt
		e.stunUntil += dt
		e.flinchUntil += dt
		e.knock *= math.exp(-10 * dt)
		e.lv.PlaneVelocity = Vector2.new(e.knock.X, e.knock.Z)
		return
	end

	local timeScale = if t < e.slowUntil then 0.25 else 1
	if t < e.chillUntil then
		timeScale *= 0.65
	end
	local sdt = dt * timeScale
	local move = Vector3.zero

	local state = e.state
	if state == "Spawn" then
		if t - e.stateT >= (cfg.SpawnTime or 1) then
			setState(e, "Chase")
		end
	elseif state == "Chase" then
		if behavior then
			move = behavior.chase(e, sdt, api) or Vector3.zero
		end
	elseif state == "Windup" then
		local a = e.attack
		local progress = (t - e.stateT) / math.max(e.strikeT - e.stateT, 0.01)
		if a and progress < (a.track or 0) and e.target and ctx.Characters.isAlive(e.target) then
			local troot = ctx.Characters.rootOf(e.target)
			if troot then
				api.face(e, troot.Position, cfg.TurnSharpness * 0.9, sdt)
			end
		end
		if behavior and behavior.windup then
			move = behavior.windup(e, sdt, api) or Vector3.zero
		end
		if t >= e.strikeT then
			setState(e, "Strike")
			e.threatId = nil
			if a and a.lurch then
				e.knock += MathUtil.dirFromYaw(e.yaw) * a.lurch
			end
			if behavior and behavior.onStrike then
				behavior.onStrike(e, api)
			end
		end
	elseif state == "Strike" then
		if behavior and behavior.strike then
			move = behavior.strike(e, sdt, api) or Vector3.zero
		end
		if t - e.stateT >= (e.attack and e.attack.strike or 0.25) then
			setState(e, "Recover")
		end
	elseif state == "Recover" then
		if t - e.stateT >= (e.attack and e.attack.recover or 0.6) then
			local cd = cfg.Cooldown * (0.7 + math.random() * 0.6) * (if e.phase >= 2 then 0.75 else 1)
			e.cooldownUntil = t + cd
			setState(e, "Chase")
		end
	elseif state == "Stunned" then
		if t >= e.stunUntil then
			e.cooldownUntil = t + 0.6
			setState(e, "Chase", { Broken = false })
		end
	elseif state == "Flinch" then
		if t >= e.flinchUntil then
			setState(e, "Chase")
		end
	end

	-- slow time also stretches the state timers (and the strike the clients are waiting for)
	if timeScale < 1 then
		local lost = dt - sdt
		e.stateT += lost
		if e.strikeT and e.state == "Windup" then
			e.strikeT += lost
			e.model:SetAttribute("StrikeT", e.strikeT)
			ctx.Threats.retime(e.threatId, e.strikeT)
		end
		e.stunUntil += lost
		e.flinchUntil += lost
		e.model:SetAttribute("StateT", e.stateT)
	end

	e.knock *= math.exp(-6 * dt)
	if e.knock.Magnitude < 0.3 then
		e.knock = Vector3.zero
	end
	local v = move * timeScale + e.knock
	e.lv.PlaneVelocity = Vector2.new(v.X, v.Z)
	e.ao.CFrame = CFrame.Angles(0, e.yaw, 0)
end

function EnemyService.init(context)
	ctx = context
	folder = workspace:WaitForChild("Enemies")
	RunService.Heartbeat:Connect(function(dt)
		for _, e in EnemyService.list do
			local ok, err = pcall(update, e, dt)
			if not ok then
				warn("[Aether Forge] enemy update error: ", err)
			end
		end
	end)
end

return EnemyService
