--!nonstrict
-- Extra bot behaviour for the smoke test: during breathers, walk to the anvil and forge.
return function(Emu, player, stats)
	local waitUntil = 0
	stats.forgedSeen = 0
	Emu.spawnIn("client", function()
		local net = Emu.game:GetService("ReplicatedStorage"):WaitForChild("AetherNet")
		-- press PLAY on the title screen, and again after every run (buying a perk when affordable)
		Emu.task.delay(2, function()
			Emu.pressKey("Return")
		end)
		net.Run.OnClientEvent:Connect(function(kind, data)
			if kind == "Reset" then
				Emu.task.delay(1, function()
					if (player:GetAttribute("Shards") or 0) >= 30 then
						net.Meta:FireServer("Buy", "vitality")
					end
					Emu.task.wait(0.5)
					Emu.pressKey("Return")
				end)
			elseif kind == "Summary" then
				stats.lastSummary = data
			end
		end)
		net.Meta.OnClientEvent:Connect(function(kind, data)
			if kind == "Bought" then
				stats.bought = (stats.bought or 0) + 1
			end
		end)
		net.Forge.OnClientEvent:Connect(function(kind, data)
			if kind == "Forged" then
				stats.forgedSeen += 1
				stats.lastForged = data.id .. " -> " .. tostring(data.weapon)
			elseif kind == "Denied" then
				stats.denied = (stats.denied or 0) + 1
			end
		end)
	end)
	-- "zoo" mode: spawn every enemy type early (and the boss) to exercise all behaviors
	if Emu.mode == "zoo" then
		Emu.task.delay(6, function()
			Emu.spawnIn("client", function()
				local net = Emu.game:GetService("ReplicatedStorage"):WaitForChild("AetherNet")
				net.Debug:FireServer("Spawn", "Skitter")
				net.Debug:FireServer("Spawn", "Caster")
				net.Debug:FireServer("Spawn", "Warden")
				net.Debug:FireServer("Ore")
				for _, atk in { "Barrage", "Summon", "Barrage" } do
					Emu.task.wait(5)
					net.Debug:FireServer("BossAttack", atk)
				end
			end)
		end)
	end
	Emu.onBotStep = function(p, char, st)
		local phase = Emu.workspace:GetAttribute("Phase")
		local ore = p:GetAttribute("Ore") or 0
		local cost = 5 + 3 * st.forgedSeen
		if phase ~= "Breather" or ore < cost then
			return nil
		end
		local root = char.PrimaryPart
		local to = Vector3.new(-root.Position.X, 0, -root.Position.Z)
		if to.Magnitude > 7 then
			return to.Unit
		end
		if Emu.time > waitUntil then
			waitUntil = Emu.time + 0.6
			local prompt = Emu.workspace.Arena.AnvilFace.ForgePrompt
			Emu.getSignal(prompt, "Triggered"):FireCtx("server", p)
			Emu.task.delay(0.3, function()
				Emu.pressKey(if math.random() < 0.5 then "One" else "Two")
			end)
		end
		return Vector3.new(0, 0, 0)
	end
	Emu.summary = function(st)
		local s = st.lastSummary
		if s then
			print(string.format("last run summary: wave %d kills %d dmg %d combo %d bosses %d | meta: +%s shards (total %s) newBest %s",
				s.wave, s.kills, s.damage, s.bestCombo, s.bosses or 0, tostring(s.meta and s.meta.earned), tostring(s.meta and s.meta.shards), tostring(s.meta and s.meta.newBest)))
		end
		print(string.format("perks bought %d | Perk_vitality=%s MaxHP=%s Shards=%s BestWave=%s", st.bought or 0, tostring(player:GetAttribute("Perk_vitality")), tostring(player:GetAttribute("MaxHP")), tostring(player:GetAttribute("Shards")), tostring(player:GetAttribute("BestWave"))))
		print(string.format("forged %d (last: %s), denied %d, build '%s', weapon %s", st.forgedSeen, tostring(st.lastForged), st.denied or 0, tostring(player:GetAttribute("Build")), tostring(player:GetAttribute("Weapon"))))
	end
end
