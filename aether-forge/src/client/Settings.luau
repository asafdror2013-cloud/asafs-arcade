--!nonstrict
-- Settings: player options saved with the profile (screen shake, flash intensity, damage numbers,
-- control hints). Other modules read Settings.values.

local Players = game:GetService("Players")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("AetherForge")
local Meta = require(Shared.Meta)
local Net = require(Shared.Net)

local Settings = {}
Settings.values = table.clone(Meta.settingDefaults)
Settings.changed = {}

local player = Players.LocalPlayer

function Settings.set(key, value)
	Settings.values[key] = value
	Settings.values = Meta.parseSettings(Meta.encodeSettings(Settings.values))
	Net.Meta:FireServer("Settings", Meta.encodeSettings(Settings.values))
	for _, fn in Settings.changed do
		fn(Settings.values)
	end
end

function Settings.shakeScale()
	return Settings.values.shake / 100
end

function Settings.flashScale()
	return Settings.values.flashes / 100
end

function Settings.init()
	local function read()
		local s = player:GetAttribute("Settings")
		if s then
			Settings.values = Meta.parseSettings(s)
			for _, fn in Settings.changed do
				fn(Settings.values)
			end
		end
	end
	player:GetAttributeChangedSignal("Settings"):Connect(read)
	read()
end

return Settings
