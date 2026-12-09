import { afterAll, beforeAll, describe, expect, it } from "bun:test"
import { formatInviteLink, parseInviteLink } from "@trajectonomics/sync-core"
import {
	jsonOf,
	okOut,
	type Rig,
	setUpDevice,
	startRig,
	stopRig,
	traj,
} from "./share-rig.test-support"
import { askToJoin, type Created, type Invite, requestOf } from "./share-steps.test-support"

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

describe("the sharing refusals, on the built traj and a platform relay", () => {
	it("refuses a relay mismatch, a wrong code, an invite already used, and a link whose genesis the log does not match", async () => {
		const alice = await setUpDevice(rig, "alice-refusals")
		const home = jsonOf<Created>(
			await traj(rig, alice, [
				"sync",
				"space",
				"create",
				"--kind",
				"household",
				"--name",
				"Refusals",
				"--my-name",
				"Alice",
				"--json",
			]),
			"space create",
		)
		const invite = jsonOf<Invite>(
			await traj(rig, alice, ["sync", "invite", "--space", home.spaceId, "--json"]),
			"invite",
		)

		const dave = await setUpDevice(rig, "dave")
		const elsewhere = formatInviteLink({
			...parseInviteLink(invite.link),
			relay: "https://elsewhere.example",
		})
		refusal(
			await traj(
				rig,
				dave,
				["sync", "join-space", "--my-name", "Dave", "--json"],
				`${elsewhere}\n`,
			),
			2,
			"sync_relay_mismatch",
		)

		await askToJoin(rig, dave, invite.link, "Dave")
		const request = await requestOf(rig, alice, invite.inviteId)
		refusal(
			await traj(rig, alice, ["sync", "admit", invite.inviteId, "--code", "000000", "--json"]),
			3,
			"sync_code_mismatch",
		)
		okOut(
			await traj(rig, alice, [
				"sync",
				"admit",
				invite.inviteId,
				"--code",
				request.safetyCode,
				"--json",
			]),
			"admit dave",
		)
		refusal(
			await traj(rig, alice, [
				"sync",
				"admit",
				invite.inviteId,
				"--code",
				request.safetyCode,
				"--json",
			]),
			2,
			"sync_request_unknown",
		)

		const erin = await setUpDevice(rig, "erin")
		const second = jsonOf<Invite>(
			await traj(rig, alice, ["sync", "invite", "--space", home.spaceId, "--json"]),
			"second invite",
		)
		const forged = formatInviteLink({
			...parseInviteLink(second.link),
			genesisHash: crypto.getRandomValues(new Uint8Array(32)),
		})
		await askToJoin(rig, erin, forged, "Erin")
		const erinRequest = await requestOf(rig, alice, second.inviteId)
		okOut(
			await traj(rig, alice, [
				"sync",
				"admit",
				second.inviteId,
				"--code",
				erinRequest.safetyCode,
				"--json",
			]),
			"admit erin",
		)
		// The log does not start at the link's genesis, so this device never starts the space and lists none to read a code from.
		okOut(await traj(rig, erin, ["sync", "pull", "--json"]), "erin pull")
		refusal(
			await traj(rig, erin, ["sync", "accept", home.spaceId, "--code", "000000", "--json"]),
			3,
			"sync_space_untrusted",
		)
	}, 180_000)
})
