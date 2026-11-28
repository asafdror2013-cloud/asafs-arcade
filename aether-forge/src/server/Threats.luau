--!nonstrict
-- Threats: every danger that can hit a player goes through here.
--   strikes      shaped hit zones that land at a scheduled server time t
--                  arc    { range, arc }              in front of an enemy (follows its facing)
--                  line   { length, width }           a lunge / charge along an enemy's facing
--                  circle { radius, center? }         around an enemy, or a fixed spot (meteors)
--                  ring   { inner, outer, center }    a shockwave band you dash through
--   projectiles  bolts that travel; parrying one sends it back at its caster
--
-- Clients get a "Threat"/"Projectile" Fx when one is created, draw the telegraph, and the moment it
-- lands they decide parry / dodge / hurt for themselves and report it. The server checks the claim
-- against the parry/dash timestamps it saw, and checks range itself if no report arrives.

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local Moves = require(Shared.Moves)
local MathUtil = require(Shared.MathUtil)
local Net = require(Shared.Net)

local Threats = {}

local ctx
local nextId = 0
local strikes = {} -- [id] = threat
local projectiles = {} -- [id] = projectile
local early = {} -- [id] = { [player] = outcome }

local function now()
	return workspace:GetServerTimeNow()
end

local function newId()
	nextId += 1
	return nextId
end

local function enemyYaw(e)
	return e.yaw
end

-- Snapshot the geometry when the strike lands.
local function snapshot(th)
	local e = th.enemy
	if e then
		th.origin = e.root.Position
		th.facing = MathUtil.dirFromYaw(enemyYaw(e))
		if th.shape == "circle" and not th.fixedCenter then
			th.center = th.origin
		end
		if th.shape == "ring" and not th.fixedCenter then
			th.center = th.origin + th.facing * (th.offset or 0)
		end
	end
end

-- Is `pos` inside the threat? `slack` grows (+) or shrinks (-) the zone.
local function inside(th, pos, slack)
	local body = Config.Player.BodyRadius
	local flatP = Vector3.new(pos.X, 0, pos.Z)
	if th.shape == "arc" then
		local o = Vector3.new(th.origin.X, 0, th.origin.Z)
		local d = flatP - o
		local dist = d.Magnitude
		if dist > th.range + body + slack then
			return false
		end
		if dist < 1.5 then
			return true
		end
		local ang = math.deg(math.acos(math.clamp(th.facing:Dot(d / dist), -1, 1)))
		return ang <= th.arc / 2 + math.max(slack, 0) * 4
	elseif th.shape == "line" then
		local o = Vector3.new(th.origin.X, 0, th.origin.Z)
		local d = flatP - o
		local along = d:Dot(th.facing)
		if along < -1 or along > th.length + body + slack then
			return false
		end
		local side = (d - th.facing * along).Magnitude
		return side <= th.width / 2 + body + slack
	elseif th.shape == "circle" then
		local c = Vector3.new(th.center.X, 0, th.center.Z)
		return (flatP - c).Magnitude <= th.radius + body + slack
	elseif th.shape == "ring" then
		local c = Vector3.new(th.center.X, 0, th.center.Z)
		local r = (flatP - c).Magnitude
		return r >= th.inner - body - slack and r <= th.outer + body + slack
	end
	return false
end
Threats.inside = inside

-- spec = { enemy?, shape, range/arc/length/width/radius/inner/outer/center/offset, t, damage,
--          parryable, attack, visualOnly, fixedCenter }
function Threats.strike(spec)
	local id = newId()
	local th = table.clone(spec)
	th.id = id
	th.fired = false
	th.resolved = {}
	th.candidates = {}
	if th.center then
		th.fixedCenter = true
	end
	strikes[id] = th
	Net.Fx:FireAllClients("Threat", {
		id = id,
		enemy = if spec.enemy then spec.enemy.model else nil,
		shape = spec.shape,
		range = spec.range,
		arc = spec.arc,
		length = spec.length,
		width = spec.width,
		radius = spec.radius,
		inner = spec.inner,
		outer = spec.outer,
		center = spec.center,
		offset = spec.offset,
		t = spec.t,
		parryable = spec.parryable == true,
		visualOnly = spec.visualOnly == true,
		attack = spec.attack,
		element = spec.element,
	})
	return id
end

function Threats.cancel(id)
	if id and strikes[id] and not strikes[id].fired then
		strikes[id] = nil
		early[id] = nil
		Net.Fx:FireAllClients("ThreatCancel", { id = id })
	end
end

-- An enemy-attached strike follows the enemy's StrikeT (slow-motion and chill stretch it).
function Threats.retime(id, t)
	local th = strikes[id]
	if th and not th.fired then
		th.t = t
	end
end

local function resolve(th, player, outcome)
	if th.resolved[player] then
		return
	end
	th.resolved[player] = true
	if th.visualOnly then
		return
	end
	local chars = ctx.Characters
	local st = chars.state[player]
	if not st or not chars.isAlive(player) then
		return
	end
	local e = th.enemy
	if e and e.state == "Dead" then
		return
	end
	local root = chars.rootOf(player)
	local strikeT = th.t

	if outcome == "parry" then
		local d = strikeT - st.lastParryT
		if th.parryable and d >= -0.08 and d <= Moves.Parry.active[2] + st.stats.parryBonus + 0.15 then
			if e then
				ctx.Enemies.onParried(e, player, th)
			end
			return
		end
		outcome = "hurt"
	elseif outcome == "dodge" then
		local d = strikeT - st.lastDashT
		if (d >= -0.08 and d <= Moves.Dash.iframes[2] + 0.15) or strikeT < st.hurtUntil + 0.1 then
			return
		end
		outcome = "hurt"
	elseif outcome == "miss" or outcome == "timeout" then
		if not root then
			return
		end
		-- accept a miss unless the player is clearly deep inside the zone
		local slack = if outcome == "timeout" then 0.5 else -2.5
		if not inside(th, root.Position, slack) then
			return
		end
		local d = strikeT - st.lastDashT
		if d >= -0.08 and d <= Moves.Dash.iframes[2] + 0.15 then
			return
		end
		outcome = "hurt"
	end
	if outcome == "hurt" then
		chars.damage(player, th.damage, th.origin or th.center)
	end
end

local function fire(th)
	th.fired = true
	snapshot(th)
	if not th.visualOnly then
		for _, p in ctx.Characters.alivePlayers() do
			local root = ctx.Characters.rootOf(p)
			if root and inside(th, root.Position, 4) then
				th.candidates[p] = true
			end
		end
	end
	local pre = early[th.id]
	if pre then
		for p, outcome in pre do
			resolve(th, p, outcome)
		end
		early[th.id] = nil
	end
end

------------------------------------------------------------------------ projectiles

-- spec = { owner = enemy, origin, dir, speed, range, radius, damage, parryable, element }
function Threats.projectile(spec)
	local id = newId()
	local pr = table.clone(spec)
	pr.id = id
	pr.t0 = now()
	pr.hostile = spec.hostile ~= false
	pr.resolved = {}
	projectiles[id] = pr
	Net.Fx:FireAllClients("Projectile", {
		id = id,
		origin = pr.origin,
		dir = pr.dir,
		speed = pr.speed,
		range = pr.range,
		radius = pr.radius,
		t0 = pr.t0,
		hostile = pr.hostile,
		parryable = pr.parryable == true,
		element = pr.element,
	})
	return id
end

local function endProjectile(pr, pos)
	projectiles[pr.id] = nil
	Net.Fx:FireAllClients("ProjectileEnd", { id = pr.id, pos = pos })
end

local function projectilePos(pr, t)
	return pr.origin + pr.dir * pr.speed * (t - pr.t0)
end

local function onProjectileReport(player, pr, outcome)
	if pr.resolved[player] or not pr.hostile then
		return
	end
	local chars = ctx.Characters
	local st = chars.state[player]
	local root = chars.rootOf(player)
	if not st or not root or not chars.isAlive(player) then
		return
	end
	local t = now()
	-- the claim must be about a bolt that is actually near the player
	local pos = projectilePos(pr, t)
	if (pos - root.Position).Magnitude > 16 and (projectilePos(pr, t - 0.25) - root.Position).Magnitude > 16 then
		return
	end
	pr.resolved[player] = true
	if outcome == "parry" then
		if pr.parryable and t - st.lastParryT <= Moves.Parry.active[2] + st.stats.parryBonus + 0.3 then
			-- send it back where it came from, three times as strong
			endProjectile(pr, root.Position)
			local target = pr.owner and pr.owner.state ~= "Dead" and pr.owner.root.Position
			local dir = if target then MathUtil.flatUnit(target - root.Position, -pr.dir) else -pr.dir
			Threats.projectile({
				owner = nil,
				by = player,
				origin = Vector3.new(root.Position.X, pr.origin.Y, root.Position.Z) + dir * 2,
				dir = dir,
				speed = pr.speed * 1.4,
				range = 70,
				radius = pr.radius + 0.6,
				damage = pr.damage * 3 + 10,
				hostile = false,
				parryable = false,
				element = pr.element,
			})
			Net.Fx:FireAllClients("Deflect", { player = player, pos = root.Position })
			st.run.parries += 1
			return
		end
		outcome = "hurt"
	elseif outcome == "dodge" then
		if t - st.lastDashT <= Moves.Dash.iframes[2] + 0.3 or t < st.hurtUntil + 0.1 then
			return
		end
		outcome = "hurt"
	end
	if outcome == "hurt" then
		chars.damage(player, pr.damage, root.Position - pr.dir * 3)
		endProjectile(pr, root.Position)
	end
end

local function updateProjectiles()
	local t = now()
	for id, pr in projectiles do
		local pos = projectilePos(pr, t)
		if (pos - pr.origin).Magnitude >= pr.range or math.abs(pos.X) > 200 or math.abs(pos.Z) > 200 then
			projectiles[id] = nil
		elseif not pr.hostile then
			-- reflected bolts hit enemies
			for _, e in ctx.Enemies.list do
				if e.state ~= "Dead" and (Vector3.new(e.root.Position.X - pos.X, 0, e.root.Position.Z - pos.Z)).Magnitude <= pr.radius + e.cfg.Radius then
					ctx.Enemies.damage(e, pr.damage, pr.by, {
						knockDir = pr.dir,
						knockback = 30,
						stagger = 0.8,
						breaksWindup = true,
						hitstop = 0,
						proc = true,
					})
					endProjectile(pr, pos)
					break
				end
			end
		end
	end
end

------------------------------------------------------------------------ reports

function Threats.report(player, id, outcome)
	if typeof(id) ~= "number" then
		return
	end
	if outcome ~= "parry" and outcome ~= "dodge" and outcome ~= "hurt" and outcome ~= "miss" then
		return
	end
	local pr = projectiles[id]
	if pr then
		onProjectileReport(player, pr, outcome)
		return
	end
	local th = strikes[id]
	if not th then
		return
	end
	if th.fired then
		resolve(th, player, outcome)
	else
		early[id] = early[id] or {}
		early[id][player] = outcome
	end
end

function Threats.reset()
	for id in strikes do
		Net.Fx:FireAllClients("ThreatCancel", { id = id })
	end
	table.clear(strikes)
	table.clear(projectiles)
	table.clear(early)
end

function Threats.update()
	local t = now()
	for id, th in strikes do
		if not th.fired then
			if th.enemy and th.enemy.state == "Dead" then
				Threats.cancel(id)
			elseif t >= th.t then
				fire(th)
			end
		elseif t - th.t > Config.Enemy.StrikeReportTimeout then
			for p in th.candidates do
				if not th.resolved[p] then
					resolve(th, p, "timeout")
				end
			end
			strikes[id] = nil
		end
	end
	updateProjectiles()
end

function Threats.init(context)
	ctx = context
	game:GetService("RunService").Heartbeat:Connect(Threats.update)
	Net.StrikeReport.OnServerEvent:Connect(function(player, id, outcome)
		Threats.report(player, id, outcome)
	end)
end

return Threats
