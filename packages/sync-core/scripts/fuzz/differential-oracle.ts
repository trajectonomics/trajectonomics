import type { Subprocess } from "bun"
import { type Lines, linesOf } from "./differential-lines"

/** The longest one oracle call may take. A call past it is reported, and the oracle is killed and restarted. */
export const ORACLE_CALL_MS = 30_000

/** What one request got back: the reply line, a timeout, or no reply because the oracle exited. */
export type Reply =
	| { readonly kind: "line"; readonly text: string }
	| { readonly kind: "timeout" }
	| { readonly kind: "exited" }

/** The part of the differential that asks the Rust side: one call per mutant. */
export type Oracle = {
	readonly ask: (request: string) => Promise<Reply>
	readonly close: () => void
}

type Child = Subprocess<"pipe", "pipe", "inherit">

const TIMED_OUT = Symbol("timed out")

/** `promise`, or `TIMED_OUT` when it has not settled within `ms`. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const limit = new Promise<typeof TIMED_OUT>((resolve) => {
		timer = setTimeout(() => resolve(TIMED_OUT), ms)
	})
	return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

/**
 * The `sync-oracle` process: one request line in, one reply line out, one call at a time. It starts on the
 * first call and restarts after a timeout or an exit, so one bad mutant costs one process, not the run. A
 * request whose reply times out is retried once on a fresh process: a timeout under machine load is not a
 * difference, so only a retry that also times out is reported as one.
 */
export class StdioOracle implements Oracle {
	private readonly bin: string
	private child: Child | undefined
	private lines: Lines | undefined

	constructor(bin: string) {
		this.bin = bin
	}

	async ask(request: string): Promise<Reply> {
		const reply = await this.askOnce(request)
		if (reply.kind !== "timeout") return reply
		return this.askOnce(request)
	}

	private async askOnce(request: string): Promise<Reply> {
		const child = this.start()
		const lines = this.lines
		if (lines === undefined) return { kind: "exited" }
		try {
			child.stdin.write(`${request}\n`)
			child.stdin.flush()
		} catch {
			this.stop()
			return { kind: "exited" }
		}
		const reply = await within(lines.next(), ORACLE_CALL_MS)
		if (reply === TIMED_OUT) {
			this.stop()
			return { kind: "timeout" }
		}
		if (reply === undefined) {
			this.stop()
			return { kind: "exited" }
		}
		return { kind: "line", text: reply }
	}

	/** Ends the oracle process, if one is running. */
	close(): void {
		this.stop()
	}

	private start(): Child {
		if (this.child !== undefined) return this.child
		const child = Bun.spawn([this.bin], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
		this.child = child
		this.lines = linesOf(child.stdout)
		return child
	}

	private stop(): void {
		this.lines?.close()
		try {
			this.child?.kill()
		} catch {
			// The process has already exited.
		}
		this.child = undefined
		this.lines = undefined
	}
}
