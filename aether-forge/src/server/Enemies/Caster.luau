--!nonstrict
-- Shard Seer: floats at range, strafes, and fires crystal bolts (every third cast a volley of three).
-- Get close and it blinks away. Parry a bolt to send it back at the Seer.

local MathUtil = require(game:GetService("ReplicatedStorage"):WaitForChild("AetherForge").MathUtil)

local Caster = {}

function Caster.onSpawn(e)
	e.mem.casts = 0
	e.mem.blinkReady = 0
	e.mem.strafe = if math.random() < 0.5 then 1 else -1
end

local function blink(e, api, awayFrom)
	local pos = e.root.Position
	local best, bestScore = nil, -math.huge
	for _ = 1, 12 do
		local a = math.random() * math.pi * 2
		local r = 16 + math.random() * 10
		local p = Vector3.new(awayFrom.X + math.sin(a) * r, 0, awayFrom.Z + math.cos(a) * r)
		if Vector3.new(p.X, 0, p.Z).Magnitude < 50 and Vector3.new(p.X, 0, p.Z).Magnitude > 8 then
			local score = (p - awayFrom).Magnitude - (p - pos).Magnitude * 0.2
			if score > bestScore then
				best, bestScore = p, score
			end
		end
	end
	if not best then
		return
	end
	local from = pos
	e.model:PivotTo(CFrame.new(best.X, e.root.Size.Y / 2 + 0.05, best.Z) * CFrame.Angles(0, e.yaw, 0))
	e.root.AssemblyLinearVelocity = Vector3.zero
	e.knock = Vector3.zero
	api.Net.Fx:FireAllClients("Blink", { from = from, to = e.root.Position })
end

function Caster.chase(e, dt, api)
	local target, dist = api.nearestPlayer(e.root.Position)
	if not target then
		return nil
	end
	local cfg = e.cfg
	local tpos = api.rootOf(target).Position
	local t = api.now()
	api.face(e, tpos, cfg.TurnSharpness, dt)
	if dist < 9 and t >= e.mem.blinkReady then
		e.mem.blinkReady = t + cfg.BlinkCooldown
		blink(e, api, tpos)
		e.cooldownUntil = math.max(e.cooldownUntil, t + 0.6)
		return nil
	end
	if t >= e.cooldownUntil and dist < 44 and not api.passive() then
		e.mem.casts += 1
		api.startAttack(e, if e.mem.casts % 3 == 0 then "Volley" else "Bolt", target)
		return nil
	end
	local pos = e.root.Position
	if dist < cfg.PreferredRange - 5 then
		return api.steer(e, tpos, true) * cfg.MoveSpeed
	elseif dist > cfg.PreferredRange + 6 then
		return api.steer(e, tpos) * cfg.MoveSpeed
	end
	local toT = MathUtil.flatUnit(tpos - pos)
	local tangent = Vector3.new(-toT.Z, 0, toT.X) * e.mem.strafe
	return api.steer(e, pos + tangent * 5) * cfg.MoveSpeed * 0.6
end

function Caster.onStrike(e, api)
	local a = e.attack
	local proj = a.projectile
	local target = e.target
	local troot = target and api.rootOf(target)
	local origin = e.root.Position + Vector3.new(0, 0.8, 0) + MathUtil.dirFromYaw(e.yaw) * 1.6
	local baseYaw = e.yaw
	if troot then
		baseYaw = MathUtil.yawFromDir(MathUtil.flatUnit(troot.Position - origin))
	end
	for i = 1, proj.count do
		local offset = (i - (proj.count + 1) / 2) * math.rad(proj.spread)
		local dir = MathUtil.dirFromYaw(baseYaw + offset)
		api.threats().projectile({
			owner = e,
			origin = Vector3.new(origin.X, 2.6, origin.Z),
			dir = dir,
			speed = proj.speed,
			range = proj.range,
			radius = proj.radius,
			damage = math.floor(a.damage * e.damageScale + 0.5),
			parryable = true,
			element = "Aether",
		})
	end
end

return Caster
