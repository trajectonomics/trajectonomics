import type { PulledChange } from "@trajectonomics/sync-core"
import { toBase64url } from "@trajectonomics/sync-core"
import type { WaitingChange } from "./types"

/** A pulled change as JSON: its binary fields in unpadded base64url, as the relay sends them. */
export type PulledJson = Omit<
	PulledChange,
	"blind_id" | "log_head" | "ciphertext" | "signature"
> & {
	readonly blind_id: string
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
}

/** A waiting change as JSON. */
export type WaitingJson = {
	readonly seq: number
	readonly blind: string
	readonly change: PulledJson
}

/** A waiting change as JSON, its wire change's bytes in base64url. */
export function waitingJson({ seq, blind, change }: WaitingChange): WaitingJson {
	const { blind_id, log_head, ciphertext, signature, ...rest } = change
	return {
		seq,
		blind,
		change: {
			...rest,
			blind_id: toBase64url(blind_id),
			log_head: toBase64url(log_head),
			ciphertext: toBase64url(ciphertext),
			signature: toBase64url(signature),
		},
	}
}
