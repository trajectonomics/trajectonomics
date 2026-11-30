import type { z } from "zod"
import { isAppError } from "../../errors"
import { parseMinorUnits } from "../../store/money"
import type { Household, Person, Pot } from "./model"
import { issue } from "./rules"

/**
 * The optional `pot` of a version 3 household (cli ADR-0089): one entry per adult, at most, with a
 * non-negative decimal amount. Presentation only, so no projection, tax or `fi` result reads it.
 */

type Ctx = z.RefinementCtx

/** The adult a pot entry names, or null when the id is unknown or a dependent. */
function adultOf(value: Household, id: string): Person | null {
	const person = value.people.find((candidate) => candidate.id === id)
	return person === undefined || person.role === "dependent" ? null : person
}

/**
 * A pot amount of THB: plain digits, the currency's two places at most, and no sign. The pattern
 * refuses a negative zero and a trailing place such as "1.500", which `parseMinorUnits` accepts as
 * the same number, because the stored text is what a page shows.
 */
const AMOUNT = /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/

/** A pot amount is a decimal string of the plan's currency, zero or more. */
function checkAmount(entry: Pot, index: number, ctx: Ctx): void {
	const path = `pot.${index}.amount`
	const minor = parseMinorUnits(entry.amount, "THB", path)
	if (!isAppError(minor) && minor >= 0 && AMOUNT.test(entry.amount)) return
	issue(
		ctx,
		`${path}: the amount must be a decimal string of 0 or more, at most two places`,
		["pot", index, "amount"],
		'Write the amount as a decimal string such as "15000.00".',
	)
}

/** One pot entry per adult: a known adult, stated once, with a non-negative decimal amount. */
export function checkPot(value: Household, ctx: Ctx): void {
	const seen = new Set<string>()
	for (const [index, entry] of (value.pot ?? []).entries()) {
		if (adultOf(value, entry.person) === null) {
			issue(
				ctx,
				`pot.${index}.person: "${entry.person}" is not the holder or the partner`,
				["pot", index, "person"],
				"Name an adult's id from people; a dependent has no pot entry.",
			)
		}
		if (seen.has(entry.person)) {
			issue(
				ctx,
				`pot.${index}.person: "${entry.person}" already has a pot entry`,
				["pot", index, "person"],
				"State one amount per adult.",
			)
		}
		seen.add(entry.person)
		checkAmount(entry, index, ctx)
	}
}
