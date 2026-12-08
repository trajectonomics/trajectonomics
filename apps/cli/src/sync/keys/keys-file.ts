import { join } from "node:path"
import type { LogEntry, SignedKeyBundle } from "@trajectonomics/sync-core"
import { z } from "zod"
import { parseRelayOrigin } from "../relay/origin"
import {
	hexOfBytes,
	logEntrySchema,
	signedBundleSchema,
	type WireEnvelope,
	wireEnvelopeSchema,
} from "../wire-schemas"

/** The directory under the data directory that holds this device's sync state. */
export const SYNC_DIRECTORY = "sync"

/** The file in it that holds the account keys (openretire ADR-0095 §2, root ADR 0003 decision 8). */
export const KEYS_FILE = "keys.json"

/** A recovery key as `encodeRecoveryKey` writes it: 14 groups of four Crockford characters. */
const RECOVERY_TEXT = /^(?:[0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/

/**
 * What this device keeps about its account (openretire ADR-0095 §2). Binary fields are lowercase hex; the
 * envelopes travel in wire form. The account root key is stored in the clear, protected only by the file's
 * mode, and `keyStore` says so.
 */
export type KeysFile = {
	readonly format: 1
	/** The relay this device syncs with, as the origin `parseRelayOrigin` accepts. */
	readonly relay: string
	/** The bearer token for a relay that asks for one, or null. */
	readonly token: string | null
	readonly accountId: string
	/** The personal space's id as 32 lowercase hex digits. */
	readonly spaceId: string
	/** This install's device id as 16 lowercase hex digits. */
	readonly deviceId: string
	/** The account root key, 32 bytes as hex. */
	readonly ark: string
	/** The X25519 private key, 32 bytes as hex. */
	readonly x25519Private: string
	/** The Ed25519 seed, 32 bytes as hex. */
	readonly ed25519Seed: string
	/** The last signed key bundle this device put or verified. */
	readonly bundle: SignedKeyBundle
	/** The personal space's genesis entry. */
	readonly genesis: LogEntry
	/** The genesis entry's envelopes, in wire form. */
	readonly genesisEnvelopes: readonly WireEnvelope[]
	/** The recovery key still to be shown, while `init` has not finished; null once it is shown. */
	readonly pendingRecoveryKey: string | null
	readonly keyStore: "file"
}

/**
 * The strict schema a keys file must match. A field it does not name is a foreign or newer file, so it is
 * corrupt rather than silently kept. The relay must be stored as the canonical origin it was parsed to.
 */
export const keysFileSchema: z.ZodType<KeysFile> = z
	.strictObject({
		format: z.literal(1),
		relay: z
			.string()
			.refine((value) => parseRelayOrigin(value) === value, "the relay is not a canonical origin"),
		token: z.string().min(1).nullable(),
		accountId: z.string().min(1),
		spaceId: hexOfBytes(16),
		deviceId: hexOfBytes(8),
		ark: hexOfBytes(32),
		x25519Private: hexOfBytes(32),
		ed25519Seed: hexOfBytes(32),
		bundle: signedBundleSchema,
		genesis: logEntrySchema,
		genesisEnvelopes: z.array(wireEnvelopeSchema),
		pendingRecoveryKey: z.string().regex(RECOVERY_TEXT).nullable(),
		keyStore: z.literal("file"),
	})
	.refine((keys) => keys.bundle.accountId === keys.accountId, {
		message: "the bundle is for another account",
	})

/** The directory that holds the keys file, under a data directory `home`. */
export function keysDirectory(home: string): string {
	return join(home, SYNC_DIRECTORY)
}

/** The full path of the keys file under a data directory `home`. */
export function keysPath(home: string): string {
	return join(keysDirectory(home), KEYS_FILE)
}
