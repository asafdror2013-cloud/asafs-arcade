--!nonstrict
-- EnemyViews: everything the player sees of an enemy body. Animation follows the server's
-- timestamped states and the current Attack (so every client agrees on timing), with local feel on
-- top: hit flash + hitstop freeze + flinch, windup glow, stun stars, status effects (burning,
-- chilled, frozen in ice), HP bar, and a death shatter in the enemy's own colors.
-- Telegraphs, the parry glint and hit resolution live in Threats.

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local Rigs = require(Shared.Rigs)
local Clips = require(Shared.Clips)
local MathUtil = require(Shared.MathUtil)

local RigAnimator = require(script.Parent.RigAnimator)
local Effects = require(script.Parent.Effects)
local Sfx = require(script.Parent.Sfx)
local Clock = require(script.Parent.Clock)
local CameraRig = require(script.Parent.CameraRig)

local EnemyViews = {}
EnemyViews.views = {} -- [model] = view

local MOLTEN = Config.Palette.Molten
local VIOLET = Color3.fromRGB(176, 90, 255)

local function makeHpBar(root, height)
	local bb = Instance.new("BillboardGui")
	bb.Name = "AF_HP"
	bb.Adornee = root
	bb.AlwaysOnTop = true
	bb.LightInfluence = 0
	bb.Size = UDim2.fromOffset(90, 9)
	bb.StudsOffset = Vector3.new(0, height, 0)
	bb.Enabled = false
	local back = Instance.new("Frame")
	back.Size = UDim2.fromScale(1, 1)
	back.BackgroundColor3 = Color3.fromRGB(20, 16, 24)
	back.BorderSizePixel = 0
	back.Parent = bb
	local trail = Instance.new("Frame")
	trail.Size = UDim2.fromScale(1, 1)
	trail.BackgroundColor3 = Color3.new(1, 1, 1)
	trail.BorderSizePixel = 0
	trail.Parent = back
	local fill = Instance.new("Frame")
	fill.Size = UDim2.fromScale(1, 1)
	fill.BackgroundColor3 = MOLTEN
	fill.BorderSizePixel = 0
	fill.Parent = back
	local stroke = Instance.new("UIStroke")
	stroke.Thickness = 1.5
	stroke.Color = Color3.new(0, 0, 0)
	stroke.Parent = back
	bb.Parent = Effects.folder()
	return { gui = bb, fill = fill, trail = trail, shown = 0, trailFrac = 1 }
end

-- the enemy's signature glow color (first neon part)
local function glowOf(model)
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d.Material == Enum.Material.Neon then
			return d.Color
		end
	end
	return MOLTEN
end

local function newView(model)
	local root = model:WaitForChild("Root", 5)
	if not root then
		return nil
	end
	local kind = model:GetAttribute("Kind") or "Brute"
	local cfg = Config.Enemy[kind]
	local rig = Rigs[kind]
	local height = rig.root.size.Y + 0.6
	local view = {
		model = model,
		root = root,
		kind = kind,
		cfg = cfg,
		clips = Clips[kind],
		boss = cfg.Boss == true,
		height = height,
		glow = glowOf(model),
		anim = RigAnimator.new(model, rig, Clips[kind]),
		hp = if cfg.Boss then nil else makeHpBar(root, height - rig.root.size.Y / 2 + 0.4),
		highlight = Instance.new("Highlight"),
		lastState = nil,
		lastAttack = nil,
		freezeUntil = 0,
		flashUntil = 0,
		stars = nil,
		dead = false,
		parts = {},
	}
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d.Transparency < 1 then
			table.insert(view.parts, d)
		end
	end
	local h = view.highlight
	h.Adornee = model
	h.FillTransparency = 1
	h.OutlineTransparency = 1
	h.DepthMode = Enum.HighlightDepthMode.Occluded
	h.Parent = model
	return view
end

local function makeStars(n)
	local stars = {}
	for i = 1, n do
		stars[i] = Effects.newPart("Block", Vector3.new(0.5, 0.5, 0.5), Config.Palette.Gold)
	end
	return stars
end

local function removeStars(view)
	if view.stars then
		for _, s in view.stars do
			s:Destroy()
		end
		view.stars = nil
	end
end

local function shatter(view)
	if view.dead then
		return
	end
	view.dead = true
	removeStars(view)
	if view.ice then
		view.ice:Destroy()
		view.ice = nil
	end
	if view.fire then
		view.fire:Destroy()
		view.fire = nil
	end
	if view.hp then
		view.hp.gui.Enabled = false
	end
	local pos = view.root.Position
	for _, p in view.parts do
		p.LocalTransparencyModifier = 1
	end
	view.highlight.Enabled = false
	local k = if view.boss then 2.2 else (view.cfg.Radius / 2)
	local glow = view.glow
	Effects.flash(pos + Vector3.new(0, 3 * k, 0), glow, 9 * k, 0.22)
	Effects.debris(pos + Vector3.new(0, 2 * k, 0), { Color3.fromRGB(42, 38, 48), Color3.fromRGB(78, 70, 78) }, math.floor(14 * math.max(k, 0.6)), 1.3 * k, 38, Enum.Material.Basalt)
	Effects.debris(pos + Vector3.new(0, 3 * k, 0), { glow }, math.floor(8 * math.max(k, 0.6)), 0.6 * k, 46)
	Effects.sparks(pos + Vector3.new(0, 3 * k, 0), Vector3.yAxis, glow, 30, 1.3)
	Effects.shockwave(Vector3.new(pos.X, 0, pos.Z), 10 * math.max(k, 0.7), glow, 0.4)
	if view.boss then
		CameraRig.shake(0.9)
		Effects.screenFlash(Color3.new(1, 1, 1), 0.3, 0.4)
	end
	Sfx.play("EnemyDie", if view.boss then 1.6 else 1)
end

-- The local player's hit landed on this enemy: flash white, freeze, flinch.
function EnemyViews.onLocalHit(model, hitstop, dirWorld, damage, isBig)
	local view = EnemyViews.views[model]
	if not view or view.dead then
		return
	end
	view.flashUntil = Clock.real + 0.07
	view.freezeUntil = Clock.real + hitstop
	view.anim:freeze(true, (if isBig then 0.35 else 0.18) * (if view.boss then 0.5 else 1))
	local local_ = view.root.CFrame:VectorToObjectSpace(dirWorld)
	view.anim:addFlinch(Vector3.new(local_.X, 0, local_.Z), (if isBig then 1.2 else 0.7) * (if view.boss then 0.3 else 1))
	if view.hp then
		view.hp.shown = 3
	end
	if damage then
		local pos = view.root.Position + Vector3.new(0, view.height - view.root.Size.Y / 2 - 1, 0)
		Effects.number(pos, tostring(math.floor(damage + 0.5)), if isBig then Config.Palette.Gold else Color3.new(1, 1, 1), isBig)
	end
end

-- clip names for the current attack: windup, strike, recover
local function attackClips(view, attack)
	local map = view.clips.attackClips
	local entry = map and attack and map[attack]
	if entry then
		return entry[1], entry[2], entry[3]
	end
	return "Windup", "Strike", "Recover"
end

local function updateStatus(view, now)
	local model = view.model
	local frozen = (model:GetAttribute("Frozen") or 0) > now
	local burning = (model:GetAttribute("Burning") or 0) > now
	local chilled = (model:GetAttribute("Chilled") or 0) > now
	if burning ~= (view.fire ~= nil) then
		if burning then
			local att = Instance.new("Attachment")
			att.Position = Vector3.new(0, 1, 0)
			att.Parent = view.root
			local pe = Instance.new("ParticleEmitter")
			pe.Texture = "rbxasset://textures/particles/fire_main.dds"
			pe.Color = ColorSequence.new(Color3.fromRGB(255, 220, 120), Color3.fromRGB(255, 70, 20))
			pe.Size = NumberSequence.new(2 * math.max(view.cfg.Radius / 2, 0.7), 0.3)
			pe.Transparency = NumberSequence.new(0.2, 1)
			pe.Speed = NumberRange.new(3, 6)
			pe.Lifetime = NumberRange.new(0.3, 0.6)
			pe.Rate = 40
			pe.LightEmission = 1
			pe.LightInfluence = 0
			pe.SpreadAngle = Vector2.new(30, 30)
			pe.Shape = Enum.ParticleEmitterShape.Box
			pe.Parent = att
			view.fire = att
		else
			view.fire:Destroy()
			view.fire = nil
		end
	end
	if frozen and not view.ice then
		local h = view.root.Size.Y + 1.6
		local ice = Effects.newPart("Block", Vector3.new(view.cfg.Radius * 2.6, h, view.cfg.Radius * 2.6), Color3.fromRGB(185, 230, 255), Enum.Material.Glass)
		ice.Transparency = 0.35
		ice.CastShadow = true
		view.ice = ice
		view.anim:freeze(true, 0)
		Effects.sparks(view.root.Position, Vector3.yAxis, Color3.fromRGB(200, 240, 255), 20, 0.8)
	elseif not frozen and view.ice then
		local p = view.root.Position
		view.ice:Destroy()
		view.ice = nil
		view.anim:freeze(false)
		Effects.debris(p + Vector3.new(0, 2, 0), { Color3.fromRGB(185, 230, 255), Color3.fromRGB(230, 248, 255) }, 10, 0.8, 26, Enum.Material.Glass)
	end
	if view.ice then
		view.ice.CFrame = CFrame.new(view.root.Position + Vector3.new(0, 0.8, 0)) * view.root.CFrame.Rotation
	end
	return frozen, chilled
end

local function updateView(view, dt, simDt)
	local model = view.model
	if not model.Parent then
		return false
	end
	local state = model:GetAttribute("State")
	if state == "Dead" then
		shatter(view)
		return true
	end
	local now = Clock.server()
	local stateT = model:GetAttribute("StateT") or now
	local elapsed = now - stateT
	local cfg = view.cfg
	local attack = model:GetAttribute("Attack")

	-- state entry
	if state ~= view.lastState then
		if view.lastState == "Stunned" then
			removeStars(view)
		end
		if state == "Stunned" then
			view.stars = makeStars(if view.boss then 5 else 3)
		end
		if state == "Strike" and (attack == "Smash" or attack == "Slam") then
			local f = MathUtil.flatUnit(view.root.CFrame.LookVector)
			local k = if view.boss then 2 else 1
			local p = Vector3.new(view.root.Position.X, 0.3, view.root.Position.Z) + f * 4 * k
			Effects.dust(p, 10 * k, nil, 1.2 * k)
			if view.boss then
				Effects.shockwave(Vector3.new(p.X, 0.2, p.Z), 10, VIOLET, 0.35, 6)
				CameraRig.shake(0.45)
			end
		end
		view.anim:stop(0.1)
		view.lastState = state
	end

	local frozen, chilled = updateStatus(view, now)

	-- hitstop or frozen: hold the pose
	if view.freezeUntil > Clock.real or frozen then
		view.anim:update(0)
	else
		if view.anim.frozen then
			view.anim:freeze(false)
		end
		local vel = view.root.AssemblyLinearVelocity
		local speed = Vector3.new(vel.X, 0, vel.Z).Magnitude
		local loco = { speed = speed }
		local windupClip, strikeClip, recoverClip = attackClips(view, attack)
		if state == "Spawn" and view.clips.clips.Spawn then
			view.anim:setTime("Spawn", elapsed / (cfg.SpawnTime or 1))
			view.anim:update(simDt, loco)
		elseif state == "Windup" then
			local strikeT = model:GetAttribute("StrikeT") or (stateT + 1)
			local u = math.clamp(elapsed / math.max(strikeT - stateT, 0.05), 0, 1)
			view.anim:setTime(windupClip, u)
			-- tremble harder as the strike approaches
			local amp = 0.12 * u * (if view.boss then 2 else 1)
			view.anim.lean = CFrame.new((math.random() - 0.5) * amp, 0, (math.random() - 0.5) * amp)
			view.anim:update(simDt, { speed = 0 })
		elseif state == "Strike" then
			view.anim.lean = CFrame.identity
			view.anim:setTime(strikeClip, elapsed)
			view.anim:update(simDt, { speed = 0 })
		elseif state == "Recover" then
			view.anim:setTime(recoverClip, elapsed)
			view.anim:update(simDt, { speed = 0 })
		elseif state == "Stunned" then
			view.anim.lean = CFrame.identity
			view.anim:update(simDt, loco, view.clips.stunned(Clock.real))
		else
			view.anim.lean = CFrame.identity
			view.anim:update(simDt, loco)
		end
	end

	-- stun stars orbit the head
	if view.stars then
		local head = view.root.Position + Vector3.new(0, view.height - view.root.Size.Y / 2 + 0.6, 0)
		local r = if view.boss then 4 else 1.8
		for i, s in view.stars do
			local a = Clock.real * 5 + i * math.pi * 2 / #view.stars
			s.CFrame = CFrame.new(head + Vector3.new(math.cos(a) * r, math.sin(a * 2) * 0.2, math.sin(a) * r)) * CFrame.Angles(a, a, 0)
		end
	end

	-- highlight: white hit flash > windup glow > stun shimmer > chill tint
	local h = view.highlight
	if Clock.real < view.flashUntil then
		h.FillColor = Color3.new(1, 1, 1)
		h.FillTransparency = 0.05
		h.OutlineTransparency = 1
	elseif state == "Windup" then
		local strikeT = model:GetAttribute("StrikeT") or now
		local u = math.clamp(1 - (strikeT - now) / 0.8, 0, 1)
		local a = cfg.Attacks[attack or ""]
		local parryable = a == nil or a.parryable
		h.FillColor = if parryable then MOLTEN else VIOLET
		h.OutlineColor = if parryable then Color3.fromRGB(255, 200, 120) else Color3.fromRGB(220, 180, 255)
		h.FillTransparency = 1 - 0.45 * u
		h.OutlineTransparency = 0.2
	elseif state == "Stunned" then
		h.FillColor = Config.Palette.Gold
		h.OutlineColor = Config.Palette.Gold
		h.FillTransparency = 0.75 + 0.15 * math.sin(Clock.real * 12)
		h.OutlineTransparency = 0.3
	elseif chilled or frozen then
		h.FillColor = Color3.fromRGB(150, 220, 255)
		h.OutlineColor = Color3.fromRGB(220, 245, 255)
		h.FillTransparency = 0.65
		h.OutlineTransparency = 0.4
	else
		h.FillTransparency = 1
		h.OutlineTransparency = 1
	end

	-- HP bar (bosses use the big bar in the HUD)
	if view.hp then
		local hp, maxHp = model:GetAttribute("HP") or 1, model:GetAttribute("MaxHP") or 1
		local frac = math.clamp(hp / maxHp, 0, 1)
		view.hp.shown -= dt
		view.hp.gui.Enabled = view.hp.shown > 0 or frac < 1
		view.hp.fill.Size = UDim2.fromScale(frac, 1)
		view.hp.trailFrac = MathUtil.damp(view.hp.trailFrac, frac, 5, dt)
		view.hp.trail.Size = UDim2.fromScale(view.hp.trailFrac, 1)
	end
	return true
end

local function cleanup(view)
	removeStars(view)
	if view.hp then
		view.hp.gui:Destroy()
	end
	if view.ice then
		view.ice:Destroy()
	end
end

function EnemyViews.update(dt, simDt)
	for model, view in EnemyViews.views do
		local ok, alive = pcall(updateView, view, dt, simDt)
		if not ok then
			warn("[Aether Forge] enemy view error: ", alive)
		end
		if not ok or not alive then
			cleanup(view)
			EnemyViews.views[model] = nil
		end
	end
end

-- Enemies still fighting (aim assist, soft collision, hit detection).
function EnemyViews.alive()
	local list = {}
	for model, view in EnemyViews.views do
		if not view.dead and model.Parent and model:GetAttribute("State") ~= "Dead" then
			table.insert(list, view)
		end
	end
	return list
end

function EnemyViews.boss()
	for model, view in EnemyViews.views do
		if view.boss and not view.dead and model.Parent then
			return view
		end
	end
	return nil
end

function EnemyViews.init()
	local folder = workspace:WaitForChild("Enemies")
	local function add(model)
		task.spawn(function()
			local view = newView(model)
			if view then
				EnemyViews.views[model] = view
			end
		end)
	end
	folder.ChildAdded:Connect(add)
	for _, m in folder:GetChildren() do
		add(m)
	end
end

return EnemyViews
