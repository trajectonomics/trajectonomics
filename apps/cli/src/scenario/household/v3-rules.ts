import type { z } from "zod"
import type { Household } from "./model"
import { checkPot } from "./pot-rules"
import { issue } from "./rules"

/**
 * The rules a version 3 household states and an older one cannot (cli ADR-0089): an adult's
 * `gender` and `work`, and `married`. The shared `pot` is `pot-rules.ts`. All of it is presentation
 * only: no projection, tax or `fi` result reads it, and v1 and v2 households keep their bytes.
 */

type Ctx = z.RefinementCtx

/** A v3 key in a version 1 or 2 household is refused at its own path with the one way out. */
function checkVersion(value: Household, ctx: Ctx): void {
	if (value.schemaVersion === 3) return
	for (const [index, person] of value.people.entries()) {
		// A dependent's v3 keys keep the dependent's own refusal, not a version hint that would fail again.
		if (person.role === "dependent") continue
		if (person.gender !== undefined) {
			older(ctx, value.schemaVersion, ["people", index, "gender"], "gender")
		}
		if (person.work !== undefined) {
			older(ctx, value.schemaVersion, ["people", index, "work"], "work")
		}
	}
	if (value.married !== undefined) older(ctx, value.schemaVersion, ["married"], "married")
	if (value.pot !== undefined) older(ctx, value.schemaVersion, ["pot"], "pot")
}

function older(ctx: Ctx, version: number, path: (string | number)[], key: string): void {
	issue(
		ctx,
		`${path.join(".")}: a version ${version} household carries no ${key}`,
		path,
		`Set schemaVersion to 3 to state ${key}, or remove ${key}.`,
	)
}

/** A dependent has no outfit and no pay row, so it states neither gender nor work. */
function checkDependents(value: Household, ctx: Ctx): void {
	for (const [index, person] of value.people.entries()) {
		if (person.role !== "dependent") continue
		if (person.gender !== undefined) {
			issue(
				ctx,
				`people.${index}.gender: a dependent states no gender`,
				["people", index, "gender"],
				"State gender on the holder or the partner, or remove it.",
			)
		}
		if (person.work !== undefined) {
			issue(
				ctx,
				`people.${index}.work: a dependent states no work`,
				["people", index, "work"],
				"State work on the holder or the partner, or remove it.",
			)
		}
	}
}

/** `married` is the literal true, and only a household with a partner can be married. */
function checkMarried(value: Household, ctx: Ctx): void {
	if (value.married === undefined) return
	if (value.people.some((person) => person.role === "partner")) return
	issue(
		ctx,
		"married: the household has no partner",
		["married"],
		'Add a person with role "partner", or remove married.',
	)
}

export function checkV3(value: Household, ctx: Ctx): void {
	checkVersion(value, ctx)
	checkDependents(value, ctx)
	if (value.schemaVersion !== 3) return
	checkMarried(value, ctx)
	checkPot(value, ctx)
}
