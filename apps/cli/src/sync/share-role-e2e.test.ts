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
type Changed = { to: string; resign: { resigned: number } | null }
type PullOut = { departed: { spaceId: string; reason: string }[] }
type SpaceList = {
	spaces: { spaceId: string; kind: string | null; role: string | null; ledger: boolean }[]
}

describe("demoting a writer to a reader", () => {
	it("a demoted ledger holder goes home, stays joined, and still reads the household", async () => {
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

		const changed = jsonOf<Changed>(
			await traj(rig, alice, [
				"sync",
				"set-role",
				"--space",
				home.spaceId,
				"--member",
				admitted.accountId,
				"--role",
				"reader",
				"--json",
			]),
			"set-role",
		)
		expect(changed.to).toBe("reader")
		expect(changed.resign?.resigned).toBeGreaterThanOrEqual(1)

		const bobPull = jsonOf<PullOut>(await traj(rig, bob, ["sync", "pull", "--json"]), "bob pull")
		expect(bobPull.departed).toEqual([])
		const bobSpaces = jsonOf<SpaceList>(
			await traj(rig, bob, ["sync", "spaces", "--json"]),
			"bob spaces",
		)
		expect(bobSpaces.spaces).toContainEqual(
			expect.objectContaining({ spaceId: home.spaceId, role: "reader", ledger: false }),
		)
		expect(bobSpaces.spaces).toContainEqual(
			expect.objectContaining({ kind: "personal", ledger: true }),
		)
		expect(await exportOf(rig, bob, "bob-after-demotion")).toContain(PRIVATE.bobMemo)

		okOut(
			await traj(rig, alice, txAdd("Food", "Cash", "12.00", "2026-03-03", PRIVATE.aliceNewMemo)),
			"alice tx",
		)
		okOut(await traj(rig, alice, ["sync", "push", "--json"]), "alice push")
		okOut(await traj(rig, bob, ["sync", "pull", "--json"]), "bob pull as reader")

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
		expect(await exportOf(rig, aliceSecond, "alice-second-final")).toContain(PRIVATE.bobMemo)

		expect(relayCounts(rig, [home.spaceId])[0]).toBeGreaterThan(0)
		const needles = [
			PRIVATE.home,
			PRIVATE.alice,
			PRIVATE.bob,
			PRIVATE.bobMemo,
			PRIVATE.aliceNewMemo,
		]
		expect(relayCounts(rig, needles)).toEqual(needles.map(() => 0))
	}, 300_000)
})
