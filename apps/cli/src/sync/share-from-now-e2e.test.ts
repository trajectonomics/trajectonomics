import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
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
	PRIVATE,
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

/** The `pulled` count of a `sync pull` run, which exits 0. */
function pulledOf(run: { code: number; out: string; err: string }): number {
	return jsonOf<{ pulled: number }>(run, "pull").pulled
}

describe("a from-now join and a summary reader, on the built traj and a platform relay", () => {
	it("a from-now writer reads the household's name at accept", async () => {
		const alice = await setUpDevice(rig, "alice-from-now")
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
				"--history",
				"from-now",
				"--json",
			]),
			"invite",
		)
		expect(invite).toMatchObject({ role: "writer", history: "from-now" })

		const bob = await setUpDevice(rig, "bob-from-now")
		await askToJoin(rig, bob, invite.link, PRIVATE.bob)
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
			"admit bob",
		)
		const waiting = await waitingSpace(rig, bob, home.spaceId)
		const accept = await traj(rig, bob, [
			"sync",
			"accept",
			home.spaceId,
			"--code",
			waiting.waiting?.inviterSafetyCode ?? "",
			"--json",
		])
		expect(jsonOf(accept, "bob accept")).toMatchObject({
			spaceId: home.spaceId,
			kind: "household",
			name: PRIVATE.home,
			role: "writer",
			ledger: true,
		})
		const listed = jsonOf<{ spaces: { spaceId: string; name: string | null }[] }>(
			await traj(rig, bob, ["sync", "spaces", "--json"]),
			"bob spaces",
		)
		expect(listed.spaces.find((space) => space.spaceId === home.spaceId)?.name).toBe(PRIVATE.home)
	}, 180_000)

	it("a summary reader's push sends nothing for the summary space", async () => {
		const alice = await setUpDevice(rig, "alice-reader-push")
		const plan = jsonOf<Created>(
			await traj(rig, alice, [
				"sync",
				"space",
				"create",
				"--kind",
				"summary",
				"--name",
				PRIVATE.plan,
				"--my-name",
				PRIVATE.alice,
				"--json",
			]),
			"summary create",
		)
		const invite = jsonOf<Invite>(
			await traj(rig, alice, ["sync", "invite", "--space", plan.spaceId, "--json"]),
			"invite",
		)
		expect(invite.role).toBe("reader")

		const carol = await setUpDevice(rig, "carol-reader-push")
		await askToJoin(rig, carol, invite.link, PRIVATE.carol)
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
		okOut(
			await traj(rig, carol, [
				"sync",
				"accept",
				plan.spaceId,
				"--code",
				waiting.waiting?.inviterSafetyCode ?? "",
				"--json",
			]),
			"carol accept",
		)

		okOut(await traj(rig, alice, ["sync", "pull", "--json"]), "alice settle")
		expect(pulledOf(await traj(rig, alice, ["sync", "pull", "--json"]))).toBe(0)
		okOut(await traj(rig, carol, ["sync", "push", "--json"]), "carol push")
		expect(pulledOf(await traj(rig, alice, ["sync", "pull", "--json"]))).toBe(0)
	}, 180_000)
})
