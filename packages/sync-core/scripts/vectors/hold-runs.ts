/** The shorthand the hold vectors share: a run of identical changes, and a pull over runs. */
export const run = (author: string, kind: string, count: number, cause?: unknown) =>
	cause === undefined ? { author, kind, count } : { author, kind, count, cause }
export const pull = (heldRecordCount: number, runs: unknown[], firstPull = false) => ({
	heldRecordCount,
	firstPull,
	runs,
})
