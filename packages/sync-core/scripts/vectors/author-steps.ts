import { authorEntry, type JsonObject, type Kind, type LogEntry, replayLog } from "../../src/index"
import { drawingRandom, keysOf, SPACE } from "./author-base"
import { accountOf, keysBody, seedOf } from "./log-people"

/** One step of a log: who writes it, what kind, and its body. */
export type Step = { readonly by: string; readonly kind: Kind; readonly body: JsonObject }

export const add = (by: string, name: string, role: string, history: "all" | "from-now"): Step => ({
	by,
	kind: "add",
	body: { ...keysBody(name), role, history },
})
export const setRole = (by: string, name: string, role: string): Step => ({
	by,
	kind: "set-role",
	body: { account_id: accountOf(name), role },
})
export const remove = (by: string, name: string): Step => ({
	by,
	kind: "remove",
	body: { account_id: accountOf(name) },
})
export const leave = (name: string): Step => ({ by: name, kind: "leave", body: {} })
export const rotate = (by: string): Step => ({ by, kind: "rotate", body: {} })
export const transfer = (by: string, name: string): Step => ({
	by,
	kind: "transfer",
	body: { account_id: accountOf(name) },
})

/** Writes each step on top of a log with the author's own helper, every key of the space in hand. */
export async function grow(
	start: readonly LogEntry[],
	steps: readonly Step[],
): Promise<LogEntry[]> {
	let log = [...start]
	for (const [index, step] of steps.entries()) {
		const replay = replayLog(log, { spaceId: SPACE })
		if (!replay.ok) throw new Error(`the log does not replay at step ${index}: ${replay.problem}`)
		const epochs = Array.from({ length: replay.state.epoch }, (_, i) => i + 1)
		const epochKeys = new Map(epochs.map((epoch) => [epoch, keysOf(epoch)] as const))
		const authored = await authorEntry({
			state: replay.state,
			author: { accountId: accountOf(step.by), signingSeed: seedOf(step.by) },
			kind: step.kind,
			body: step.body,
			epochKeys,
			random: drawingRandom(`step ${index}`).random,
		})
		if (!authored.ok)
			throw new Error(`step ${index} (${step.kind}) was refused: ${authored.problem}`)
		log = [...log, authored.entry]
	}
	return log
}
