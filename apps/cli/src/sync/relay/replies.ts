import { type LogEntry, ROLES, type Role, type SignedKeyBundle } from "@trajectonomics/sync-core"
import { z } from "zod"
import {
	epoch,
	hexOfBytes,
	logEntrySchema,
	natural,
	sealedEnvelopeText,
	signedBundleSchema,
} from "../wire-schemas"

/** `GET /v1/me`, as the relay answers it. `keys` is null until a bundle is put, or while a restore holds it. */
export type MeBody = {
	readonly account_id: string
	readonly generation: string | null
	readonly keys: SignedKeyBundle | null
	readonly keys_held: boolean
	readonly spaces: readonly { readonly space_id: string; readonly role: Role }[]
}

/** `GET /v1/spaces/{id}/log`, with its envelopes' sealed bytes still base64url text. */
export type LogPageWire = {
	readonly entries: readonly LogEntry[]
	readonly envelopes: readonly {
		readonly n: number
		readonly recipient: string
		readonly epoch: number
		readonly sealed: string
	}[]
	readonly more: boolean
	readonly notice?: unknown
}

/** `PUT /v1/me/keys`: the version the relay now holds. */
export type VersionReply = { readonly version: number }

/** `POST /v1/spaces`: the generation the new space was given. */
export type CreatedReply = { readonly generation: string }

/** `POST /v1/spaces/{id}/log`: the number and head of the entry the relay stored. */
export type AppendedReply = { readonly n: number; readonly head: string }

/** `POST /v1/spaces/{id}/push`: one sequence number for each change, in order. */
export type PushedReply = { readonly seqs: readonly number[] }

export const meSchema: z.ZodType<MeBody> = z.strictObject({
	account_id: z.string().min(1),
	generation: hexOfBytes(16).nullable(),
	keys: signedBundleSchema.nullable(),
	keys_held: z.boolean(),
	spaces: z.array(z.strictObject({ space_id: hexOfBytes(16), role: z.enum(ROLES) })),
})

export const logPageSchema: z.ZodType<LogPageWire> = z.strictObject({
	entries: z.array(logEntrySchema),
	envelopes: z.array(
		z.strictObject({ n: natural, recipient: z.string().min(1), epoch, sealed: sealedEnvelopeText }),
	),
	more: z.boolean(),
	notice: z.unknown().optional(),
})

export const versionReplySchema: z.ZodType<VersionReply> = z.strictObject({
	version: z.number().int().min(1),
})

export const createdReplySchema: z.ZodType<CreatedReply> = z.strictObject({
	generation: hexOfBytes(16),
})

export const appendedReplySchema: z.ZodType<AppendedReply> = z.strictObject({
	n: natural,
	head: hexOfBytes(32),
})

export const pushedReplySchema: z.ZodType<PushedReply> = z.strictObject({
	seqs: z.array(natural),
})
