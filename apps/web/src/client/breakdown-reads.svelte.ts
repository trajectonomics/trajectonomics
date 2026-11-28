/**
 * The Reporting years this tab has read (`POST /reread`, web ADR 0036, §4). Held in the tab only: a new Snapshot
 * forgets them, a reply from before that is dropped. Shared state is this class instance.
 */
import type { ProjectionRun, Read } from "../lib/contract"
import type { BreakdownReply, BreakdownRequest } from "../lib/snapshot/breakdown"
import {
	type BreakdownEntry,
	BUSY_WAITS_MS,
	keyOf,
	settle,
	sleep,
	type Transport,
} from "./breakdown-entries"
import { fetchBreakdown } from "./breakdown-remote"
import { snapshotLoader } from "./browser"

export { type BreakdownEntry, BUSY_WAITS_MS } from "./breakdown-entries"

const BUSY = "The Dashboard is still busy with an Edit. Try this year again in a moment."
const UNREACHABLE = "The Dashboard could not reach traj. Try again."

/**
 * The tab's Reporting-year reads, one request at a time and forgotten on every Snapshot publish.
 * One caller loads at a time (the Cash flow span view): a key another call asked for after it is no longer wanted.
 */
export class BreakdownReads {
	entries = $state.raw<Record<string, BreakdownEntry>>({})
	/** The year the page shows now. A queued year the person has moved past is never sent. */
	private wanted: string | null = null
	private chain: Promise<void> = Promise.resolve()
	private generation = 0

	/** `wait` is how a read lets time pass between two asks; a test passes one that does not. */
	constructor(
		private readonly transport: Transport = fetchBreakdown,
		private readonly wait: (ms: number) => Promise<void> = sleep,
	) {}

	entry(request: BreakdownRequest): BreakdownEntry | undefined {
		return this.entries[keyOf(request)]
	}

	doneFor(plan: string, yearStart: number): Read<ProjectionRun> | null {
		const prefix = `${JSON.stringify([plan, yearStart]).slice(0, -1)},`
		for (const [key, entry] of Object.entries(this.entries)) {
			if (key.startsWith(prefix) && entry.status === "done" && entry.read.ok) return entry.read
		}
		return null
	}

	load(request: BreakdownRequest, token: string | null, search: string): Promise<void> {
		const key = keyOf(request)
		this.wanted = key
		const held = this.entries[key]
		if (held !== undefined && (held.status !== "waiting" || token === null))
			return Promise.resolve()
		this.entries = { ...this.entries, [key]: { status: "loading" } }
		const generation = this.generation
		this.chain = this.chain
			.then(() => this.ask(request, token, search, key, generation))
			.catch(() =>
				this.finish(key, generation, { status: "failed", message: UNREACHABLE, retry: true }),
			)
		return this.chain
	}

	retry(request: BreakdownRequest, token: string | null, search: string): Promise<void> {
		const next = { ...this.entries }
		delete next[keyOf(request)]
		this.entries = next
		return this.load(request, token, search)
	}

	clear(): void {
		this.generation++
		this.wanted = null
		this.entries = {}
	}

	private async ask(
		request: BreakdownRequest,
		token: string | null,
		search: string,
		key: string,
		generation: number,
	): Promise<void> {
		if (this.stale(key, generation)) return this.drop(key, generation)
		for (let attempt = 0; attempt <= BUSY_WAITS_MS.length; attempt++) {
			const reply = await this.transport(request, token, search)
			if (this.settled(key, generation, reply)) return
			const wait = BUSY_WAITS_MS[attempt]
			if (wait !== undefined) await this.wait(wait)
			if (this.stale(key, generation)) return this.drop(key, generation)
		}
		this.finish(key, generation, { status: "failed", message: BUSY, retry: true })
	}

	private settled(key: string, generation: number, reply: BreakdownReply): boolean {
		if (generation !== this.generation) return true
		if (reply.kind === "busy") return false
		this.finish(key, generation, settle(reply))
		return true
	}

	private stale(key: string, generation: number): boolean {
		return this.wanted !== key || generation !== this.generation
	}

	private finish(key: string, generation: number, entry: BreakdownEntry): void {
		if (generation !== this.generation) return
		this.entries = { ...this.entries, [key]: entry }
	}

	private drop(key: string, generation: number): void {
		if (generation !== this.generation) return
		const next = { ...this.entries }
		delete next[key]
		this.entries = next
	}
}

/** The tab's Reporting-year reads. */
export const breakdownReads = new BreakdownReads()
snapshotLoader.subscribe(() => breakdownReads.clear())
