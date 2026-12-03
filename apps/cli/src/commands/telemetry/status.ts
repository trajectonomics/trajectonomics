import { z } from "zod"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { PROGRAM_NAME } from "../../program-name"
import { statusOf, statusOutput } from "../../telemetry/status"

export const status: Leaf = defineCommand({
	name: "status",
	summary: "Show whether this CLI counts its own use, and why",
	positionals: [],
	input: z.strictObject({}),
	output: statusOutput,
	examples: [
		{
			command: `${PROGRAM_NAME} telemetry status`,
			description: "Show the current choice and why.",
		},
	],
	errorCodes: [],
	run: (_input, ctx) => ok(statusOf(ctx.env)),
})
