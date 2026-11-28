--!nonstrict
-- Aether Forge server entry point.
-- Builds the arena and the player character, then starts the services.

local ArenaBuilder = require(script.ArenaBuilder)
local CharacterService = require(script.CharacterService)
local EnemyService = require(script.EnemyService)
local CrystalService = require(script.CrystalService)
local WaveService = require(script.WaveService)
local CombatService = require(script.CombatService)
local ForgeService = require(script.ForgeService)
local Procs = require(script.Procs)
local Threats = require(script.Threats)
local MetaService = require(script.MetaService)

ArenaBuilder.setupCollisionGroups()
ArenaBuilder.setupLighting()
ArenaBuilder.build()

local ctx = {
	Characters = CharacterService,
	Enemies = EnemyService,
	Crystals = CrystalService,
	Waves = WaveService,
	Combat = CombatService,
	Forge = ForgeService,
	Procs = Procs,
	Threats = Threats,
	Meta = MetaService,
}

CharacterService.init(ctx)
MetaService.init(ctx)
Threats.init(ctx)
EnemyService.init(ctx)
CrystalService.init(ctx)
CombatService.init(ctx)
ForgeService.init(ctx)
Procs.init(ctx)
WaveService.init(ctx)

print("[Aether Forge] server ready")
