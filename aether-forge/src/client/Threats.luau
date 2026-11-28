--!nonstrict
-- Threats (client): draws every incoming danger and decides, for the local player, how it resolves.
--   telegraphs  arc / line / circle / ring zones that fill up as the strike approaches
--               parryable attacks flash a white glint (react to it and your parry lands)
--               unparryable ones are violet: get out or dash through
--   meteors     the Warden's barrage: a crystal falls onto each marked circle
--   projectiles Shard Seer bolts. Parry one to send it back, dash through it, or get out of the way.
-- The outcome is decided here (so it matches what you saw) and reported to the server, which checks it.

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local MathUtil = require(Shared.MathUtil)
local Net = require(Shared.Net)

local Effects = require(script.Parent.Effects)
local Sfx = require(script.Parent.Sfx)
local Clock = require(script.Parent.Clock)
local CameraRig = require(script.Parent.CameraRig)

local Threats = {}

local list = {} -- [id] = threat
local projectiles = {} -- [id] = projectile
local combat -- set in init (avoids a require cycle)

local DANGER = Config.Palette.Danger
local MOLTEN = Config.Palette.Molten
local VIOLET = Color3.fromRGB(176, 90, 255)
local SLICES = 9
local Y = 0.22

------------------------------------------------------------------------ drawing helpers

local function part(shape, color)
	local p = Effects.newPart(shape, Vector3.new(0.05, 1, 1), color, Enum.Material.Neon)
	p.Transparency = 1
	return p
end

local function hideAll(th)
	for _, p in th.parts do
		p.Transparency = 1
	end
end

local function destroy(th)
	for _, p in th.parts do
		p:Destroy()
	end
	th.parts = {}
end

local function bar(p, a, b, thick, transparency)
	p.Size = Vector3.new(thick or 0.3, 0.08, (b - a).Magnitude + 0.2)
	p.CFrame = CFrame.lookAt((a + b) / 2, b)
	p.Transparency = transparency
end

-- allocate the parts a shape needs
local function build(th)
	th.parts = {}
	th.fill = {}
	th.edge = {}
	local d = th.data
	local fillColor = if d.parryable then DANGER else VIOLET
	local edgeColor = if d.parryable then MOLTEN else VIOLET
	if d.shape == "arc" then
		for i = 1, SLICES * 2 do
			th.fill[i] = part("Wedge", fillColor)
		end
		for i = 1, SLICES + 2 do
			th.edge[i] = part("Block", edgeColor)
		end
	elseif d.shape == "line" then
		th.fill[1] = part("Block", fillColor)
		for i = 1, 4 do
			th.edge[i] = part("Block", edgeColor)
		end
	elseif d.shape == "circle" then
		th.fill[1] = part("Cylinder", fillColor)
		for i = 1, 24 do
			th.edge[i] = part("Block", edgeColor)
		end
	elseif d.shape == "ring" then
		for i = 1, 28 do
			th.fill[i] = part("Block", fillColor)
		end
		for i = 1, 56 do
			th.edge[i] = part("Block", edgeColor)
		end
	end
	for _, p in th.fill do
		table.insert(th.parts, p)
	end
	for _, p in th.edge do
		table.insert(th.parts, p)
	end
end

-- current geometry: origin/facing follow the enemy until the strike lands
local function geometry(th)
	local d = th.data
	local g = { center = d.center }
	if th.enemyRoot and th.enemyRoot.Parent then
		g.origin = th.enemyRoot.Position
		g.facing = MathUtil.flatUnit(th.enemyRoot.CFrame.LookVector)
		if not d.center then
			g.center = if d.shape == "ring" then g.origin + g.facing * (d.offset or 0) else g.origin
		end
	end
	return g
end

local function draw(th, g, progress, hot)
	local d = th.data
	local k = math.clamp(progress, 0, 1)
	local fillT = if hot then 0.32 else 0.66 - 0.22 * k
	local hotColor = if d.parryable then Color3.fromRGB(255, 232, 205) else Color3.fromRGB(230, 200, 255)
	if d.shape == "arc" and g.origin then
		local center = Vector3.new(g.origin.X, Y, g.origin.Z)
		local yaw = MathUtil.yawFromDir(g.facing)
		local half = math.rad(d.arc / 2)
		local fillR = d.range * MathUtil.Ease.outQuad(k)
		for i = 1, SLICES do
			local a0 = yaw - half + (i - 1) / SLICES * half * 2
			local a1 = yaw - half + i / SLICES * half * 2
			local w1, w2 = th.fill[i * 2 - 1], th.fill[i * 2]
			if fillR > 0.2 then
				Effects.triangle(center, center + MathUtil.dirFromYaw(a0) * fillR, center + MathUtil.dirFromYaw(a1) * fillR, w1, w2, 0.05)
				w1.Transparency, w2.Transparency = fillT, fillT
				if hot then
					w1.Color, w2.Color = hotColor, hotColor
				end
			end
			bar(th.edge[i], center + MathUtil.dirFromYaw(a0) * d.range, center + MathUtil.dirFromYaw(a1) * d.range, 0.3, 0.1)
		end
		bar(th.edge[SLICES + 1], center, center + MathUtil.dirFromYaw(yaw - half) * d.range, 0.3, 0.25)
		bar(th.edge[SLICES + 2], center, center + MathUtil.dirFromYaw(yaw + half) * d.range, 0.3, 0.25)
	elseif d.shape == "line" and g.origin then
		local o = Vector3.new(g.origin.X, Y, g.origin.Z)
		local f = g.facing
		local side = Vector3.new(-f.Z, 0, f.X)
		local len = d.length * (if d.visualOnly then 1 else MathUtil.Ease.outQuad(k))
		local fill = th.fill[1]
		fill.Size = Vector3.new(d.width, 0.06, math.max(len, 0.1))
		fill.CFrame = CFrame.lookAt(o + f * (len / 2), o + f * (len + 1))
		fill.Transparency = if d.visualOnly then 0.55 + 0.3 * (1 - k) else fillT
		if hot then
			fill.Color = hotColor
		end
		if not d.visualOnly then
			local w = d.width / 2
			bar(th.edge[1], o + side * w, o + side * w + f * d.length, 0.25, 0.15)
			bar(th.edge[2], o - side * w, o - side * w + f * d.length, 0.25, 0.15)
			bar(th.edge[3], o + side * w + f * d.length, o - side * w + f * d.length, 0.25, 0.15)
		end
	elseif d.shape == "circle" and g.center then
		local c = Vector3.new(g.center.X, Y, g.center.Z)
		local r = d.radius * MathUtil.Ease.outQuad(k)
		local fill = th.fill[1]
		fill.Size = Vector3.new(0.06, math.max(r * 2, 0.1), math.max(r * 2, 0.1))
		fill.CFrame = CFrame.new(c) * CFrame.Angles(0, 0, math.pi / 2)
		fill.Transparency = if d.visualOnly then 0.75 else fillT
		if hot then
			fill.Color = hotColor
		end
		local n = #th.edge
		for i = 1, n do
			local a0, a1 = (i - 1) / n * math.pi * 2, i / n * math.pi * 2
			bar(th.edge[i], c + Vector3.new(math.sin(a0), 0, math.cos(a0)) * d.radius, c + Vector3.new(math.sin(a1), 0, math.cos(a1)) * d.radius, 0.3, if d.visualOnly then 0.6 else 0.1)
		end
	elseif d.shape == "ring" and g.center then
		local c = Vector3.new(g.center.X, Y, g.center.Z)
		local n = #th.fill
		local mid = (d.inner + d.outer) / 2
		local width = (d.outer - d.inner) * MathUtil.Ease.outQuad(k)
		for i = 1, n do
			local a = (i - 0.5) / n * math.pi * 2
			local dir = Vector3.new(math.sin(a), 0, math.cos(a))
			local p = th.fill[i]
			p.Size = Vector3.new(2 * math.pi * mid / n * 1.05, 0.06, math.max(width, 0.1))
			p.CFrame = CFrame.lookAt(c + dir * mid, c + dir * (mid + 1))
			p.Transparency = fillT
			if hot then
				p.Color = hotColor
			end
		end
		local m = #th.edge / 2
		for ring = 0, 1 do
			local r = if ring == 0 then d.inner else d.outer
			for i = 1, m do
				local a0, a1 = (i - 1) / m * math.pi * 2, i / m * math.pi * 2
				bar(th.edge[ring * m + i], c + Vector3.new(math.sin(a0), 0, math.cos(a0)) * r, c + Vector3.new(math.sin(a1), 0, math.cos(a1)) * r, 0.3, 0.1)
			end
		end
	end
end

------------------------------------------------------------------------ geometry tests (local player)

local function inside(th, g, pos)
	local d = th.data
	local body = Config.Player.BodyRadius
	local p = Vector3.new(pos.X, 0, pos.Z)
	if d.shape == "arc" then
		local o = Vector3.new(g.origin.X, 0, g.origin.Z)
		local v = p - o
		local dist = v.Magnitude
		if dist > d.range + body then
			return false
		end
		if dist < 1.5 then
			return true
		end
		return math.deg(math.acos(math.clamp(g.facing:Dot(v / dist), -1, 1))) <= d.arc / 2
	elseif d.shape == "line" then
		local o = Vector3.new(g.origin.X, 0, g.origin.Z)
		local v = p - o
		local along = v:Dot(g.facing)
		if along < -1 or along > d.length + body then
			return false
		end
		return (v - g.facing * along).Magnitude <= d.width / 2 + body
	elseif d.shape == "circle" then
		local c = Vector3.new(g.center.X, 0, g.center.Z)
		return (p - c).Magnitude <= d.radius + body
	elseif d.shape == "ring" then
		local c = Vector3.new(g.center.X, 0, g.center.Z)
		local r = (p - c).Magnitude
		return r >= d.inner - body and r <= d.outer + body
	end
	return false
end

------------------------------------------------------------------------ meteors

local function meteor(center, t)
	local rock = Effects.newPart("Block", Vector3.new(2.4, 3.4, 2.4), VIOLET)
	rock.Transparency = 1
	local glow = Effects.newPart("Block", Vector3.new(1.4, 2.2, 1.4), Color3.new(1, 1, 1))
	glow.Transparency = 1
	local start = Vector3.new(center.X + 6, 70, center.Z + 10)
	local done = false
	local function step()
		local now = Clock.server()
		local u = 1 - (t - now) / 0.45
		if u < 0 then
			return true
		end
		if u >= 1 then
			if not done then
				done = true
				rock:Destroy()
				glow:Destroy()
				local c = Vector3.new(center.X, 0.2, center.Z)
				Effects.flash(c + Vector3.new(0, 1.5, 0), VIOLET, 9, 0.2)
				Effects.shockwave(c, 7, VIOLET, 0.35, 5)
				Effects.debris(c + Vector3.new(0, 1, 0), { VIOLET, Color3.fromRGB(60, 50, 80) }, 7, 0.9, 30)
				Effects.dust(c, 10, Color3.fromRGB(120, 100, 150))
				CameraRig.shake(0.18)
				Sfx.play("Slam", 0.5)
			end
			return false
		end
		local pos = start:Lerp(Vector3.new(center.X, 1.5, center.Z), u * u)
		rock.CFrame = CFrame.new(pos) * CFrame.Angles(u * 6, u * 4, 0)
		glow.CFrame = rock.CFrame
		rock.Transparency = 0
		glow.Transparency = 0.2
		return true
	end
	table.insert(Threats.meteors, step)
end
Threats.meteors = {}

------------------------------------------------------------------------ events

local function onThreat(data)
	local th = {
		data = data,
		start = Clock.server(),
		glinted = false,
		resolved = false,
		fadeUntil = nil,
		enemyRoot = nil,
	}
	if data.enemy then
		th.enemyRoot = data.enemy:FindFirstChild("Root")
	end
	build(th)
	list[data.id] = th
	if data.element == "Meteor" then
		meteor(data.center, data.t)
	end
end

local function boltPart(color)
	local p = Effects.newPart("Block", Vector3.new(0.9, 0.9, 2.2), color)
	local core = Effects.newPart("Block", Vector3.new(0.45, 0.45, 1.4), Color3.new(1, 1, 1))
	return p, core
end

local function onProjectile(data)
	local color = if data.hostile then Color3.fromRGB(70, 255, 210) else Config.Palette.Gold
	local p, core = boltPart(color)
	projectiles[data.id] = { data = data, part = p, core = core, color = color, resolved = not data.hostile, lastTrail = 0 }
	Effects.flash(data.origin, color, 3, 0.12)
	if data.hostile then
		Sfx.play("Glint", 0.6)
	else
		Sfx.play("SwingBig", 0.8)
	end
end

local function removeProjectile(id, pos)
	local pr = projectiles[id]
	if not pr then
		return
	end
	projectiles[id] = nil
	if pos then
		Effects.flash(pos, pr.color, 4, 0.14)
		Effects.sparks(pos, Vector3.yAxis, pr.color, 12, 0.8)
	end
	pr.part:Destroy()
	pr.core:Destroy()
end

function Threats.update(_dt)
	local now = Clock.server()
	local char = combat.character()
	local root = char and char:FindFirstChild("HumanoidRootPart")

	for id, th in list do
		local d = th.data
		if th.fadeUntil then
			if Clock.real >= th.fadeUntil then
				destroy(th)
				list[id] = nil
			end
			continue
		end
		if d.enemy and (not d.enemy.Parent or d.enemy:GetAttribute("State") == "Dead") then
			destroy(th)
			list[id] = nil
			continue
		end
		-- enemy-attached strikes follow the enemy's (possibly stretched) StrikeT
		local t = d.t
		if d.enemy then
			t = d.enemy:GetAttribute("StrikeT") or t
		end
		local g = geometry(th)
		local total = math.max(t - th.start, 0.05)
		local progress = 1 - (t - now) / total
		local hot = now >= t - Config.Feel.GlintLead
		draw(th, g, progress, hot)

		-- the glint: parryable enemy strikes flash right as you should react
		if d.parryable and d.enemy and not th.glinted and hot and th.enemyRoot then
			th.glinted = true
			local headY = d.enemy:GetAttribute("Kind") == "Warden" and 13 or 6.5
			local head = th.enemyRoot.Position + Vector3.new(0, headY - th.enemyRoot.Position.Y + 0.5, 0) + th.enemyRoot.CFrame.LookVector * -1.2
			Effects.flash(head, Color3.new(1, 1, 1), 3.4, 0.15)
			Effects.sparks(head, Vector3.yAxis, Config.Palette.Gold, 10, 0.6)
			Sfx.play("Glint")
		end

		if now >= t and not th.resolved then
			th.resolved = true
			if not d.visualOnly and root then
				local outcome = "miss"
				if g.origin or g.center then
					local isIn = inside(th, g, root.Position)
					outcome = combat.resolveThreat({
						inside = isIn,
						parryable = d.parryable,
						strikeT = t,
						sourcePos = g.origin or g.center,
						enemy = d.enemy,
						near = (root.Position - (g.origin or g.center)).Magnitude < 40,
					})
				end
				if outcome then
					Net.StrikeReport:FireServer(d.id, outcome)
				end
			end
			-- flash the zone and fade
			for _, p in th.fill do
				if p.Transparency < 1 then
					p.Color = Color3.new(1, 1, 1)
					p.Transparency = 0.25
				end
			end
			th.fadeUntil = Clock.real + 0.12
		end
	end

	-- meteors
	for i = #Threats.meteors, 1, -1 do
		if not Threats.meteors[i]() then
			table.remove(Threats.meteors, i)
		end
	end

	-- projectiles
	for id, pr in projectiles do
		local d = pr.data
		local age = now - d.t0
		local pos = d.origin + d.dir * d.speed * age
		if age * d.speed >= d.range then
			removeProjectile(id, nil)
			continue
		end
		local cf = CFrame.lookAt(pos, pos + d.dir)
		pr.part.CFrame = cf * CFrame.Angles(0, 0, Clock.real * 8)
		pr.core.CFrame = cf
		if Clock.real - pr.lastTrail > 0.03 then
			pr.lastTrail = Clock.real
			Effects.flash(pos - d.dir * 0.8, pr.color, 1.4, 0.18)
		end
		if not pr.resolved and root then
			local rp = root.Position
			local close = Vector3.new(pos.X - rp.X, 0, pos.Z - rp.Z).Magnitude <= d.radius + Config.Player.BodyRadius + 0.2 and math.abs(pos.Y - rp.Y) < 4
			if close then
				pr.resolved = true
				local outcome = combat.resolveProjectile({ parryable = d.parryable, pos = pos, dir = d.dir })
				Net.StrikeReport:FireServer(id, outcome)
				if outcome ~= "dodge" then
					removeProjectile(id, pos)
				end
			end
		end
	end
end

function Threats.init(combatModule)
	combat = combatModule
	Net.Fx.OnClientEvent:Connect(function(kind, data)
		if kind == "Threat" then
			onThreat(data)
		elseif kind == "ThreatCancel" then
			local th = list[data.id]
			if th then
				destroy(th)
				list[data.id] = nil
			end
		elseif kind == "Projectile" then
			onProjectile(data)
		elseif kind == "ProjectileEnd" then
			removeProjectile(data.id, data.pos)
		end
	end)
	Net.Run.OnClientEvent:Connect(function(kind)
		if kind == "Reset" then
			for id, th in list do
				destroy(th)
				list[id] = nil
			end
			for id in projectiles do
				removeProjectile(id, nil)
			end
		end
	end)
end

Threats.hideAll = hideAll

return Threats
