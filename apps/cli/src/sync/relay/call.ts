import type { z } from "zod"
import { type Decoded, replyOf } from "./reply"
import { type RelayReply, send, type Transport } from "./transport"

/** Sends one request and decodes its answer with `decode`. A request with no answer is `sync_relay_unreachable`. */
export async function call<T>(
	transport: Transport,
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	body: unknown,
	decode: (json: unknown) => Decoded<T>,
): Promise<RelayReply<T>> {
	const sent = await send(transport, method, path, body)
	return sent.ok ? replyOf(sent, decode) : sent
}

/** A decoder for a body the protocol shapes with zod: its parsed value, or a shape problem. */
export function decoderOf<T>(schema: z.ZodType<T>): (json: unknown) => Decoded<T> {
	return (json) => {
		const parsed = schema.safeParse(json)
		return parsed.success ? { value: parsed.data } : { problem: { code: "bad-shape" } }
	}
}

/** The path of one space's routes, with its id encoded. */
export function spacePath(spaceId: string): string {
	return `/v1/spaces/${encodeURIComponent(spaceId)}`
}
