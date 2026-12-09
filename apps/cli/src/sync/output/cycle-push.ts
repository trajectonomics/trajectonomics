import { z } from "zod"
import type { CycleOutput } from "./cycle"
import { cycleShape } from "./cycle-shape"

/** One re-sign duty a push ran: its space and entry, and what it resigned, skipped and found unreadable. */
export type DutyOutput = {
	spaceId: string
	entry: number
	resigned: number
	skipped: number
	unreadable: number
}

/** One automatic `rotate` a push wrote: its space and the entry number it posted (ADR-0095 §11). */
export type RotatedOutput = { spaceId: string; n: number }

/** One plan-summary duty a push ran in a summary space (ADR-0095 §12). */
export type SummaryDutyOutput = {
	spaceId: string
	written: boolean
	reason: "unchanged" | "no-net-worth" | "several-currencies" | "invalid" | null
}

/** `sync push`: the records pushed, the rounds that took, the duties run, then the last cycle. */
export type PushOutput = CycleOutput & {
	pushed: number
	rounds: number
	duties: { resigned: DutyOutput[]; rotated: RotatedOutput[]; summaries: SummaryDutyOutput[] }
}

const dutySchema = z.strictObject({
	spaceId: z.string().describe("The space whose entry owed the re-sign."),
	entry: z.number().int().describe("The membership entry number the re-sign vouches under."),
	resigned: z.number().int().describe("Changes re-signed and accepted by the relay."),
	skipped: z.number().int().describe("Changes skipped because this device holds them pending."),
	unreadable: z.number().int().describe("Changes this device could not read or the relay refused."),
})

const rotatedSchema = z.strictObject({
	spaceId: z.string().describe("The space whose leavers waited for a new epoch."),
	n: z.number().int().describe("The number of the rotate entry this push posted."),
})

const summaryDutySchema = z.strictObject({
	spaceId: z.string().describe("The summary space whose plan summary the duty considered."),
	written: z.boolean().describe("Whether the duty wrote a changed plan summary."),
	reason: z
		.enum(["unchanged", "no-net-worth", "several-currencies", "invalid"])
		.nullable()
		.describe("Why the duty wrote nothing; null when it wrote."),
})

export const pushOutput: z.ZodType<PushOutput> = z.strictObject({
	...cycleShape,
	pushed: z.number().int().describe("How many records were pushed."),
	rounds: z.number().int().describe("How many rounds of prepare, push and answer ran."),
	duties: z
		.strictObject({
			resigned: z.array(dutySchema).describe("The re-sign duties this push ran, in entry order."),
			rotated: z
				.array(rotatedSchema)
				.describe("The automatic rotate entries this push wrote, in space order."),
			summaries: z
				.array(summaryDutySchema)
				.describe("The plan-summary duties this push ran, in space order."),
		})
		.describe("The duties owed on this device's spaces."),
})
