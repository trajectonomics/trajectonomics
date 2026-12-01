/**
 * The `save-setup` rules that guard a re-save (design I): the two hashes an update needs, and no age already passed,
 * which the CLI would refuse only after the stripped household and the plan were written. Pure.
 */
import { z } from "zod"
import type { SetupBody } from "./setup-edit"

function issue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
	ctx.addIssue({ code: z.ZodIssueCode.custom, message, path })
}

/** A create states neither hash and an update states both: the household guard needs the one the Snapshot read. */
export function checkExpect(body: SetupBody, ctx: z.RefinementCtx): void {
	if ((body.expect.contentHash === null) !== (body.expect.householdHash === null)) {
		issue(
			ctx,
			["expect", "householdHash"],
			"a create states neither hash and an update states both",
		)
	}
}

/**
 * Whether `age` falls in a month before the As-of's: the CLI anchors an age to the end of the birth month that year
 * (cli ADR 0089), so a month comparison of two stated dates is enough and nothing is counted.
 */
function passed(born: string, age: number, asOf: string): boolean {
	const [year, month] = born.split("-")
	return `${String(Number(year) + age).padStart(4, "0")}-${month}` < asOf.slice(0, 7)
}

/**
 * A stop age or a cost's end age already passed is refused here: the CLI refuses it only at the full household write,
 * after the stripped one and the plan are written, which would leave the plan stopping work today (design I).
 */
export function checkAges(body: SetupBody, ctx: z.RefinementCtx): void {
	const born = new Map(body.people.map((person) => [person.id, person.born]))
	const holder = born.get("me")
	if (body.stopAge !== null && holder !== undefined && passed(holder, body.stopAge, body.asOf)) {
		issue(ctx, ["stopAge"], "this age has already passed")
	}
	for (const [index, cost] of body.costs.entries()) {
		const until = cost.until
		if (until === undefined || !("age" in until)) continue
		const dependent = born.get(until.person)
		if (dependent !== undefined && passed(dependent, until.age, body.asOf)) {
			issue(ctx, ["costs", index, "until", "age"], "this age has already passed")
		}
	}
}
