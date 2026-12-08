import { formatClock } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { type EngineState, startEngine } from "../engine"
import type { KeysFile } from "../keys/keys-file"
import { keyOf } from "../store/mapping"
import { feed, newFeed } from "./feed"
import { loadEngine, trustedKeyOf } from "./load"
import { pushLeaf } from "./push"
import { saveEngine } from "./save"
import { depsOf, type Session } from "./session"
import { envelopesOf } from "./wire"

/**
 * The state of a device that has just created its space: its genesis entry is its whole log, and the
 * genesis envelope opens epoch 1 (ADR-0095 §2, init step 6). `generation` is the one the relay created it under.
 */
export function genesisState(keys: KeysFile, generation: string | null): EngineState {
	return startEngine({
		me: keys.accountId,
		x25519: keys.x25519Private,
		spaceId: keys.spaceId,
		log: [keys.genesis],
		keys: [],
		records: [],
		highestSeq: 0,
		firstPull: true,
		clock: formatClock({ ms: 0, counter: 0, device: keys.deviceId }),
		bundle: {
			accountId: keys.accountId,
			trustedSigningKey: trustedKeyOf(keys),
			lastSeenVersion: keys.bundle.version,
		},
		signer: { accountId: keys.accountId, ed25519Seed: keys.ed25519Seed },
		deviceId: keys.deviceId,
		generation,
	})
}

/** Writes a new device's first state: its genesis, and the envelope that opens epoch 1 (sync_log row 0, sync_envelope). */
export async function startGenesis(
	session: Session,
	generation: string | null,
): Promise<AppError | undefined> {
	const { keys } = session
	const envelopes = envelopesOf(keys.genesisEnvelopes)
	const own = keys.genesisEnvelopes.find((envelope) => envelope.recipient === keys.accountId)
	if (envelopes === undefined || own === undefined) return fail("sync_keys_corrupt")
	const f = newFeed(genesisState(keys, generation), depsOf(session))
	const out = await feed(f, { relay: "envelope", epoch: own.epoch, envelope: own.sealed })
	if (out.verdicts.length !== 1 || out.verdicts[0]?.verdict !== "applied") {
		return fail("sync_keys_corrupt")
	}
	return saveEngine(
		session.db,
		f.state,
		{ stored: new Map(), logCount: 0, rev: 0 },
		{
			accepted: [{ epoch: own.epoch, sealed: own.sealed }],
			logEnvelopes: new Map([[keys.genesis.n, keys.genesisEnvelopes]]),
		},
	)
}

/**
 * Writes the seed record (ADR-0095 §1; root ADR 0006, decision 7) once every ledger row is pushed, then pushes it.
 * Returns whether it wrote the seed this run: false when it is already complete or a ledger row is still unpushed.
 * The device's own `sync.*` records do not count: its comparison (§9) dirties `sync.device` after every clean pull,
 * and the seed push sends that record too.
 */
export async function seedOnce(session: Session): Promise<boolean | AppError> {
	const loaded = await loadEngine(session.db, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const spaceId = session.keys.spaceId
	const complete =
		loaded.state.records.get(keyOf("sync.seed", spaceId))?.fields["complete"]?.[0] === true
	const rowUnpushed = [...loaded.state.dirty.values()].some((key) => !key.type.startsWith("sync."))
	if (complete || rowUnpushed) return false
	const f = newFeed(loaded.state, depsOf(session))
	await feed(f, {
		client: "edit",
		type: "sync.seed",
		id: spaceId,
		field: "complete",
		value: true,
		atMs: session.now(),
	})
	const saved = await saveEngine(session.db, f.state, loaded, {})
	if (isAppError(saved)) return saved
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	return true
}
