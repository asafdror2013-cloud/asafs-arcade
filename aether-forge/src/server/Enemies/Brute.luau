--!nonstrict
-- Shard Brute: walks you down and smashes the ground in front of it. Parry the smash to stun it.

local Brute = {}

function Brute.chase(e, dt, api)
	local target, dist = api.nearestPlayer(e.root.Position)
	if not target then
		return nil
	end
	local tpos = api.rootOf(target).Position
	api.face(e, tpos, e.cfg.TurnSharpness, dt)
	if dist <= e.cfg.Engage and api.now() >= e.cooldownUntil and not api.passive() then
		api.startAttack(e, "Smash", target)
		return nil
	end
	if dist > e.cfg.Engage then
		return api.steer(e, tpos) * e.cfg.MoveSpeed
	end
	return api.steer(e, e.root.Position) * e.cfg.MoveSpeed * 0.3
end

return Brute
