import type { PhoneSetup } from "../../src/finish"
import type { SyncStatus } from "../../src/phone-types"

/** One sync run: which phone ran it, and the status it left. */
export type Run = { readonly who: string; readonly status: SyncStatus }

/** The runs of a settle, in order, and the status each phone left last. */
export type Settled = {
	readonly runs: readonly Run[]
	readonly a: SyncStatus
	readonly b: SyncStatus
}

/** Whether a run ends `idle`, with no problem and nothing held. */
export function isIdle(status: SyncStatus): boolean {
	return status.state === "idle" && status.problem === null && status.held.length === 0
}

/** Fails unless a run ends `idle`: no problem, nothing held. */
export function expectIdle(status: SyncStatus, who: string): void {
	if (!isIdle(status)) {
		throw new Error(
			`${who} does not end idle: state ${status.state}, problem ${status.problem ?? "none"}, held ${status.held.length}`,
		)
	}
}

/** Fails when any run in a settle was held, so a journey can say no change was held back. */
export function expectNoneHeld(runs: readonly Run[]): void {
	const held = runs.filter((run) => run.status.state === "held" || run.status.held.length > 0)
	if (held.length > 0) {
		throw new Error(`${held.map((run) => run.who).join(", ")} held a change in the settle`)
	}
}

/**
 * Rounds of A, B, A, until both phones end `idle` or `rounds` rounds have run. Every run is kept, in order,
 * so a journey can check that none of them was held.
 */
export async function settleBoth(a: PhoneSetup, b: PhoneSetup, rounds: number): Promise<Settled> {
	const runs: Run[] = []
	let end = await oneRound(a, b, runs)
	for (let left = rounds - 1; left > 0 && !(isIdle(end.a) && isIdle(end.b)); left--) {
		end = await oneRound(a, b, runs)
	}
	return { runs, ...end }
}

/** One round in `syncBoth`'s order, recording each run. Returns the last status each phone left. */
async function oneRound(
	a: PhoneSetup,
	b: PhoneSetup,
	runs: Run[],
): Promise<{ a: SyncStatus; b: SyncStatus }> {
	const first = await a.phone.sync()
	const second = await b.phone.sync()
	const third = await a.phone.sync()
	runs.push({ who: "A", status: first }, { who: "B", status: second }, { who: "A", status: third })
	return { a: third, b: second }
}
