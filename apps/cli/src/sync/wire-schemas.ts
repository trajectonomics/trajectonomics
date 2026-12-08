import {
	type EmergencyWrap,
	type JsonObject,
	KINDS,
	type LogEntry,
	type PasswordWrap,
	type RecoveryWrap,
	SEALED_BYTES,
	type SignedKeyBundle,
	type Wrap,
} from "@trajectonomics/sync-core"
import { z } from "zod"

/**
 * The key bundle, membership entry and envelope shapes the keys file and the relay both hold (openretire
 * ADR-0095, relay ADR 0001). Binary fields are lowercase hex, as sync-core signs them; a sealed envelope is
 * unpadded base64url. Every object is strict: a field this CLI does not know is a foreign or newer file.
 */

/** One envelope in wire form: its recipient, its epoch and its sealed key. */
export type WireEnvelope = {
	readonly recipient: string
	readonly epoch: number
	readonly sealed: string
}

/** Lowercase hex of exactly `bytes` bytes. */
export function hexOfBytes(bytes: number): z.ZodString {
	return z.string().regex(new RegExp(`^[0-9a-f]{${bytes * 2}}$`))
}

/** Lowercase hex of at least `bytes` bytes: a sealed value, whose framing sets its minimum. */
function hexAtLeast(bytes: number): z.ZodString {
	return z.string().regex(new RegExp(`^(?:[0-9a-f]{2}){${bytes},}$`))
}

/** A non-negative safe integer: an entry number, a sequence number or a count. */
export const natural: z.ZodNumber = z.number().int().nonnegative()

/** A key epoch: an integer that fits a u32 (ADR 0003, decision 3). */
export const epoch: z.ZodNumber = z.number().int().nonnegative().max(0xffffffff)

/** An unpadded base64url text of exactly one sealed envelope. */
export const sealedEnvelopeText: z.ZodString = z
	.string()
	.regex(/^[A-Za-z0-9_-]+$/)
	.length(Math.ceil((SEALED_BYTES * 4) / 3))

const passwordWrapSchema: z.ZodType<PasswordWrap> = z.strictObject({
	kind: z.literal("password"),
	argon2: z.strictObject({ m: natural, t: natural, p: natural }),
	salt: hexOfBytes(16),
	sealed: hexAtLeast(41),
})

const recoveryWrapSchema: z.ZodType<RecoveryWrap> = z.strictObject({
	kind: z.literal("recovery"),
	sealed: hexAtLeast(41),
})

const emergencyWrapSchema: z.ZodType<EmergencyWrap> = z.strictObject({
	kind: z.literal("emergency"),
	kitId: z.string().min(1),
	sealed: hexAtLeast(41),
})

/** One wrap of the account root key: sync password, recovery key or emergency kit (ADR 0003, decision 5). */
export const wrapSchema: z.ZodType<Wrap> = z.union([
	passwordWrapSchema,
	recoveryWrapSchema,
	emergencyWrapSchema,
])

/** The signed key bundle (ADR 0003, decision 5). */
export const signedBundleSchema: z.ZodType<SignedKeyBundle> = z.strictObject({
	version: z.number().int().min(1),
	suite: z.literal(1),
	accountId: z.string().min(1),
	publicKeys: z.strictObject({ x25519: hexOfBytes(32), ed25519: hexOfBytes(32) }),
	encryptedIdentity: hexAtLeast(41),
	wraps: z.array(wrapSchema),
	signature: hexOfBytes(64),
})

/** A membership entry as it is parsed: an optional field may arrive as an explicit `undefined`. */
const logEntryParsed = z.strictObject({
	space_id: hexOfBytes(16),
	n: natural,
	prev_hash: hexOfBytes(32),
	author: z.string().min(1),
	kind: z.enum(KINDS),
	body: z.custom<JsonObject>(
		(value) => typeof value === "object" && value !== null && !Array.isArray(value),
	),
	epoch,
	key_commit: hexOfBytes(32).optional(),
	envelopes_hash: hexOfBytes(32).optional(),
	signature: hexOfBytes(64),
})

/**
 * A membership log entry as sync-core signs it (ADR 0004, decision 2). An absent optional field is dropped,
 * because JCS, which signs the entry, has no form for `undefined`.
 */
export const logEntrySchema: z.ZodType<LogEntry> = logEntryParsed.transform((entry) => {
	const { key_commit, envelopes_hash, ...required } = entry
	return {
		...required,
		...(key_commit === undefined ? {} : { key_commit }),
		...(envelopes_hash === undefined ? {} : { envelopes_hash }),
	}
})

/** One envelope in wire form. */
export const wireEnvelopeSchema: z.ZodType<WireEnvelope> = z.strictObject({
	recipient: z.string().min(1),
	epoch,
	sealed: sealedEnvelopeText,
})
