import {
	encryptRecord,
	formatClock,
	fromHex,
	type Identity,
	type JsonObject,
	makeIdentity,
	type PulledChange,
	signChange,
	toHex,
} from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { cryptoRandom } from "../random"
import { type Loaded, loadSpace } from "./load"
import { appendEntry } from "./member-entry"
import type { RelayPack } from "./member-relay.test-support"
import { depsOf, type Session } from "./session"
import { createSpace } from "./space-create"
import { device } from "./triggers-shared.test-support"

export function must<T>(value: T | AppError): T {
	if (isAppError(value)) throw new Error(`the call was refused: ${value.body.code}`)
	return value as T
}

/** How a fixture relay answers the next pushes: a stale, a refused cause, a refusal, or a cut-off re-sign. */

export async function householdWithBob(
	pack: RelayPack,
): Promise<{ readonly session: Session; readonly spaceId: string; readonly bob: Identity }> {
	const session = await device(pack.relay)
	const made = must(
		await createSpace(session, { kind: "household", name: "Home", myName: "Ann", summaries: [] }),
	)
	pack.spaceId = made.spaceId
	const bob = makeIdentity(cryptoRandom)
	must(
		await appendEntry(session, made.spaceId, "add", {
			account_id: "bob",
			public_keys: { x25519: toHex(bob.x25519Public), ed25519: toHex(bob.ed25519Public) },
			role: "writer",
			history: "all",
		}),
	)
	return { session, spaceId: made.spaceId, bob }
}

/** Epoch 1's keys and the log head after `bob` was added: what a change of his at that head seals and signs under. */
export async function epochOneOf(
	session: Session,
	spaceId: string,
): Promise<{
	readonly keys: { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }
	readonly head: string
}> {
	const loaded = must(await loadSpace(session.db, spaceId, session.keys, depsOf(session))) as Loaded
	const keys = loaded.state.keys.get(1)
	if (keys === undefined) throw new Error("the fixture holds no epoch 1 keys")
	return { keys, head: loaded.state.logState.head }
}

const CLOCK = formatClock({
	ms: Date.parse("2026-01-02T00:00:00.000Z"),
	counter: 0,
	device: "00000000000000b0",
})

/** One change `bob` wrote at the head he was added under, seeded on the pack's relay at the next `seq`. */
export function bobChangeOf(args: {
	readonly pack: RelayPack
	readonly spaceId: string
	readonly keys: { readonly spaceKey: Uint8Array; readonly indexKey: Uint8Array }
	readonly head: string
	readonly bob: Identity
	readonly id: string
	readonly deleted?: boolean
}): PulledChange {
	const fields: JsonObject =
		args.deleted === true ? { deleted: [true, CLOCK] } : { memo: [`note ${args.id}`, CLOCK] }
	const sealed = encryptRecord({
		spaceKey: args.keys.spaceKey,
		indexKey: args.keys.indexKey,
		spaceId: fromHex(args.spaceId),
		epoch: 1,
		type: "sync.note",
		id: args.id,
		fields,
		device: "00000000000000b0",
		random: cryptoRandom,
	})
	const signature = signChange({
		ed25519Seed: args.bob.ed25519Seed,
		spaceId: fromHex(args.spaceId),
		author: "bob",
		epoch: 1,
		logHead: fromHex(args.head),
		blindId: sealed.blindId,
		ciphertext: sealed.ciphertext,
		cause: undefined,
	})
	return args.pack.seed({
		blind_id: sealed.blindId,
		epoch: 1,
		author: "bob",
		log_head: fromHex(args.head),
		ciphertext: sealed.ciphertext,
		signature,
	})
}
