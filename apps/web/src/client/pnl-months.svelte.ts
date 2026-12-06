/**
 * The months of P&L this tab has read (`POST /reread`, web ADR 0042). Held in the tab only: a new Snapshot
 * forgets them, a reply from before that is dropped. Shared state is this class instance.
 */
import type { Pnl, Read } from "../lib/contract"
import type { PnlMonthReply } from "../lib/snapshot/pnl-month"
import { snapshotLoader } from "./browser"
import {
	BUSY_WAITS_MS,
	failedRead,
	type PnlMonthEntry,
	settle,
	sleep,
	type Transport,
} from "./pnl-month-entries"
import { fetchPnlMonth } from "./pnl-month-remote"

const BUSY = "The Dashboard is still busy with an Edit. Try this month again in a moment."
const UNREACHABLE = "The Dashboard could not reach openretire. Try again."

/** The tab's P&L month reads, one request at a time and forgotten on every Snapshot publish. */
export class PnlMonths {
	entries = $state.raw<Record<string, PnlMonthEntry>>({})
	private wanted: string | null = null
	private chain: Promise<void> = Promise.resolve()
	private generation = 0

	/** `wait` is how a read lets time pass between two asks; a test passes one that does not. */
	constructor(
		private readonly transport: Transport = fetchPnlMonth,
		private readonly wait: (ms: number) => Promise<void> = sleep,
	) {}

	entry(month: string): PnlMonthEntry | undefined {
		return this.entries[month]
	}

	/** What the view model is handed: a landed Read, a skeleton, or nothing yet. */
	loaded(month: string): Read<Pnl> | "loading" | null {
		const entry = this.entries[month]
		if (entry === undefined) return null
		if (entry.status === "done") return entry.read
		if (entry.status === "failed") return failedRead(entry.message)
		return "loading"
	}

	/** A change of month, of token or of address starts one read; a held entry is reused. */
	load(month: string, token: string | null, search: string): Promise<void> {
		this.wanted = month
		const held = this.entries[month]
		if (held !== undefined && (held.status !== "waiting" || token === null))
			return Promise.resolve()
		this.entries = { ...this.entries, [month]: { status: "loading" } }
		const generation = this.generation
		this.chain = this.chain
			.then(() => this.ask(month, token, search, generation))
			.catch(() =>
				this.finish(month, generation, { status: "failed", message: UNREACHABLE, retry: true }),
			)
		return this.chain
	}

	retry(month: string, token: string | null, search: string): Promise<void> {
		const next = { ...this.entries }
		delete next[month]
		this.entries = next
		return this.load(month, token, search)
	}

	clear(): void {
		this.generation++
		this.wanted = null
		this.entries = {}
	}

	private async ask(
		month: string,
		token: string | null,
		search: string,
		generation: number,
	): Promise<void> {
		if (this.stale(month, generation)) return this.drop(month, generation)
		for (let attempt = 0; attempt <= BUSY_WAITS_MS.length; attempt++) {
			const reply = await this.transport({ month }, token, search)
			if (this.settled(month, generation, reply)) return
			const wait = BUSY_WAITS_MS[attempt]
			if (wait !== undefined) await this.wait(wait)
			if (this.stale(month, generation)) return this.drop(month, generation)
		}
		this.finish(month, generation, { status: "failed", message: BUSY, retry: true })
	}

	private settled(month: string, generation: number, reply: PnlMonthReply): boolean {
		if (generation !== this.generation) return true
		if (reply.kind === "busy") return false
		this.finish(month, generation, settle(reply))
		return true
	}

	private stale(month: string, generation: number): boolean {
		return this.wanted !== month || generation !== this.generation
	}

	private finish(month: string, generation: number, entry: PnlMonthEntry): void {
		if (generation !== this.generation) return
		this.entries = { ...this.entries, [month]: entry }
	}

	private drop(month: string, generation: number): void {
		if (generation !== this.generation) return
		const next = { ...this.entries }
		delete next[month]
		this.entries = next
	}
}

/** The tab's P&L month reads. */
export const pnlMonths = new PnlMonths()
snapshotLoader.subscribe(() => pnlMonths.clear())
