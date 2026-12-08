import { describe, expect, test } from "bun:test"
import { replayLog } from "@trajectonomics/sync-core"
import { buildWorld, startingRole } from "./world"

describe("a run's world, from its seed", () => {
	test("the same seed gives the same world", () => {
		expect(JSON.stringify(buildWorld(12))).toBe(JSON.stringify(buildWorld(12)))
	})

	test("every world has 1 to 3 accounts, 3 to 5 devices with one of each account, and 1 or 2 spaces", () => {
		for (let seed = 1; seed <= 60; seed++) {
			const world = buildWorld(seed)
			expect(world.accounts.length).toBeGreaterThanOrEqual(1)
			expect(world.accounts.length).toBeLessThanOrEqual(3)
			expect(world.devices.length).toBeGreaterThanOrEqual(3)
			expect(world.devices.length).toBeLessThanOrEqual(5)
			expect(world.spaces.length).toBeLessThanOrEqual(2)
			for (const account of world.accounts) {
				expect(world.devices.some((device) => device.account === account.index)).toBe(true)
			}
			expect(new Set(world.devices.map((device) => device.id)).size).toBe(world.devices.length)
		}
	})

	test("every genesis log replays, and space 0 holds every account", () => {
		for (let seed = 1; seed <= 60; seed++) {
			const world = buildWorld(seed)
			for (const space of world.spaces) {
				const result = replayLog([...space.log], { spaceId: space.spaceId })
				expect(result.ok).toBe(true)
			}
			const owner = world.spaces[0]
			if (owner === undefined) throw new Error("every world has space 0")
			const everyone = world.accounts.every(
				(account) => startingRole(owner, account.index) !== undefined,
			)
			expect(everyone).toBe(true)
		}
	})
})
