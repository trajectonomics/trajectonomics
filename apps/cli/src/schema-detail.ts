import { z } from "zod"
import type { DocumentSpec, Leaf } from "./command"
import { PROGRAM_NAME } from "./program-name"

/** The document form as `schema` prints it: its flag, its schema and its alternate form (ADR-0047). */
export function documentDetail(document: DocumentSpec): Record<string, unknown> {
	const alternate = document.alternate
	return {
		flag: document.flag,
		schema: z.toJSONSchema(document.schema, { io: "input" }),
		...(document.required === undefined
			? {}
			: { required: document.required.map((entry) => entry.field) }),
		...(alternate === undefined
			? {}
			: {
					alternate: {
						flag: alternate.flag,
						schema: z.toJSONSchema(alternate.schema, { io: "input" }),
					},
				}),
	}
}

/**
 * The input's JSON Schema with the exact flag spelling beside each flag property (ADR-0054). The
 * names come from the leaf's derived flags, the table the parser reads, so they cannot drift; a
 * positional has no flag and is left as it is.
 */
export function inputDetail(leaf: Leaf): Record<string, unknown> {
	const input = z.toJSONSchema(leaf.input, { io: "input" }) as Record<string, unknown>
	const properties = input["properties"] as Record<string, Record<string, unknown>> | undefined
	if (properties === undefined) return input
	const flagged = { ...properties }
	for (const spec of leaf.flags) {
		const property = flagged[spec.field]
		if (property !== undefined) flagged[spec.field] = { ...property, flag: `--${spec.flag}` }
	}
	return { ...input, properties: flagged }
}

/** The first line of the root listing: what to run next to see a command's flags and document. */
export const USAGE: string = `${PROGRAM_NAME} schema <command> prints a command's flags and the document it reads.`
