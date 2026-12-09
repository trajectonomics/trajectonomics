/**
 * Direct reads of the relay's HTTP API, under the world's token: the space list and account generation of
 * `GET /v1/me`, and the change count of `POST /v1/spaces/{id}/pull` (`apps/relay/src/core/pull.ts`, the
 * request and answer shapes of `packages/sync-core`'s wire types). A restore journey reads the relay itself,
 * before any phone syncs, so a restore that did nothing cannot pass by the phones re-pushing what they hold.
 */

/** The page size `sync-phone` pulls with (`apps/openjot/src-tauri/src/sync/adapter/relay.rs`, `PULL_LIMIT`). */
const PULL_LIMIT = 80

/** One `/v1/me` answer, as far as these reads take it. */
type Me = { readonly generation?: unknown; readonly spaces?: unknown }

/** One pull page's answer, as far as the count takes it. */
type PullPage = {
	readonly changes: readonly unknown[]
	readonly cursor: number
	readonly more: boolean
}

/** The space ids `GET /v1/me` lists for the bearer token's account. */
export async function spaceIdsOf(url: string, token: string): Promise<string[]> {
	const me = await meOf(url, token)
	const spaces = Array.isArray(me.spaces) ? me.spaces : []
	return spaces.flatMap((entry) => {
		const id = (entry as { space_id?: unknown }).space_id
		return typeof id === "string" ? [id] : []
	})
}

/** The account generation `GET /v1/me` reports for the token: a hex string, or `null` before any bundle. */
export async function accountGenerationOf(url: string, token: string): Promise<string | null> {
	const generation = (await meOf(url, token)).generation
	if (generation === null || generation === undefined) return null
	if (typeof generation !== "string") throw new Error("GET /v1/me reports a malformed generation")
	return generation
}

/** How many changes the relay holds for one space, pulled from cursor 0 to the end, page by page. */
export async function changeCountOf(url: string, token: string, spaceId: string): Promise<number> {
	let cursor = 0
	let count = 0
	for (;;) {
		const page = await pullPageOf(url, token, spaceId, cursor)
		count += page.changes.length
		if (!page.more) return count
		if (page.cursor <= cursor)
			throw new Error(`a pull page for ${spaceId} did not advance its cursor`)
		cursor = page.cursor
	}
}

/** `GET /v1/me` under the bearer token. A non-200 answer fails loudly, naming its status. */
async function meOf(url: string, token: string): Promise<Me> {
	const response = await fetch(`${url}/v1/me`, { headers: { authorization: `Bearer ${token}` } })
	if (!response.ok) throw new Error(`GET /v1/me answered ${response.status}`)
	return (await response.json()) as Me
}

/** One `POST /v1/spaces/{id}/pull` page: `{cursor, limit}` in, `{changes, cursor, more}` out. */
async function pullPageOf(
	url: string,
	token: string,
	spaceId: string,
	cursor: number,
): Promise<PullPage> {
	const response = await fetch(`${url}/v1/spaces/${spaceId}/pull`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: JSON.stringify({ cursor, limit: PULL_LIMIT }),
	})
	if (!response.ok) throw new Error(`POST /v1/spaces/${spaceId}/pull answered ${response.status}`)
	const body = (await response.json()) as Partial<PullPage>
	if (
		!Array.isArray(body.changes) ||
		typeof body.cursor !== "number" ||
		!Number.isSafeInteger(body.cursor) ||
		typeof body.more !== "boolean"
	) {
		throw new Error(`POST /v1/spaces/${spaceId}/pull answered a malformed page`)
	}
	return { changes: body.changes, cursor: body.cursor, more: body.more }
}
