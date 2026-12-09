import { describe, expect, test } from "bun:test"
import { formatClock } from "@trajectonomics/sync-core"
import { BASE_MS } from "./constants"
import { editLocal } from "./device-edit"
import { decide } from "./device-hold"
import { appendLogEntries } from "./device-logread"
import type { DeviceSpace } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, keyOf, logOf, modelOf, recordOf } from "./fixture"
import { buildMemberEntry } from "./member-entry"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld, startingRole } from "./world"

const SEED =
	[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((seed) => {
		const world = buildWorld(seed)
		const space = world.spaces[0]
		return (
			world.accounts.length >= 2 &&
			space !== undefined &&
			(startingRole(space, 1) === "writer" || startingRole(space, 1) === "admin")
		)
	}) ?? 1

const AT = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })

/** The owner's copy of space 0 with the genesis log and its held epochs. */
function withLog(sim: Sim, index: number): DeviceSpace {
	const space = modelOf(sim, index).spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	grantEpochs(sim, space)
	return space
}

describe("approving a hold after its author stops writing", () => {
	test("the removed author's change is refused, an honest author's in the same hold applies", () => {
		const sim = aSim(SEED)
		const device = modelOf(sim, 0)
		const space = withLog(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "mine"]])
		editLocal(device, space, sim.tick, "note", "n-2", [["body", "mine"]])
		const owner = sim.world.accounts[0]?.id ?? ""
		const victim = sim.world.accounts[1]?.id ?? ""
		space.held.push({
			tick: sim.tick,
			author: victim,
			changes: [
				{
					key: keyOf("note", "n-1"),
					seq: 7,
					author: victim,
					headN: 0,
					incoming: recordOf("note", "n-1", { body: ["victim-new", AT(BASE_MS + 600_000)] }),
				},
				{
					key: keyOf("note", "n-2"),
					seq: 9,
					author: owner,
					headN: 0,
					incoming: recordOf("note", "n-2", { body: ["owner-new", AT(BASE_MS + 600_000)] }),
				},
			],
		})
		const event: EventOf<"member"> = {
			tick: sim.tick,
			kind: "member",
			device: 0,
			space: 0,
			op: "remove",
			target: 1,
		}
		const built = buildMemberEntry(sim, device, space, event)
		if (built === undefined) throw new Error("no remove entry")
		appendLogEntries(space, [built.entry])
		expect(decide(sim, device, true, sim.tick)).toBe(true)
		expect(space.held.length).toBe(0)
		expect(sim.approveRefused).toBe(1)
		expect(space.records.get(keyOf("note", "n-1"))?.fields["body"]?.[0]).toBe("mine")
		expect(space.records.get(keyOf("note", "n-2"))?.fields["body"]?.[0]).toBe("owner-new")
	})
})
