import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
	deviceOf,
	type Env,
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
type PullOut = { departed: { spaceId: string; reason: string }[] }
type SpaceList = { spaces: { spaceId: string; kind: string | null; ledger: boolean }[] }
type Left = { spaceId: string; kind: string; ledgerMoved: boolean }
type PushOut = {
	duties: {
		rotated: { spaceId: string; n: number }[]
		resigned: { spaceId: string; resigned: number }[]
	}
}

/** One writer invite for a space, from its owner's device. */
async function inviteWriter(owner: Env, home: Created): Promise<Invite> {
	const args = ["sync", "invite", "--space", home.spaceId, "--role", "writer", "--json"]
	return jsonOf<Invite>(await traj(rig, owner, args), "invite writer")
}

/** One invitee asks, the owner admits, and the invitee accepts: the writer's ledger moves to the household. */
async function joinWriter(owner: Env, joiner: Env, invite: Invite, home: Created, name: string) {
	await askToJoin(rig, joiner, invite.link, name)
	const request = await requestOf(rig, owner, invite.inviteId)
	const admitArgs = ["sync", "admit", invite.inviteId, "--code", request.safetyCode, "--json"]
	const admitted = jsonOf<Admitted>(await traj(rig, owner, admitArgs), `admit ${name}`)
	const waiting = await waitingSpace(rig, joiner, home.spaceId)
	const code = waiting.waiting?.inviterSafetyCode ?? ""
	const acceptArgs = ["sync", "accept", home.spaceId, "--code", code, "--json"]
	okOut(await traj(rig, joiner, acceptArgs), `accept ${name}`)
	return admitted
}

describe("leaving and removal take the ledger home", () => {
	it("a removed writer keeps its ledger, and a leaver's work is re-signed after the rotate", async () => {
		const alice = await setUpDevice(rig, "alice")
		for (const [name, kind] of [
			["Cash", "asset"],
			["Food", "expense"],
		] as const) {
			okOut(
				await traj(rig, alice, ["account", "add", name, "--type", kind, "--currency", "THB"]),
				name,
			)
		}
		const createArgs = ["sync", "space", "create", "--kind", "household", "--name", PRIVATE.home]
		const home = jsonOf<Created>(
			await traj(rig, alice, [...createArgs, "--my-name", PRIVATE.alice, "--json"]),
			"space create",
		)
		const bob = await setUpDevice(rig, "bob")
		const bobAdmitted = await joinWriter(
			alice,
			bob,
			await inviteWriter(alice, home),
			home,
			PRIVATE.bob,
		)
		okOut(
			await traj(rig, bob, txAdd("Food", "Cash", "10.00", "2026-03-02", PRIVATE.bobMemo)),
			"bob tx",
		)
		okOut(await traj(rig, bob, ["sync", "push", "--json"]), "bob push")
		okOut(await traj(rig, alice, ["sync", "pull", "--json"]), "alice pull")
		const bobBefore = await exportOf(rig, bob, "bob-before")

		const removeArgs = [
			"sync",
			"remove",
			"--space",
			home.spaceId,
			"--member",
			bobAdmitted.accountId,
			"--json",
		]
		okOut(await traj(rig, alice, removeArgs), "alice removes bob")
		const bobPull = jsonOf<PullOut>(await traj(rig, bob, ["sync", "pull", "--json"]), "bob pull")
		expect(bobPull.departed).toEqual([{ spaceId: home.spaceId, reason: "removed" }])
		expect(await exportOf(rig, bob, "bob-after")).toBe(bobBefore)
		const bobSpaces = jsonOf<SpaceList>(
			await traj(rig, bob, ["sync", "spaces", "--json"]),
			"bob spaces",
		)
		expect(bobSpaces.spaces).toEqual([expect.objectContaining({ kind: "personal", ledger: true })])

		okOut(
			await traj(rig, alice, txAdd("Food", "Cash", "12.00", "2026-03-03", PRIVATE.aliceNewMemo)),
			"alice tx",
		)
		okOut(await traj(rig, alice, ["sync", "push", "--json"]), "alice push")
		okOut(await traj(rig, bob, ["sync", "pull", "--json"]), "bob second pull")
		expect(await exportOf(rig, bob, "bob-final")).not.toContain(PRIVATE.aliceNewMemo)
		okOut(await traj(rig, bob, ["sync", "push", "--json"]), "bob push after removal")

		const erin = await setUpDevice(rig, "erin")
		await joinWriter(alice, erin, await inviteWriter(alice, home), home, PRIVATE.erin)
		okOut(
			await traj(rig, erin, txAdd("Food", "Cash", "9.00", "2026-03-04", PRIVATE.erinMemo)),
			"erin tx",
		)
		const left = jsonOf<Left>(
			await traj(rig, erin, ["sync", "leave", "--space", home.spaceId, "--json"]),
			"erin leave",
		)
		expect(left).toMatchObject({ spaceId: home.spaceId, kind: "household", ledgerMoved: true })
		const erinSpaces = jsonOf<SpaceList>(
			await traj(rig, erin, ["sync", "spaces", "--json"]),
			"erin spaces",
		)
		expect(erinSpaces.spaces).toEqual([expect.objectContaining({ kind: "personal", ledger: true })])
		expect(await exportOf(rig, erin, "erin-after-leave")).toContain(PRIVATE.erinMemo)

		const pushed = jsonOf<PushOut>(
			await traj(rig, alice, ["sync", "push", "--json"]),
			"alice rotate push",
		)
		expect(pushed.duties.rotated).toContainEqual(expect.objectContaining({ spaceId: home.spaceId }))
		expect(pushed.duties.resigned.some((d) => d.spaceId === home.spaceId && d.resigned >= 1)).toBe(
			true,
		)

		const aliceSecond = await deviceOf(rig, "alice")
		okOut(await traj(rig, aliceSecond, ["init"]), "init alice second device")
		const joinArgs = ["sync", "join", "--relay", rig.relay.origin, "--json"]
		jsonOf(await traj(rig, aliceSecond, joinArgs, PASSWORD), "sync join alice second device")
		okOut(await traj(rig, aliceSecond, ["sync", "pull", "--json"]), "alice second pull")
		expect(await exportOf(rig, aliceSecond, "alice-second-final")).toContain(PRIVATE.erinMemo)

		expect(relayCounts(rig, [home.spaceId])[0]).toBeGreaterThan(0)
		const needles = Object.values(PRIVATE)
		expect(relayCounts(rig, needles)).toEqual(needles.map(() => 0))
	}, 300_000)
})
