--!nonstrict
-- TitleScreen: logo over a slow orbit of the arena, with PLAY, the permanent-perk shop (spend
-- Aether Shards), settings and a how-to-play page. Shown when you join and after every run.

local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Config = require(Shared.Config)
local Meta = require(Shared.Meta)
local Net = require(Shared.Net)

local Sfx = require(script.Parent.Sfx)
local Clock = require(script.Parent.Clock)
local CameraRig = require(script.Parent.CameraRig)
local Settings = require(script.Parent.Settings)

local TitleScreen = {}
TitleScreen.isOpen = false

local player = Players.LocalPlayer
local P = Config.Palette
local gui, playButton, statsLabel, offlineLabel, panel, panelTitle, panelBody
local perkRows = {}
local settingRows = {}
local currentPage = nil
local openedAt = 0
local hud

local function label(parent, text, size, font, color, props)
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Text = text
	l.TextSize = size
	l.Font = font or Enum.Font.GothamBold
	l.TextColor3 = color or Color3.new(1, 1, 1)
	if props then
		for k, v in props do
			l[k] = v
		end
	end
	l.Parent = parent
	return l
end

local function stroke(inst, t, c)
	local s = Instance.new("UIStroke")
	s.Thickness = t or 2
	s.Color = c or Color3.new(0, 0, 0)
	s.Parent = inst
	return s
end

local function button(parent, text, size, pos, color, onClick)
	local b = Instance.new("TextButton")
	b.Size = size
	b.Position = pos
	b.BackgroundColor3 = color
	b.BorderSizePixel = 0
	b.Text = text
	b.TextSize = 18
	b.Font = Enum.Font.GothamBlack
	b.TextColor3 = Color3.new(1, 1, 1)
	b.AutoButtonColor = true
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, 8)
	c.Parent = b
	b.Parent = parent
	b.MouseButton1Click:Connect(function()
		Sfx.play("UI")
		onClick(b)
	end)
	return b
end

local function setPage(page)
	currentPage = page
	panel.Visible = page ~= nil
	for _, r in perkRows do
		r.frame.Visible = page == "perks"
	end
	for _, r in settingRows do
		r.frame.Visible = page == "settings"
	end
	panelBody.Visible = page == "help"
	panelTitle.Text = if page == "perks" then "FORGE PERKS" elseif page == "settings" then "SETTINGS" else "HOW TO PLAY"
end

local function refresh()
	if not gui then
		return
	end
	local shards = player:GetAttribute("Shards") or 0
	local best = player:GetAttribute("BestWave") or 0
	statsLabel.Text = string.format("Best wave %d   ·   %d Aether Shards", best, shards)
	offlineLabel.Visible = player:GetAttribute("MetaOffline") == true
	for _, r in perkRows do
		local lvl = player:GetAttribute("Perk_" .. r.perk.id) or 0
		local pips = string.rep("◆", lvl) .. string.rep("◇", r.perk.max - lvl)
		r.level.Text = pips
		if lvl >= r.perk.max then
			r.buy.Text = "MAX"
			r.buy.BackgroundColor3 = Color3.fromRGB(50, 50, 64)
		else
			local cost = Meta.cost(r.perk, lvl)
			r.buy.Text = cost .. " ◆"
			r.buy.BackgroundColor3 = if shards >= cost then Color3.fromRGB(40, 120, 150) else Color3.fromRGB(60, 46, 56)
		end
	end
	local v = Settings.values
	for _, r in settingRows do
		r.value.Text = r.format(v[r.key])
	end
end

local function build()
	gui = Instance.new("ScreenGui")
	gui.Name = "AF_Title"
	gui.ResetOnSpawn = false
	gui.DisplayOrder = 30
	gui.IgnoreGuiInset = true
	gui.Parent = player:WaitForChild("PlayerGui")
	local scale = Instance.new("UIScale")
	scale.Name = "Fit"
	scale.Parent = gui

	local shade = Instance.new("Frame")
	shade.Size = UDim2.fromScale(1, 1)
	shade.BackgroundColor3 = Color3.fromRGB(6, 5, 14)
	shade.BorderSizePixel = 0
	local g = Instance.new("UIGradient")
	g.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.05),
		NumberSequenceKeypoint.new(0.45, 0.45),
		NumberSequenceKeypoint.new(1, 0.9),
	})
	g.Parent = shade
	shade.Parent = gui

	local col = Instance.new("Frame")
	col.BackgroundTransparency = 1
	col.Size = UDim2.fromOffset(520, 560)
	col.Position = UDim2.new(0, 70, 0.5, -280)
	col.Parent = gui

	local a = label(col, "AETHER", 96, Enum.Font.GothamBlack, Color3.new(1, 1, 1), {
		Size = UDim2.fromOffset(520, 96),
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local ag = Instance.new("UIGradient")
	ag.Color = ColorSequence.new(Color3.fromRGB(150, 245, 255), P.AetherDeep)
	ag.Rotation = 90
	ag.Parent = a
	stroke(a, 3, Color3.fromRGB(10, 20, 40))
	local f = label(col, "FORGE", 96, Enum.Font.GothamBlack, Color3.new(1, 1, 1), {
		Size = UDim2.fromOffset(520, 96),
		Position = UDim2.fromOffset(0, 82),
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local fg = Instance.new("UIGradient")
	fg.Color = ColorSequence.new(Color3.fromRGB(255, 230, 150), P.Ember)
	fg.Rotation = 90
	fg.Parent = f
	stroke(f, 3, Color3.fromRGB(40, 16, 6))
	label(col, "Fight.  Mine.  Forge.  Escalate.", 20, Enum.Font.GothamBold, Color3.fromRGB(210, 214, 235), {
		Size = UDim2.fromOffset(520, 24),
		Position = UDim2.fromOffset(4, 186),
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	statsLabel = label(col, "", 16, Enum.Font.GothamBlack, P.Gold, {
		Size = UDim2.fromOffset(520, 20),
		Position = UDim2.fromOffset(4, 220),
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	offlineLabel = label(col, "Progress won't be saved this session (DataStores unavailable).", 12, Enum.Font.GothamBold, Color3.fromRGB(255, 150, 150), {
		Size = UDim2.fromOffset(520, 16),
		Position = UDim2.fromOffset(4, 242),
		TextXAlignment = Enum.TextXAlignment.Left,
	})

	playButton = button(col, "PLAY", UDim2.fromOffset(300, 58), UDim2.fromOffset(4, 276), Color3.fromRGB(230, 120, 40), function()
		TitleScreen.play()
	end)
	playButton.TextSize = 26
	local pg = Instance.new("UIGradient")
	pg.Color = ColorSequence.new(Color3.fromRGB(255, 190, 90), Color3.fromRGB(220, 90, 30))
	pg.Rotation = 90
	pg.Parent = playButton
	button(col, "PERKS", UDim2.fromOffset(300, 42), UDim2.fromOffset(4, 346), Color3.fromRGB(34, 60, 90), function()
		setPage(if currentPage == "perks" then nil else "perks")
	end)
	button(col, "SETTINGS", UDim2.fromOffset(300, 42), UDim2.fromOffset(4, 396), Color3.fromRGB(40, 40, 60), function()
		setPage(if currentPage == "settings" then nil else "settings")
	end)
	button(col, "HOW TO PLAY", UDim2.fromOffset(300, 42), UDim2.fromOffset(4, 446), Color3.fromRGB(40, 40, 60), function()
		setPage(if currentPage == "help" then nil else "help")
	end)

	-- right-hand panel
	panel = Instance.new("Frame")
	panel.Size = UDim2.fromOffset(460, 470)
	panel.Position = UDim2.new(0, 640, 0.5, -235)
	panel.BackgroundColor3 = Color3.fromRGB(12, 12, 22)
	panel.BackgroundTransparency = 0.08
	panel.BorderSizePixel = 0
	local pc = Instance.new("UICorner")
	pc.CornerRadius = UDim.new(0, 12)
	pc.Parent = panel
	stroke(panel, 2, Color3.fromRGB(60, 70, 110))
	panel.Parent = gui
	panelTitle = label(panel, "", 22, Enum.Font.GothamBlack, P.Aether, {
		Size = UDim2.new(1, 0, 0, 40),
		Position = UDim2.fromOffset(0, 8),
	})

	for i, perk in Meta.perks do
		local row = Instance.new("Frame")
		row.Size = UDim2.new(1, -30, 0, 70)
		row.Position = UDim2.fromOffset(15, 52 + (i - 1) * 78)
		row.BackgroundColor3 = Color3.fromRGB(22, 22, 36)
		row.BorderSizePixel = 0
		local rc = Instance.new("UICorner")
		rc.CornerRadius = UDim.new(0, 8)
		rc.Parent = row
		row.Parent = panel
		label(row, perk.name, 17, Enum.Font.GothamBlack, Color3.new(1, 1, 1), {
			Size = UDim2.fromOffset(240, 20),
			Position = UDim2.fromOffset(12, 8),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		label(row, perk.desc .. " per level", 13, Enum.Font.GothamMedium, Color3.fromRGB(200, 205, 225), {
			Size = UDim2.fromOffset(270, 16),
			Position = UDim2.fromOffset(12, 30),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		local lvl = label(row, "", 14, Enum.Font.GothamBlack, P.Gold, {
			Size = UDim2.fromOffset(200, 16),
			Position = UDim2.fromOffset(12, 48),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		local buy = button(row, "", UDim2.fromOffset(110, 40), UDim2.new(1, -122, 0, 15), Color3.fromRGB(40, 120, 150), function()
			Net.Meta:FireServer("Buy", perk.id)
		end)
		buy.TextSize = 16
		table.insert(perkRows, { frame = row, perk = perk, level = lvl, buy = buy })
	end

	local settingDefs = {
		{ key = "shake", name = "Screen shake", cycle = { 100, 50, 0 }, format = function(v)
			return v .. "%"
		end },
		{ key = "flashes", name = "Screen flashes", cycle = { 100, 50, 0 }, format = function(v)
			return v .. "%"
		end },
		{ key = "numbers", name = "Damage numbers", cycle = { 1, 0 }, format = function(v)
			return if v == 1 then "ON" else "OFF"
		end },
		{ key = "hints", name = "Control hints", cycle = { 1, 0 }, format = function(v)
			return if v == 1 then "ON" else "OFF"
		end },
	}
	for i, def in settingDefs do
		local row = Instance.new("Frame")
		row.Size = UDim2.new(1, -30, 0, 52)
		row.Position = UDim2.fromOffset(15, 56 + (i - 1) * 62)
		row.BackgroundColor3 = Color3.fromRGB(22, 22, 36)
		row.BorderSizePixel = 0
		local rc = Instance.new("UICorner")
		rc.CornerRadius = UDim.new(0, 8)
		rc.Parent = row
		row.Parent = panel
		label(row, def.name, 17, Enum.Font.GothamBlack, Color3.new(1, 1, 1), {
			Size = UDim2.fromOffset(240, 52),
			Position = UDim2.fromOffset(14, 0),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		local value
		value = button(row, "", UDim2.fromOffset(120, 36), UDim2.new(1, -132, 0, 8), Color3.fromRGB(40, 60, 90), function()
			local cur = Settings.values[def.key]
			local idx = table.find(def.cycle, cur) or 0
			local nextV = def.cycle[idx % #def.cycle + 1]
			Settings.set(def.key, nextV)
			refresh()
		end)
		table.insert(settingRows, { frame = row, key = def.key, value = value, format = def.format })
	end

	panelBody = label(panel, table.concat({
		"<b>FIGHT</b>  Left click slashes (3-hit combo, the 3rd spins). Right click is the Heavy Slam. Space/Shift dashes through attacks.",
		"<b>PARRY</b>  Press F when an enemy flashes white. It stuns them and your next hits deal x1.5. Parry Seer bolts to send them back!",
		"<b>DODGE</b>  Violet attacks can't be parried: dash through or get out.",
		"<b>MINE</b>  Smash crystals for ore. Elemental crystals at the edge pay Fire, Storm and Frost ore.",
		"<b>FORGE</b>  Press E at the anvil to pick 1 of 3 upgrades. Two levels of one element evolve your blade.",
		"<b>ESCALATE</b>  Every 5th wave a boss arrives. Fill its Break meter with parries and slams.",
	}, "\n\n"), 14, Enum.Font.GothamMedium, Color3.fromRGB(215, 220, 238), {
		Size = UDim2.new(1, -40, 1, -70),
		Position = UDim2.fromOffset(20, 54),
		TextWrapped = true,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextYAlignment = Enum.TextYAlignment.Top,
		RichText = true,
	})
	setPage(nil)
end

function TitleScreen.open(again)
	if not gui then
		return
	end
	playButton.Text = if again then "PLAY AGAIN" else "PLAY"
	gui.Enabled = true
	TitleScreen.isOpen = true
	CameraRig.orbit = true
	openedAt = Clock.real
	if hud then
		hud.setVisible(false)
	end
	refresh()
end

function TitleScreen.play()
	if not TitleScreen.isOpen or Clock.real - openedAt < 0.3 then
		return
	end
	Net.Meta:FireServer("Ready")
	gui.Enabled = false
	TitleScreen.isOpen = false
	CameraRig.orbit = false
	CameraRig.snap()
	if hud then
		hud.setVisible(true)
	end
	Sfx.play("Wave")
end

function TitleScreen.update()
	if gui and gui.Enabled then
		local cam = workspace.CurrentCamera
		local vp = cam.ViewportSize
		gui.Fit.Scale = math.clamp(math.min(vp.X / 1280, vp.Y / 720), 0.55, 1.25)
	end
end

function TitleScreen.init(hudModule)
	hud = hudModule
	build()
	for _, attr in { "Shards", "BestWave", "MetaOffline" } do
		player:GetAttributeChangedSignal(attr):Connect(refresh)
	end
	for _, perk in Meta.perks do
		player:GetAttributeChangedSignal("Perk_" .. perk.id):Connect(refresh)
	end
	table.insert(Settings.changed, refresh)
	Net.Meta.OnClientEvent:Connect(function(kind, data)
		if kind == "Bought" then
			Sfx.play("CrystalBreak")
			refresh()
		elseif kind == "Denied" and hud then
			hud.toast(data.reason or "Can't buy that", Color3.fromRGB(255, 120, 120))
		end
	end)
	Net.Run.OnClientEvent:Connect(function(kind)
		if kind == "Reset" then
			task.delay(0.2, function()
				TitleScreen.open(true)
			end)
		end
	end)
	UserInputService.InputBegan:Connect(function(input, processed)
		if TitleScreen.isOpen and not processed and (input.KeyCode == Enum.KeyCode.Return or input.KeyCode == Enum.KeyCode.ButtonA) then
			TitleScreen.play()
		end
	end)
	TitleScreen.open(false)
end

return TitleScreen
