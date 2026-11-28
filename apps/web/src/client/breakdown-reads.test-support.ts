/** Small fixtures and a fake transport shared by the breakdown reads' tests. */
import type { ProjectionRun, Read } from "../lib/contract"
import type { BreakdownReply, BreakdownRequest } from "../lib/snapshot/breakdown"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"

export const request = (plan = "base", yearStart = 1, year = 2030): BreakdownRequest => ({
	plan,
	yearStart,
	year,
})

const projection = DEMO.reads.projections["base"]
if (!projection?.ok) throw new Error("the Demo lacks a projection of base")
export const read: Read<ProjectionRun> = { argv: [], ok: true, data: projection.data }

export const data = projection.data
export const okReply = (): BreakdownReply => ({ kind: "read", read })
export const waitingReply = (): BreakdownReply => ({ kind: "waiting" })
export const failedReply = (): BreakdownReply => ({ kind: "failed", message: "No.", retry: true })
export const busyReply = (): BreakdownReply => ({ kind: "busy" })

/** A transport answering each ask with the next reply, and recording every request it was sent. */
export function transport(...replies: BreakdownReply[]): {
	ask: (r: BreakdownRequest) => Promise<BreakdownReply>
	asked: () => BreakdownRequest[]
} {
	const asked: BreakdownRequest[] = []
	return {
		asked: () => asked,
		ask: async (r) => {
			asked.push(r)
			return replies[Math.min(asked.length - 1, replies.length - 1)] ?? okReply()
		},
	}
}
