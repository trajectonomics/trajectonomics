/** The Reporting years this tab has read (web ADR 0036, §4), held only until the Snapshot changes. */
import type { ProjectionRun, Read } from "../lib/contract"
import type { BreakdownReply, BreakdownRequest } from "../lib/snapshot/breakdown"
import {
	type BreakdownEntry,
	BUSY_WAITS_MS,
	keyOf,
	settle,
	sleep,
	type Transport,
	without,
} from "./breakdown-entries"
import { fetchBreakdown } from "./breakdown-remote"
import { snapshotLoader } from "./browser"

export { type BreakdownEntry, BUSY_WAITS_MS } from "./breakdown-entries"

const BUSY = "The Dashboard is still busy with an Edit. Try this year again in a moment."
const UNREACHABLE = "The Dashboard could not reach openretire. Try again."

export class BreakdownReads {
	entries = $state.raw<Record<string, BreakdownEntry>>({})
	private wanted: string | null = null
	private chain: Promise<void> = Promise.resolve()
	private generation = 0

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
		const key = keyOf(request)
		if (this.entries[key]?.status === "notInDemo") return Promise.resolve()
		this.entries = without(this.entries, key)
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
		this.entries = without(this.entries, key)
	}
}

export const breakdownReads = new BreakdownReads()
snapshotLoader.subscribe(() => breakdownReads.clear())
