import { z } from "zod"
import { type Gender, WORK, type Work } from "./model"

/**
 * The two optional fields a version 3 household states on an adult (cli ADR-0089). They shape the
 * setup's own picture and pay row; no engine reads them, and `v3-rules.ts` refuses them on a
 * dependent or in an older version.
 */

export const gender: z.ZodOptional<z.ZodType<Gender>> = z
	.enum(["woman", "man"])
	.optional()
	.describe(
		"The person's gender, woman or man, which only suggests a life expectancy and picks an avatar. Only the holder or the partner may state one.",
	)

export const work: z.ZodOptional<z.ZodType<Work>> = z
	.enum(WORK)
	.optional()
	.describe(
		`What the person does, one of: ${WORK.join(", ")}. It only decides which setup pay row is offered and its default. Only the holder or the partner may state it.`,
	)
