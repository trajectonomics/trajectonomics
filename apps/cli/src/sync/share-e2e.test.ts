import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
	exportOf,
	jsonOf,
	okOut,
	type Rig,
	setUpDevice,
	startRig,
	stopRig,
	traj,
} from "./share-rig.test-support"
import {
	askToJoin,
	type Created,
	type Invite,
	type Member,
	requestOf,
	waitingSpace,
} from "./share-steps.test-support"

let rig: Rig

beforeAll(async () => {
	rig = await startRig()
}, 120_000)

afterAll(async () => {
	await stopRig(rig)
})

describe("sharing a household and a summary between separate accounts, on the built traj and a platform relay", () => {
	it("a household shares its ledger with a writer, through an invite, a request and an admit", async () => {
		const alice = await setUpDevice(rig, "alice")
		okOut(
			await traj(rig, alice, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"]),
			"account Cash",
		)
		okOut(
			await traj(rig, alice, ["account", "add", "Food", "--type", "expense", "--currency", "THB"]),
			"account Food",
		)
		for (const amount of ["120.50", "45.00"]) {
			const args = [
				"tx",
				"add",
				"--from",
				"Cash",
				"--to",
				"Food",
				"--amount",
				amount,
				"--date",
				"2026-03-01",
			]
			okOut(await traj(rig, alice, args), `tx add ${amount}`)
		}
		const home = jsonOf<Created>(
			await traj(rig, alice, [
				"sync",
				"space",
				"create",
				"--kind",
				"household",
				"--name",
				"Home",
				"--my-name",
				"Alice",
				"--json",
			]),
			"space create",
		)
		expect(home).toMatchObject({ kind: "household", name: "Home" })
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
		expect(invite).toMatchObject({ role: "writer", history: "all" })

		const bob = await setUpDevice(rig, "bob")
		expect(await askToJoin(rig, bob, invite.link, "Bob")).toMatchObject({
			spaceId: home.spaceId,
			status: "pending",
		})

		const request = await requestOf(rig, alice, invite.inviteId)
		const admitted = await traj(rig, alice, [
			"sync",
			"admit",
			invite.inviteId,
			"--code",
			request.safetyCode,
			"--json",
		])
		expect(jsonOf(admitted, "admit")).toMatchObject({
			spaceId: home.spaceId,
			name: "Bob",
			role: "writer",
		})

		const waiting = await waitingSpace(rig, bob, home.spaceId)
		const accept = await traj(rig, bob, [
			"sync",
			"accept",
			home.spaceId,
			"--code",
			waiting.waiting?.inviterSafetyCode ?? "",
			"--json",
		])
		expect(jsonOf(accept, "accept")).toMatchObject({
			spaceId: home.spaceId,
			kind: "household",
			role: "writer",
			ledger: true,
		})
		expect(await exportOf(rig, bob, "bob-accepted")).toBe(
			await exportOf(rig, alice, "alice-at-accept"),
		)

		const bobTx = [
			"tx",
			"add",
			"--from",
			"Food",
			"--to",
			"Cash",
			"--amount",
			"10.00",
			"--date",
			"2026-03-02",
		]
		okOut(await traj(rig, bob, bobTx), "bob tx")
		okOut(await traj(rig, bob, ["sync", "push", "--json"]), "bob push")
		okOut(await traj(rig, alice, ["sync", "pull", "--json"]), "alice pull")
		expect(await exportOf(rig, alice, "alice-pulled")).toBe(await exportOf(rig, bob, "bob-pushed"))
	}, 120_000)

	it("a summary shares its summaries with a reader, and the reader's ledger stays its own", async () => {
		const alice = await setUpDevice(rig, "alice-plan")
		const plan = jsonOf<Created>(
			await traj(rig, alice, [
				"sync",
				"space",
				"create",
				"--kind",
				"summary",
				"--name",
				"Plan",
				"--my-name",
				"Alice",
				"--json",
			]),
			"summary create",
		)
		const invite = jsonOf<Invite>(
			await traj(rig, alice, ["sync", "invite", "--space", plan.spaceId, "--json"]),
			"invite",
		)
		expect(invite.role).toBe("reader")

		const carol = await setUpDevice(rig, "carol")
		okOut(
			await traj(rig, carol, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"]),
			"carol account",
		)
		const before = await exportOf(rig, carol, "carol-before")
		await askToJoin(rig, carol, invite.link, "Carol")
		const request = await requestOf(rig, alice, invite.inviteId)
		okOut(
			await traj(rig, alice, [
				"sync",
				"admit",
				invite.inviteId,
				"--code",
				request.safetyCode,
				"--json",
			]),
			"admit carol",
		)

		const waiting = await waitingSpace(rig, carol, plan.spaceId)
		const accept = await traj(rig, carol, [
			"sync",
			"accept",
			plan.spaceId,
			"--code",
			waiting.waiting?.inviterSafetyCode ?? "",
			"--json",
		])
		expect(jsonOf(accept, "carol accept")).toMatchObject({
			kind: "summary",
			role: "reader",
			ledger: false,
		})
		expect(await exportOf(rig, carol, "carol-after")).toBe(before)

		const listed = jsonOf<{ members: Member[] }>(
			await traj(rig, alice, ["sync", "members", "--space", plan.spaceId, "--json"]),
			"members",
		)
		expect(listed.members.map((member) => member.role).sort()).toEqual(["owner", "reader"])
	}, 120_000)
})
