--!nonstrict
-- Exports the shared game data (the same modules the Roblox version runs) to JSON for the browser
-- build. usage: luaurun export.luau <aether-forge dir> <out.json>

local ROOT, OUT = ARGS[1], ARGS[2]
local Shim = loadchunk(readfile(ROOT .. "/tools/preview/shim.luau"), "shim")()
Shim.install(_G)
Shim.tag()
local SHARED = ROOT .. "/src/shared"
local function mod(n)
	return Shim.module(SHARED .. "/" .. n)
end
local Config, Moves, Rigs, AnimCore, Clips, Arena, Upgrades, Meta =
	mod("Config"), mod("Moves"), mod("Rigs"), mod("AnimCore"), mod("Clips"), mod("ArenaLayout"), mod("Upgrades"), mod("Meta")

local function num(x)
	if x ~= x then
		error("NaN in export")
	end
	if x == math.floor(x) and math.abs(x) < 1e12 then
		return string.format("%d", x)
	end
	return string.format("%.5g", x)
end

local function kind(v)
	if type(v) == "table" then
		local mt = getmetatable(v)
		if mt and rawget(mt, "__type") then
			return rawget(mt, "__type")
		end
	end
	return type(v)
end

local enc
enc = function(v)
	local k = kind(v)
	if k == "number" then
		return num(v)
	elseif k == "string" then
		return '"' .. string.gsub(v, '[%c"\\]', function(c)
			return string.format("\\u%04x", string.byte(c))
		end) .. '"'
	elseif k == "boolean" then
		return tostring(v)
	elseif k == "nil" then
		return "null"
	elseif k == "Vector3" then
		return '{"$v":[' .. num(v.X) .. "," .. num(v.Y) .. "," .. num(v.Z) .. "]}"
	elseif k == "Color3" then
		return '{"$c":[' .. num(v.R) .. "," .. num(v.G) .. "," .. num(v.B) .. "]}"
	elseif k == "CFrame" then
		local c = { v:GetComponents() }
		local parts = {}
		for i = 1, 12 do
			parts[i] = num(c[i])
		end
		return '{"$m":[' .. table.concat(parts, ",") .. "]}"
	elseif k == "table" then
		local n = #v
		local isArray = true
		for key in v do
			if type(key) ~= "number" or key < 1 or key > n or key ~= math.floor(key) then
				isArray = false
				break
			end
		end
		local parts = {}
		if isArray and n > 0 then
			for i = 1, n do
				parts[i] = enc(v[i])
			end
			return "[" .. table.concat(parts, ",") .. "]"
		end
		local keys = {}
		for key in v do
			table.insert(keys, key)
		end
		table.sort(keys, function(a, b)
			return tostring(a) < tostring(b)
		end)
		for _, key in keys do
			local val = v[key]
			if type(val) ~= "function" then
				table.insert(parts, enc(tostring(key)) .. ":" .. enc(val))
			end
		end
		return "{" .. table.concat(parts, ",") .. "}"
	elseif k == "function" then
		return "null"
	end
	error("cannot encode " .. k)
end

local function exportPose(p)
	return { j = p.j, feet = p.feet, hand = p.hand, pole = p.pole, blade = p.blade, hilt = p.hilt }
end
local function exportClip(c)
	local keys = {}
	for i, k in c.keys do
		keys[i] = { t = k.t, ease = k.easeName, arc = k.arc == true, pose = exportPose(k.pose) }
	end
	return { length = c.length, loop = c.loop == true, keys = keys }
end
local function exportClipSet(set, base)
	local out = { base = exportPose(base), clips = {}, attackClips = set.attackClips, cycleDistance = set.cycleDistance }
	for name, c in set.clips do
		out.clips[name] = exportClip(c)
	end
	return out
end

local function exportRig(rig)
	local joints, rest = Rigs.computeJoints(rig)
	local decor = {}
	for i, d in rig.decor do
		local e = table.clone(d)
		e.offset = Rigs.decorOffset(rest, d)
		decor[i] = e
	end
	local out = table.clone(rig)
	out.decor = decor
	out.joints = joints
	out.rest = rest
	out.ik = AnimCore.ikInfo(rig, joints)
	return out
end

local upgrades = { list = {}, ElementColors = Upgrades.ElementColors, BaseCost = Upgrades.BaseCost, CostStep = Upgrades.CostStep, ElementCost = Upgrades.ElementCost }
for _, u in Upgrades.list do
	local descs = {}
	for l = 0, u.max - 1 do
		descs[l + 1] = u.desc(l)
	end
	table.insert(upgrades.list, { id = u.id, name = u.name, element = u.element, max = u.max, weight = u.weight, descs = descs })
end

local clips = {
	Player = exportClipSet(Clips.Player, Clips.Player.Ready),
	Brute = exportClipSet(Clips.Brute, Clips.Brute.Idle),
	Skitter = exportClipSet(Clips.Skitter, Clips.Skitter.Idle),
	Caster = exportClipSet(Clips.Caster, Clips.Caster.Idle),
	Warden = exportClipSet(Clips.Warden, Clips.Warden.Idle),
}
clips.Player.runBase = exportPose(Clips.Player.RunBase)

local data = {
	config = Config,
	moves = Moves,
	upgrades = upgrades,
	meta = { perks = Meta.perks, settingDefaults = Meta.settingDefaults },
	rigs = {
		Player = exportRig(Rigs.Player),
		Brute = exportRig(Rigs.Brute),
		Skitter = exportRig(Rigs.Skitter),
		Caster = exportRig(Rigs.Caster),
		Warden = exportRig(Rigs.Warden),
	},
	weapons = Rigs.Weapons,
	clips = clips,
	arena = {
		parts = Arena.build(),
		Radius = Arena.Radius,
		PlayerSpawn = Arena.PlayerSpawn,
		AnvilPos = Arena.AnvilPos,
		AnvilRadius = Arena.AnvilRadius,
		KillY = Arena.KillY,
		Portals = Arena.Portals,
		CrystalSpots = Arena.CrystalSpots,
		RiskySpots = Arena.RiskySpots,
	},
}
local json = enc(data)
writefile(OUT, json)
print("exported " .. #json .. " bytes -> " .. OUT)
