/**
 * The relay calls behind the Sync panel: `GET /v1/me`, then each space's log one page at a time.
 * They go through the `RELAY` service binding with the platform's own bearer token. A space whose log
 * cannot be read is listed as unreadable, so one bad space never hides the others. Only a `GET /v1/me`
 * the relay refuses or fails can make the whole panel unavailable.
 */
import type { Fetcher, Response as WorkerResponse } from "@cloudflare/workers-types"
import { RELAY_AUDIENCE } from "./core/resources"
import {
	type LogPage,
	lastNumber,
	parseLogPage,
	parseMeSpaces,
	stringField,
} from "./core/sync-relay"
import {
	type MeSpace,
	projectSyncSpace,
	type SyncSpace,
	unreadableSyncSpace,
} from "./core/sync-spaces"

/** The most pages one space's log may take. The relay pages at 1,000 entries, so this reads 20,000. */
const MAX_LOG_PAGES = 20

/** The caller's spaces as the relay lists them, each with its members read or marked unreadable. */
export type RelaySpaces = { readonly spaces: readonly SyncSpace[] }

/**
 * The caller's spaces through the relay, or undefined when the relay cannot answer for this person.
 * An account the relay has not admitted yet (`closed-beta`) has no spaces, which is an answer, not an outage.
 */
export async function readSyncSpaces(
	relay: Fetcher,
	bearer: string,
): Promise<RelaySpaces | undefined> {
	const me = await relayGet(relay, "/v1/me", bearer)
	if (me === undefined) return undefined
	const body = await jsonOf(me)
	if (me.status === 403 && stringField(body, "error") === "closed-beta") return { spaces: [] }
	const meSpaces = me.status === 200 ? parseMeSpaces(body) : undefined
	if (meSpaces === undefined) return undefined
	return { spaces: await Promise.all(meSpaces.map((space) => readSpace(relay, bearer, space))) }
}

/** One space: its members when its whole log replays, and an unreadable row otherwise. */
async function readSpace(relay: Fetcher, bearer: string, space: MeSpace): Promise<SyncSpace> {
	const log = await readLog(relay, bearer, space.space_id)
	return log.ok
		? projectSyncSpace(space, log.entries, log.deleted)
		: unreadableSyncSpace(space, log.deleted)
}

/** A space's whole log, or why it cannot be read. `deleted` is what the relay said of the space. */
type LogRead =
	| { readonly ok: true; readonly entries: readonly unknown[]; readonly deleted: boolean }
	| { readonly ok: false; readonly deleted: boolean }

/** Reads every page in order, each after the last entry of the one before it. */
async function readLog(relay: Fetcher, bearer: string, spaceId: string): Promise<LogRead> {
	const entries: unknown[] = []
	let deleted = false
	let after: number | undefined
	for (let page = 0; page < MAX_LOG_PAGES; page += 1) {
		const read = await readPage(relay, bearer, spaceId, after)
		deleted = deleted || read.deleted
		if (read.page === undefined) return { ok: false, deleted }
		entries.push(...read.page.entries)
		if (!read.page.more) return { ok: true, entries, deleted }
		after = lastNumber(read.page.entries)
		if (after === undefined) return { ok: false, deleted }
	}
	return { ok: false, deleted }
}

type PageRead = { readonly page?: LogPage; readonly deleted: boolean }

/** One page of a log. A 410 says whether the space was deleted; any other failure gives no page. */
async function readPage(
	relay: Fetcher,
	bearer: string,
	spaceId: string,
	after: number | undefined,
): Promise<PageRead> {
	const response = await relayGet(relay, logPath(spaceId, after), bearer)
	if (response === undefined) return { deleted: false }
	const body = await jsonOf(response)
	if (response.status === 410) return { deleted: stringField(body, "reason") === "deleted" }
	const page = response.status === 200 ? parseLogPage(body) : undefined
	return page === undefined ? { deleted: false } : { page, deleted: page.deleted }
}

/** A space's log, from its first entry, or after entry `after`. */
function logPath(spaceId: string, after: number | undefined): string {
	const path = `/v1/spaces/${encodeURIComponent(spaceId)}/log`
	return after === undefined ? path : `${path}?after=${after}`
}

/** One `GET` through the binding with the bearer token; undefined when the binding itself fails. */
async function relayGet(
	relay: Fetcher,
	path: string,
	bearer: string,
): Promise<WorkerResponse | undefined> {
	try {
		return await relay.fetch(`${RELAY_AUDIENCE}${path}`, {
			headers: { authorization: `Bearer ${bearer}` },
		})
	} catch {
		return undefined
	}
}

/** The response's body as JSON, or undefined when it is not JSON. */
async function jsonOf(response: WorkerResponse): Promise<unknown> {
	return response.json().catch(() => undefined)
}
