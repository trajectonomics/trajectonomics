import { WorkerEntrypoint } from "cloudflare:workers"
import type { CoreRequest, CoreResponse } from "../../core/index"
import type { StorageScan } from "../storage-scan"
import { accountStub, type Env, relayVarsOf, spaceStub } from "./env"

/** The most spaces one scan reads, in the order the canary account's list gives them. */
const MAX_SPACES = 50
/** A scan takes 1 to 8 needles of 8 to 128 characters (ADR 0003, decision 4). */
const MAX_NEEDLES = 8
const MIN_CHARS = 8
const MAX_CHARS = 128
/** `GET /v1/me`, as the core takes it: the canary's own list of spaces. */
const LIST_SPACES: CoreRequest = { method: "GET", path: "/v1/me", query: {}, body: undefined }

/** Counts only, never a value. `configured: false` when no canary account is set. */
export type CanaryScanResult =
	| { readonly configured: false }
	| {
			readonly configured: true
			/** The account's object and each owned space's object: one plus the spaces. */
			readonly objects: number
			readonly tables: number
			readonly rows: number
			/** Indexed like the needles: the rows, across every object, that hold each one. */
			readonly hits: number[]
	  }

type Totals = Omit<Extract<CanaryScanResult, { configured: true }>, "configured">

/**
 * The canary's storage scan (ADR 0003, decision 4): counts each needle's rows in the canary account's object and in each
 * space it owns (at most 50). It is reachable only through a service binding to this entrypoint (the canary's `RELAY` binding),
 * never over HTTP: the Worker's `fetch` has no route to it, and the result holds counts, never a value.
 */
export class CanaryScan extends WorkerEntrypoint<Env> {
	async scan(needles: string[]): Promise<CanaryScanResult> {
		const account = canaryAccountOf(this.env)
		if (account === undefined) return { configured: false }
		checkNeedles(needles)
		const spaces = await listedSpaces(this.env, account)
		const scans = await Promise.all([
			accountStub(this.env, account).scanFor(needles),
			...spaces.map((spaceId) => spaceStub(this.env, spaceId).scanFor(needles)),
		])
		return { configured: true, ...totalOf(scans, needles.length) }
	}
}

/** The canary's account; unset and empty both mean the scan is not configured. */
function canaryAccountOf(env: Env): string | undefined {
	const { RELAY_CANARY_ACCOUNT: account } = relayVarsOf(env)
	return account === undefined || account === "" ? undefined : account
}

/** Checked before any object is read. The message names no needle, so a rejected one is not echoed. */
function checkNeedles(needles: unknown): void {
	const valid =
		Array.isArray(needles) &&
		needles.length >= 1 &&
		needles.length <= MAX_NEEDLES &&
		needles.every(needleIsValid)
	if (!valid) {
		throw new TypeError(
			`needles: 1 to ${MAX_NEEDLES} strings of ${MIN_CHARS} to ${MAX_CHARS} characters`,
		)
	}
}

function needleIsValid(needle: unknown): boolean {
	if (typeof needle !== "string") return false
	const length = [...needle].length
	return length >= MIN_CHARS && length <= MAX_CHARS
}

/** The first spaces the canary account owns, as its own object lists them: `GET /v1/me`, answered as the core answers it. */
async function listedSpaces(env: Env, account: string): Promise<string[]> {
	const answer: CoreResponse = await accountStub(env, account).call(account, LIST_SPACES)
	if (answer.status !== 200) {
		throw new Error(`the canary account's list answered ${answer.status}`)
	}
	return spaceIdsOf(answer.body).slice(0, MAX_SPACES)
}

/**
 * The `space_id` of each space the canary owns in a `GET /v1/me` body. A space another account shared with the canary is
 * left out: its owner chose its id and its size, and it is not the canary's storage. A body without a list is an error,
 * not an empty scan.
 */
function spaceIdsOf(body: unknown): string[] {
	const spaces =
		typeof body === "object" && body !== null && "spaces" in body ? body.spaces : undefined
	if (!Array.isArray(spaces)) throw new Error("the canary account's list has no spaces")
	return spaces.flatMap(spaceIdOf)
}

function spaceIdOf(entry: unknown): string[] {
	if (typeof entry !== "object" || entry === null) return []
	const { space_id: id, role } = entry as Record<string, unknown>
	return typeof id === "string" && role === "owner" ? [id] : []
}

/** The counts of every object scanned, summed. `hits` keeps the needles' order. */
function totalOf(scans: readonly StorageScan[], needles: number): Totals {
	return scans.reduce<Totals>(
		(total, scan) => ({
			objects: total.objects + 1,
			tables: total.tables + scan.tables,
			rows: total.rows + scan.rows,
			hits: total.hits.map((count, index) => count + (scan.hits[index] ?? 0)),
		}),
		{ objects: 0, tables: 0, rows: 0, hits: Array.from({ length: needles }, () => 0) },
	)
}
