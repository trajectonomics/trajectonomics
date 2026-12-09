import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import {
	type Env,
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

/** The text and exit code of a run that is expected to refuse: its error code must appear in its output. */
function refusal(
	run: { code: number; out: string; err: string },
	exit: number,
	code: string,
): void {
	expect(run.code).toBe(exit)
	expect(`${run.out}${run.err}`).toContain(code)
}

/** A household, its invite, and the inviter's device, made by `name`'s device. */
async function householdInvite(
	name: string,
): Promise<{ owner: Env; home: Created; invite: Invite }> {
	const owner = await setUpDevice(rig, name)
	const home = jsonOf<Created>(
		await traj(rig, owner, [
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
		await traj(rig, owner, ["sync", "invite", "--space", home.spaceId, "--json"]),
		"invite",
	)
	return { owner, home, invite }
}

describe("the sharing refusals, round two, on the built traj and a platform relay", () => {
	it("refuses an accept with a wrong safety code", async () => {
		const { owner, home, invite } = await householdInvite("alice-wrong-code")
		const bob = await setUpDevice(rig, "bob-wrong-code")
		await askToJoin(rig, bob, invite.link, PRIVATE.bob)
		const request = await requestOf(rig, owner, invite.inviteId)
		okOut(
			await traj(rig, owner, [
				"sync",
				"admit",
				invite.inviteId,
				"--code",
				request.safetyCode,
				"--json",
			]),
			"admit bob",
		)
		await waitingSpace(rig, bob, home.spaceId)
		refusal(
			await traj(rig, bob, ["sync", "accept", home.spaceId, "--code", "000000", "--json"]),
			3,
			"sync_code_mismatch",
		)
	}, 180_000)

	it("refuses a household accept into a ledger that already has rows, and changes nothing", async () => {
		const { owner, home, invite } = await householdInvite("alice-full-ledger")
		const bob = await setUpDevice(rig, "bob-full-ledger")
		okOut(
			await traj(rig, bob, ["account", "add", "Cash", "--type", "asset", "--currency", "THB"]),
			"bob account",
		)
		const before = await exportOf(rig, bob, "bob-full-before")
		await askToJoin(rig, bob, invite.link, PRIVATE.bob)
		const request = await requestOf(rig, owner, invite.inviteId)
		okOut(
			await traj(rig, owner, [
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
		refusal(
			await traj(rig, bob, [
				"sync",
				"accept",
				home.spaceId,
				"--code",
				waiting.waiting?.inviterSafetyCode ?? "",
				"--json",
			]),
			2,
			"sync_join_needs_empty_ledger",
		)
		expect(await exportOf(rig, bob, "bob-full-after")).toBe(before)
	}, 180_000)
})
