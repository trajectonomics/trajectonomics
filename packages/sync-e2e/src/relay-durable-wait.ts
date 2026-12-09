import type { ChildProcess } from "node:child_process"

/** How long wrangler gets to print its ready line, and then to answer `/healthz` (`test-wrangler-dev.ts`). */
const READY_TIMEOUT_MS = 90_000

/** Kills a detached child's whole process group, so workerd goes with its wrangler. */
export function killGroup(proc: ChildProcess, signal: NodeJS.Signals | number): void {
	if (proc.pid === undefined) return
	try {
		process.kill(-proc.pid, signal)
	} catch {
		// The group has already exited.
	}
}

/** Whether a child has already exited, by its exit code or the signal that killed it. */
export function hasExited(proc: ChildProcess): boolean {
	return proc.exitCode !== null || proc.signalCode !== null
}

/**
 * A promise for a child's exit code. Taken after the child exited, it resolves at once instead of waiting
 * for an `exit` event that has already fired; `DurableChild` also takes it at spawn, so `stop` never
 * depends on when it is called.
 */
export function exitedOf(proc: ChildProcess): Promise<number> {
	if (proc.exitCode !== null) return Promise.resolve(proc.exitCode)
	if (proc.signalCode !== null) return Promise.resolve(-1)
	return new Promise((resolve) => proc.once("exit", (code) => resolve(code ?? -1)))
}

/** The exit code if it exits within `ms`, or `undefined` if it does not. */
export function exitedWithin(exited: Promise<number>, ms: number): Promise<number | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const timeout = new Promise<undefined>((resolve) => {
		timer = setTimeout(() => resolve(undefined), ms)
	})
	return Promise.race([exited, timeout]).finally(() => clearTimeout(timer))
}

/** Polls `check` until it holds, or the ready timeout passes and `logs` says why not. */
export async function waitUntil(
	check: () => boolean | Promise<boolean>,
	what: string,
	logs: () => string,
): Promise<void> {
	const deadline = Date.now() + READY_TIMEOUT_MS
	while (Date.now() < deadline) {
		if (await settled(check)) return
		await Bun.sleep(200)
	}
	throw new Error(`${what} was not ready in time:\n${logs()}`)
}

/** A probe that throws (the worker is not up yet) counts as not ready. */
async function settled(check: () => boolean | Promise<boolean>): Promise<boolean> {
	try {
		return await check()
	} catch {
		return false
	}
}
