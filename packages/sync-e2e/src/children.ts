/** A child process this run started, and must not leave behind. */
export type Killable = { kill(signal?: NodeJS.Signals | number): void }

const live = new Set<Killable>()

/** Records a child, so it is killed when this process exits, even after a failed journey. */
export function track(child: Killable): void {
	live.add(child)
}

/** Forgets a child that has exited. */
export function untrack(child: Killable): void {
	live.delete(child)
}

function killAll(): void {
	for (const child of live) {
		try {
			child.kill("SIGKILL")
		} catch {
			// The child has already exited.
		}
	}
	live.clear()
}

process.once("exit", killAll)
for (const [signal, code] of [
	["SIGINT", 130],
	["SIGTERM", 143],
] as const) {
	process.once(signal, () => {
		killAll()
		process.exit(code)
	})
}
