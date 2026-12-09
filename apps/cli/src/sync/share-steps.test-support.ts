import { type Env, jsonOf, okOut, type Rig, traj } from "./share-rig.test-support"

/** The fields of the sharing commands' `--json` answers that the journeys read. */
export type Created = { spaceId: string; kind: string; name: string }
export type Invite = {
	link: string
	inviteId: string
	role: string
	history: string
	expiresAt: number
}
export type Request = { status: string; inviteId: string; safetyCode: string }
export type SpaceRow = { spaceId: string; waiting: { inviterSafetyCode: string | null } | null }
export type Member = { role: string }

/** A device asks to join the space an invite names, under its own name, and the answer is the command's JSON. */
export async function askToJoin(
	rig: Rig,
	env: Env,
	link: string,
	myName: string,
): Promise<unknown> {
	const run = await traj(
		rig,
		env,
		["sync", "join-space", "--my-name", myName, "--json"],
		`${link}\n`,
	)
	return jsonOf(run, `join ${myName}`)
}

/**
 * The waiting space a device sees in `sync spaces`, whose inviter's safety code it reads to accept. A space appears only once
 * the device is admitted and has pulled it, so this pulls first.
 */
export async function waitingSpace(rig: Rig, env: Env, spaceId: string): Promise<SpaceRow> {
	okOut(await traj(rig, env, ["sync", "pull", "--json"]), "pull before spaces")
	const listed = await traj(rig, env, ["sync", "spaces", "--json"])
	const row = jsonOf<{ spaces: SpaceRow[] }>(listed, "spaces").spaces.find(
		(space) => space.spaceId === spaceId,
	)
	if (row === undefined) throw new Error(`no space ${spaceId} on this device`)
	return row
}

/** The pending request an invite holds, as `sync requests` lists it on the inviter's device. */
export async function requestOf(rig: Rig, env: Env, inviteId: string): Promise<Request> {
	const listed = await traj(rig, env, ["sync", "requests", "--json"])
	const requests = jsonOf<{ requests: Request[] }>(listed, "requests").requests
	const found = requests.find(
		(request) => request.inviteId === inviteId && request.status === "pending",
	)
	if (found === undefined) throw new Error(`no pending request for invite ${inviteId}`)
	return found
}

/** Names and memos the relay must never hold in plaintext, each long enough that no ciphertext holds it by chance. */
export const PRIVATE = {
	home: "Home Harbor 4417",
	plan: "Plan Summit 8820",
	alice: "Alice Harbor",
	bob: "Bob Ridge",
	carol: "Carol Lake",
	aliceMemo: "Blue Lotus deposit 7731",
	bobMemo: "Bob's lunch 4410",
	erin: "Erin Vale 5510",
	erinMemo: "Erin market 2290",
	aliceNewMemo: "Alice ferry 6604",
}

/** `traj tx add` moving `amount` from one account to another on `date`, with a memo. */
export function txAdd(
	from: string,
	to: string,
	amount: string,
	date: string,
	memo: string,
): string[] {
	return [
		"tx",
		"add",
		"--from",
		from,
		"--to",
		to,
		"--amount",
		amount,
		"--date",
		date,
		"--memo",
		memo,
	]
}
