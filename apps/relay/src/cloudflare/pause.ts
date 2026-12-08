/**
 * The lapse pause clock of a space (relay ADR 0002, decision 8). `lapsedSince` is set while the owner is
 * uncovered; `pausedMs` is the lapsed time already spent, which history doesn't count.
 */
export type PauseClock = { readonly lapsedSince: number | null; readonly pausedMs: number }

export const NO_PAUSE: PauseClock = { lapsedSince: null, pausedMs: 0 }

/**
 * Moves the clock for one plan status read at `now`. An uncovered owner starts a lapse at the status's
 * `lapsedAt` (else now), and keeps an earlier start; a covered owner ends the lapse and adds its length to `pausedMs`.
 */
export function advancePause(
	clock: PauseClock,
	status: { readonly covered: boolean; readonly lapsedAt: number | null },
	now: number,
): PauseClock {
	if (!status.covered) {
		if (clock.lapsedSince !== null) return clock
		return { lapsedSince: status.lapsedAt ?? now, pausedMs: clock.pausedMs }
	}
	if (clock.lapsedSince === null) return clock
	const spent = Math.max(0, now - clock.lapsedSince)
	return { lapsedSince: null, pausedMs: clock.pausedMs + spent }
}

/** The clock history is aged by: time stops at a lapse's start and resumes, minus the paused time, once covered. */
export function historyNowOf(clock: PauseClock, now: number): number {
	return (clock.lapsedSince ?? now) - clock.pausedMs
}
