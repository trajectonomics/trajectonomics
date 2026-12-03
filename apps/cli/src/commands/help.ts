import { z } from "zod"
import type { Leaf } from "../command"
import { defineCommand, ok } from "../command"
import { fail } from "../errors"
import { PROGRAM_NAME } from "../program-name"
import { findNode, HELP_HINT, pathWords } from "../tree"
import { usageOf } from "../usage"

export const help: Leaf = defineCommand({
	name: "help",
	summary: `Show usage for ${PROGRAM_NAME} or for one command`,
	positionals: ["path"],
	input: z.strictObject({
		path: z.array(z.string()).default([]).describe("A command path such as `tx add`."),
		all: z
			.boolean()
			.optional()
			.describe("List every command, including those left out of the short help."),
	}),
	output: z.string().describe("The usage text."),
	examples: [
		{ command: `${PROGRAM_NAME} help`, description: "List the core commands." },
		{ command: `${PROGRAM_NAME} help --all`, description: "List every command." },
		{ command: `${PROGRAM_NAME} help schema`, description: "Show how `schema` is used." },
	],
	errorCodes: ["unknown_command"],
	run: (input, ctx) => {
		const path = pathWords(input.path)
		const node = findNode(ctx.root, path)
		if (!node) {
			const message = `Unknown command: ${path.join(" ")}`
			return fail("unknown_command", { message, hint: HELP_HINT })
		}
		return ok(usageOf(node, path, { format: ctx.format, all: input.all === true }))
	},
})
