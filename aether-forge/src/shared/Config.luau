--!nonstrict
-- Config: every tuning number for the vertical slice lives here.
-- The in-game tuning panel (press T in Studio) edits the "Feel" and "Camera" values live on the client.
-- Values the server uses (enemy timings, damage) need a restart of the play session after editing.
-- All times are in seconds, distances in studs.

local Config = {}

Config.Player = {
	MaxHP = 100,
	WalkSpeed = 21,
	-- Walk speed kept while an attack plays (small drift keeps it from feeling sticky).
	AttackWalkSpeed = 4,
	-- How fast the character turns to face its move direction (higher = snappier).
	TurnSharpness = 28,
	-- After taking a hit: short stun, then mercy invulnerability.
	HurtStun = 0.32,
	HurtIFrames = 0.75,
	HurtKnockback = 34,
	-- Soft body radius used to keep the player from walking into enemies.
	BodyRadius = 1.4,
	-- Riposte: bonus damage window after a successful parry.
	RiposteDuration = 1.6,
	RiposteDamageMult = 1.5,
}

-- Game-feel values the tuning panel exposes.
Config.Feel = {
	HitstopLight = 0.06,
	HitstopFinisher = 0.11,
	HitstopHeavy = 0.17,
	HitstopCrystal = 0.07,
	HitstopParry = 0.09,
	-- Camera trauma added per event (0..1, shake strength grows with trauma squared).
	ShakeLight = 0.22,
	ShakeFinisher = 0.4,
	ShakeHeavy = 0.72,
	ShakeParry = 0.42,
	ShakeHurt = 0.5,
	ShakeSlamWhiff = 0.3,
	-- The enemy "glint" (flash + ping) appears this long before a strike lands. Reacting to it
	-- (~0.2s human reaction) lands your parry inside the parry window.
	GlintLead = 0.38,
	-- Parry slow-motion (real seconds and time scale).
	ParrySlowmoScale = 0.22,
	ParrySlowmoDuration = 0.38,
	-- Aim assist: attacks snap toward the best enemy inside this cone.
	SoftLockRange = 15,
	SoftLockAngle = 60,
	-- Light attacks pull you toward a locked target when it is within this distance.
	LungeMagnet = 9,
	-- Inputs pressed slightly early are remembered for this long.
	InputBuffer = 0.2,
	-- Global client time scale, for inspecting animations (tuning panel "Slow-mo").
	DebugTimeScale = 1,
}

Config.Camera = {
	Distance = 40,
	MinDistance = 26,
	MaxDistance = 58,
	Pitch = 54, -- degrees down from horizontal
	FOV = 52,
	FollowSharpness = 9,
	-- The camera leads slightly toward where you are moving / aiming.
	Lead = 3.5,
	ShakeMaxOffset = 1.1,
	ShakeMaxRoll = 2.6, -- degrees
	ShakeFrequency = 22,
	TraumaDecay = 1.9,
}

-- Enemies. Every attack has the same timeline: windup (telegraph) -> strike -> recover.
-- Attack shapes: arc (in front), line (lunge), circle (around it), plus projectiles and meteors.
-- `parryable` attacks show a white glint before they land; unparryable ones glow violet: dodge them.
Config.Enemy = {
	Brute = {
		DisplayName = "Shard Brute",
		MaxHP = 120,
		MoveSpeed = 12.5,
		TurnSharpness = 7,
		Radius = 2.0,
		Mass = 30,
		Engage = 6.2,
		Cooldown = 1.1,
		-- Hits with less stagger than this don't interrupt it (light slashes only make it shudder),
		-- so you can't stun-lock a Brute: use the finisher, the Heavy Slam or a parry.
		StaggerThreshold = 0.5,
		ParryStun = 1.7,
		SpawnTime = 1.0,
		Attacks = {
			Smash = { windup = 0.72, strike = 0.25, recover = 0.75, shape = "arc", range = 7.5, arc = 110, damage = 18, parryable = true, track = 0.55, lurch = 10 },
		},
	},
	-- Fast flankers that circle you in packs and pounce.
	Skitter = {
		DisplayName = "Shard Skitter",
		MaxHP = 42,
		MoveSpeed = 21,
		TurnSharpness = 14,
		Radius = 1.4,
		Mass = 12,
		Engage = 11,
		OrbitRadius = 9,
		Cooldown = 1.9,
		StaggerThreshold = 0,
		ParryStun = 1.4,
		SpawnTime = 0.7,
		Attacks = {
			Pounce = { windup = 0.46, strike = 0.24, recover = 0.55, shape = "line", length = 9.5, width = 3.6, damage = 9, parryable = true, track = 0.6, lungeSpeed = 50 },
		},
	},
	-- Floating casters that keep their distance and fire crystal bolts. Parry a bolt to send it back.
	Caster = {
		DisplayName = "Shard Seer",
		MaxHP = 60,
		MoveSpeed = 10,
		TurnSharpness = 9,
		Radius = 1.5,
		Mass = 15,
		PreferredRange = 24,
		Cooldown = 2.4,
		BlinkCooldown = 6,
		StaggerThreshold = 0,
		ParryStun = 1.6,
		SpawnTime = 1.0,
		Attacks = {
			Bolt = { windup = 0.85, strike = 0.2, recover = 0.5, shape = "line", visualOnly = true, length = 30, width = 0.7, damage = 12, parryable = true, track = 0.75, projectile = { speed = 42, radius = 1.2, range = 70, count = 1, spread = 0 } },
			Volley = { windup = 1.05, strike = 0.25, recover = 0.7, shape = "line", visualOnly = true, length = 30, width = 0.7, damage = 10, parryable = true, track = 0.7, projectile = { speed = 38, radius = 1.1, range = 70, count = 3, spread = 20 } },
		},
	},
	-- Boss every 5 waves. Parries build its Break meter; a full meter leaves it Broken (stunned, +50% damage).
	Warden = {
		DisplayName = "The Shattered Warden",
		Boss = true,
		MaxHP = 1500,
		MoveSpeed = 9,
		TurnSharpness = 4,
		Radius = 3.8,
		Mass = 400,
		Engage = 12.5,
		Cooldown = 1.25,
		StaggerThreshold = 99,
		ParryStun = 0,
		BreakMax = 100,
		BreakParry = 34,
		BreakHeavy = 12,
		BreakLight = 3,
		BrokenTime = 4,
		SpawnTime = 2.6,
		Attacks = {
			Slam = { windup = 1.0, strike = 0.3, recover = 0.9, shape = "arc", range = 12.5, arc = 100, damage = 26, parryable = true, track = 0.6, lurch = 6 },
			Sweep = { windup = 1.1, strike = 0.5, recover = 0.8, shape = "circle", radius = 11.5, damage = 22, parryable = false, track = 0 },
			Barrage = { windup = 0.9, strike = 0.4, recover = 0.6, shape = "circle", visualOnly = true, radius = 4, damage = 18, parryable = false, track = 0, meteors = 5, meteorsPhase2 = 8, meteorRadius = 5 },
			Summon = { windup = 0.9, strike = 0.4, recover = 0.6, shape = "circle", visualOnly = true, radius = 4, damage = 0, parryable = false, track = 0 },
		},
	},
	-- Seconds the server waits for a client to report how an incoming strike resolved.
	StrikeReportTimeout = 0.45,
	-- How far the parry slow-motion reaches.
	ParrySlowRadius = 36,
}

-- Crystal nodes. Common (Aether) crystals sit on the inner rings; elemental crystals grow at the
-- risky arena edge and pay the ore that elemental upgrades need.
Config.Crystal = {
	Common = { element = "Aether", HP = 3, Ore = 3, Color = Color3.fromRGB(80, 230, 255), Respawn = 9 },
	Fire = { element = "Fire", HP = 5, Ore = 3, Color = Color3.fromRGB(255, 96, 36), Respawn = 13 },
	Storm = { element = "Storm", HP = 5, Ore = 3, Color = Color3.fromRGB(190, 120, 255), Respawn = 13 },
	Frost = { element = "Frost", HP = 5, Ore = 3, Color = Color3.fromRGB(160, 225, 255), Respawn = 13 },
	Spots = 3, -- common nodes alive at once
	ElementalSpots = 1, -- elemental nodes alive at once (2 from wave 4)
	ElementalSpotsLate = 2,
}

Config.Waves = {
	FirstDelay = 3.5,
	Breather = 12, -- time to mine and forge between waves
	SpawnInterval = 0.9,
	BossEvery = 5,
	-- Each wave spends a budget on enemies: Brute 2, Skitter pack (2) 2, Caster 2 (from wave 3).
	BudgetBase = 2.6,
	BudgetPerWave = 1.5,
	MaxAlive = 9,
	HPScale = 0.1, -- +10% HP per wave
	DamageScale = 0.04, -- +4% damage per wave
	WindupScale = 0.025, -- windups get 2.5% faster per wave
	MinWindupScale = 0.7,
}

Config.Arena = {
	Radius = 60,
}

-- Colors used across the game so the palette stays consistent.
Config.Palette = {
	Aether = Color3.fromRGB(70, 225, 255),
	AetherDeep = Color3.fromRGB(30, 120, 255),
	Ember = Color3.fromRGB(255, 136, 48),
	Molten = Color3.fromRGB(255, 78, 34),
	Gold = Color3.fromRGB(255, 214, 102),
	Danger = Color3.fromRGB(255, 60, 60),
	White = Color3.fromRGB(255, 255, 255),
}

return Config
