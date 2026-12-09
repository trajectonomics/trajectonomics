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

/** `sync push`: the records pushed, the rounds that took, the duties run, then the last cycle. */
export type PushOutput = CycleOutput & {
	pushed: number
	rounds: number
	duties: { resigned: DutyOutput[]; rotated: RotatedOutput[] }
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
		})
		.describe("The duties owed on this device's spaces."),
})
