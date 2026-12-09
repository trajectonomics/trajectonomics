import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
	deviceOf,
	exportOf,
	jsonOf,
	okOut,
	PASSWORD,
	type Rig,
	relayCounts,
	setUpDevice,
	startRig,
	stopRig,
	traj,
} from "./share-rig.test-support"
import {
	askToJoin,
	type Created,
	type Invite,
	PRIVATE,
	requestOf,
	txAdd,
	waitingSpace,
} from "./share-steps.test-support"

let rig: Rig

beforeAll(async () => {
	rig = await startRig()
}, 120_000)

afterAll(async () => {
	await stopRig(rig)
})

type Admitted = { accountId: string }
type DryRun = {
	dryRun: boolean
	records: { type: string; id: string; deleted: boolean }[]
	skipped: number
	unreadable: number
}
type Removed = { name: string | null; resign: { resigned: number } }

describe("removing a member and re-signing what they wrote", () => {
	it("a removed writer's transaction reaches a fresh device of the remover, re-signed under the new epoch", async () => {
		const alice = await setUpDevice(rig, "alice")
		okOut(
			await traj(rig, alice, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"]),
			"account Cash",
		)
		okOut(
			await traj(rig, alice, ["account", "add", "Food", "--type", "expense", "--currency", "THB"]),
			"account Food",
		)
		const home = jsonOf<Created>(
			await traj(rig, alice, [
				"sync",
				"space",
				"create",
				"--kind",
				"household",
				"--name",
				PRIVATE.home,
				"--my-name",
				PRIVATE.alice,
				"--json",
			]),
			"space create",
		)
		const invite = jsonOf<Invite>(
			await traj(rig, alice, [
				"sync",
				"invite",
				"--space",
				home.spaceId,
				"--role",
				"writer",
				"--json",
			]),
			"invite",
		)
		const bob = await setUpDevice(rig, "bob")
		await askToJoin(rig, bob, invite.link, PRIVATE.bob)
		const request = await requestOf(rig, alice, invite.inviteId)
		const admitted = jsonOf<Admitted>(
			await traj(rig, alice, [
				"sync",
				"admit",
				invite.inviteId,
				"--code",
				request.safetyCode,
				"--json",
			]),
			"admit",
		)
		const waiting = await waitingSpace(rig, bob, home.spaceId)
		okOut(
			await traj(rig, bob, [
				"sync",
				"accept",
				home.spaceId,
				"--code",
				waiting.waiting?.inviterSafetyCode ?? "",
				"--json",
			]),
			"bob accept",
		)
		okOut(
			await traj(rig, bob, txAdd("Food", "Cash", "10.00", "2026-03-02", PRIVATE.bobMemo)),
			"bob tx",
		)
		okOut(await traj(rig, bob, ["sync", "push", "--json"]), "bob push")
		okOut(await traj(rig, alice, ["sync", "pull", "--json"]), "alice pull")

		const dry = jsonOf<DryRun>(
			await traj(rig, alice, [
				"sync",
				"remove",
				"--space",
				home.spaceId,
				"--member",
				admitted.accountId,
				"--dry-run",
				"--json",
			]),
			"remove --dry-run",
		)
		expect(dry.dryRun).toBe(true)
		expect(dry.records.some((record) => record.type === "ledger.transaction")).toBe(true)
		expect(dry.skipped).toBe(0)
		expect(dry.unreadable).toBe(0)

		const removed = jsonOf<Removed>(
			await traj(rig, alice, [
				"sync",
				"remove",
				"--space",
				home.spaceId,
				"--member",
				admitted.accountId,
				"--json",
			]),
			"remove",
		)
		expect(removed.name).toBe(PRIVATE.bob)
		expect(removed.resign.resigned).toBeGreaterThanOrEqual(1)

		const aliceSecond = await deviceOf(rig, "alice")
		okOut(await traj(rig, aliceSecond, ["init"]), "init alice second device")
		jsonOf(
			await traj(
				rig,
				aliceSecond,
				["sync", "join", "--relay", rig.relay.origin, "--json"],
				PASSWORD,
			),
			"sync join alice second device",
		)
		okOut(await traj(rig, aliceSecond, ["sync", "pull", "--json"]), "alice second pull")
		const aliceExport = await exportOf(rig, alice, "alice-final")
		const secondExport = await exportOf(rig, aliceSecond, "alice-second-final")
		expect(secondExport).toContain(PRIVATE.bobMemo)
		expect(secondExport).toBe(aliceExport)

		expect(relayCounts(rig, [home.spaceId])[0]).toBeGreaterThan(0)
		const needles = [PRIVATE.home, PRIVATE.alice, PRIVATE.bob, PRIVATE.bobMemo]
		expect(relayCounts(rig, needles)).toEqual(needles.map(() => 0))
	}, 180_000)
})
