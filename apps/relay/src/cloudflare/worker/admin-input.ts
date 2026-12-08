/** The admin body and `at`, read and checked before any object is reached (relay ADR 0002, decision 10). */

/** Point-in-time recovery keeps 30 days of history, so `at` must fall in the last 30 days (relay runbook). */
export const RECOVERY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
/** The admin body is a small JSON object; anything larger is refused before it is parsed. */
const BODY_LIMIT = 4096
/** The test hook keeps an object closed for at most this long. */
const HOLD_MAX_MS = 5000
export const TOO_LARGE = Symbol("too-large")

export type Target = { readonly kind: "space" | "account"; readonly id: string }

/** The JSON body, read at most `BODY_LIMIT` bytes. `undefined` for a body that is not JSON. */
export async function jsonBodyOf(request: Request): Promise<unknown> {
	const reader = request.body?.getReader()
	const chunks: Uint8Array[] = []
	let size = 0
	while (reader !== undefined) {
		const { done, value } = await reader.read()
		if (done) break
		size += value.byteLength
		if (size > BODY_LIMIT) {
			await reader.cancel()
			return TOO_LARGE
		}
		chunks.push(value)
	}
	try {
		return JSON.parse(await new Blob(chunks).text())
	} catch {
		return undefined
	}
}

export function targetOf(body: unknown): Target | undefined {
	if (typeof body !== "object" || body === null) return undefined
	const { kind, id } = body as Record<string, unknown>
	if (typeof id !== "string" || id.length === 0 || id.length > 256) return undefined
	if (kind === "space" && /^[0-9a-f]{32}$/.test(id)) return { kind, id }
	if (kind === "account") return { kind, id }
	return undefined
}

/** The point in time to restore to, in milliseconds since the epoch: a whole number from the last 30 days, up to `now`. */
export function atOf(body: unknown, now: number): number | undefined {
	const at = (body as Record<string, unknown>)["at"]
	if (typeof at !== "number" || !Number.isSafeInteger(at)) return undefined
	return at >= now - RECOVERY_WINDOW_MS && at <= now ? at : undefined
}

/** How long the test hook keeps the object closed: a whole number of ms, 0 to 5000, and 0 when it is not given. */
export function holdOf(body: unknown): number | undefined {
	const hold = (body as Record<string, unknown>)["hold_ms"]
	if (hold === undefined) return 0
	if (typeof hold !== "number" || !Number.isSafeInteger(hold)) return undefined
	return hold >= 0 && hold <= HOLD_MAX_MS ? hold : undefined
}
