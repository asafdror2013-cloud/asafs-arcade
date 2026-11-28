--!nonstrict
-- Shard Skitter: fast pack hunter. Circles you, then crouches and pounces in a straight line.
-- Any hit staggers it; parry the pounce and it flies back stunned.

local Skitter = {}

function Skitter.onSpawn(e)
	e.mem.orbit = if math.random() < 0.5 then 1 else -1
	e.mem.flipAt = 0
end

function Skitter.chase(e, dt, api)
	local target, dist = api.nearestPlayer(e.root.Position)
	if not target then
		return nil
	end
	local cfg = e.cfg
	local tpos = api.rootOf(target).Position
	api.face(e, tpos, cfg.TurnSharpness, dt)
	local t = api.now()
	if dist <= cfg.Engage and t >= e.cooldownUntil and not api.passive() then
		api.startAttack(e, "Pounce", target)
		return nil
	end
	if dist > cfg.OrbitRadius + 5 then
		return api.steer(e, tpos) * cfg.MoveSpeed
	end
	-- orbit around the target, keeping the radius
	if t > e.mem.flipAt then
		e.mem.flipAt = t + 1.5 + math.random() * 2
		if math.random() < 0.35 then
			e.mem.orbit = -e.mem.orbit
		end
	end
	local pos = e.root.Position
	local toT = Vector3.new(tpos.X - pos.X, 0, tpos.Z - pos.Z)
	local radial = if toT.Magnitude > 1e-3 then toT.Unit else Vector3.new(0, 0, -1)
	local tangent = Vector3.new(-radial.Z, 0, radial.X) * e.mem.orbit
	local correction = radial * math.clamp((dist - cfg.OrbitRadius) / 3, -1, 1)
	local dir = tangent + correction
	local steered = api.steer(e, pos + dir * 5)
	return steered * cfg.MoveSpeed * 0.8
end

function Skitter.onStrike(e)
	e.mem.lungeUntil = e.stateT + e.attack.strike
end

-- The pounce itself: a straight lunge along its facing.
function Skitter.strike(e, _dt, api)
	if api.now() < (e.mem.lungeUntil or 0) then
		local f = Vector3.new(-math.sin(e.yaw), 0, -math.cos(e.yaw))
		return f * e.attack.lungeSpeed
	end
	return nil
end

return Skitter
