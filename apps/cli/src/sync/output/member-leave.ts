import { z } from "zod"
import type { Left } from "../driver/member-leave"
import { idSchema } from "./sharing"

/** `sync leave`: the space left, its kind, the leave entry's number, and whether the ledger moved home. */
export const leaveOutput: z.ZodType<Left> = z.strictObject({
	spaceId: idSchema,
	kind: z.enum(["household", "summary"]).describe("The kind of the space that was left."),
	n: z.number().int().describe("The number of the leave entry in the space's log."),
	ledgerMoved: z
		.boolean()
		.describe(
			"True when the space held this account's ledger, which moved back to the personal space.",
		),
})
