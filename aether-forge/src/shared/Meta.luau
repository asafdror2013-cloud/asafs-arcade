--!nonstrict
-- Meta: permanent progression between runs. Every run pays Aether Shards (more for deeper waves,
-- kills and bosses). Spend them at the title screen on perks that apply from your next run.
-- Also holds the player settings format (saved with the profile).

local Meta = {}

Meta.perks = {
	{ id = "vitality", name = "Vitality", max = 5, base = 30, desc = "+10 max HP" },
	{ id = "edge", name = "Keen Edge", max = 5, base = 40, desc = "+5% damage" },
	{ id = "prospector", name = "Prospector", max = 5, base = 25, desc = "Start each run with +3 Aether ore" },
	{ id = "fleet", name = "Fleet Foot", max = 3, base = 35, desc = "+4% move speed" },
	{ id = "smith", name = "Master Smith", max = 3, base = 50, desc = "Forging costs 1 less Aether ore" },
}
Meta.byId = {}
for _, p in Meta.perks do
	Meta.byId[p.id] = p
end

function Meta.cost(perk, level)
	return perk.base * (level + 1)
end

-- Shards a finished run pays.
function Meta.shardsFor(summary)
	return math.floor((summary.wave or 0) * 3 + (summary.kills or 0) / 3 + (summary.bosses or 0) * 15 + (summary.parries or 0) / 4)
end

function Meta.defaultProfile()
	return {
		version = 1,
		shards = 0,
		bestWave = 0,
		runs = 0,
		totalKills = 0,
		bosses = 0,
		perks = {},
		settings = "shake=100,numbers=1,flashes=100,hints=1",
	}
end

-- Settings: "shake=100,numbers=1,flashes=100,hints=1"
Meta.settingDefaults = { shake = 100, numbers = 1, flashes = 100, hints = 1 }

function Meta.parseSettings(s)
	local out = table.clone(Meta.settingDefaults)
	if type(s) == "string" then
		for k, v in string.gmatch(s, "(%a+)=(%d+)") do
			if out[k] ~= nil then
				out[k] = tonumber(v)
			end
		end
	end
	out.shake = math.clamp(out.shake, 0, 100)
	out.flashes = math.clamp(out.flashes, 0, 100)
	out.numbers = if out.numbers == 0 then 0 else 1
	out.hints = if out.hints == 0 then 0 else 1
	return out
end

function Meta.encodeSettings(t)
	return string.format("shake=%d,numbers=%d,flashes=%d,hints=%d", t.shake, t.numbers, t.flashes, t.hints)
end

return Meta
