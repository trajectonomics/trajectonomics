/**
 * The rules the `save-setup` body states and its shape cannot: one holder, one partner at most, owners that exist,
 * `until` on a dependent, flow ids and Accounts that never repeat, a pot for adults only, and `married` only with a
 * partner (design E). Pure.
 */
import { z } from "zod"
import { checkAges, checkExpect } from "./setup-ages"
import type { SetupBody } from "./setup-edit"

function issue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
	ctx.addIssue({ code: z.ZodIssueCode.custom, message, path })
}

/** One Owner names the holder or the partner, and `shared` needs a partner to share with. */
function checkOwner(
	owner: string,
	path: (string | number)[],
	adults: ReadonlySet<string>,
	hasPartner: boolean,
	ctx: z.RefinementCtx,
): void {
	if (owner === "shared") {
		if (!hasPartner) issue(ctx, path, "shared needs a partner")
		return
	}
	if (!adults.has(owner)) issue(ctx, path, `no person has the id "${owner}"`)
}

/** One holder, at most one partner, unique ids, and `married` only with a partner. Returns whether there is one. */
function checkPeople(body: SetupBody, ctx: z.RefinementCtx): boolean {
	const holderCount = body.people.filter((person) => person.role === "holder").length
	if (holderCount !== 1) issue(ctx, ["people"], "a setup has exactly one holder")
	const partnerCount = body.people.filter((person) => person.role === "partner").length
	if (partnerCount > 1) issue(ctx, ["people"], "a setup has at most one partner")
	const hasPartner = partnerCount === 1
	if (body.married === true && !hasPartner) issue(ctx, ["married"], "married needs a partner")
	const ids = new Set<string>()
	for (const [index, person] of body.people.entries()) {
		if (ids.has(person.id)) issue(ctx, ["people", index, "id"], "a repeated person id")
		ids.add(person.id)
	}
	return hasPartner
}

/** Every Owner names an adult, every cost's end names a dependent, and an Account is owned once. */
function checkOwners(body: SetupBody, hasPartner: boolean, ctx: z.RefinementCtx): void {
	const dependents = new Set(
		body.people.filter((person) => person.role === "dependent").map((person) => person.id),
	)
	const adults = new Set(
		body.people.filter((person) => person.role !== "dependent").map((person) => person.id),
	)
	for (const [index, income] of body.incomes.entries()) {
		checkOwner(income.owner, ["incomes", index, "owner"], adults, hasPartner, ctx)
	}
	for (const [index, cost] of body.costs.entries()) {
		checkOwner(cost.owner, ["costs", index, "owner"], adults, hasPartner, ctx)
		if (cost.until !== undefined && !dependents.has(cost.until.person)) {
			const message = `no dependent has the id "${cost.until.person}"`
			issue(ctx, ["costs", index, "until", "person"], message)
		}
	}
	const accounts = new Set<string>()
	for (const [index, entry] of body.accountOwners.entries()) {
		checkOwner(entry.person, ["accountOwners", index, "person"], adults, hasPartner, ctx)
		if (accounts.has(entry.account))
			issue(ctx, ["accountOwners", index, "account"], "a repeated Account")
		accounts.add(entry.account)
	}
}

/** An `in-N` or `out-N` id is given out once, so Owners and Anchors stay attached across saves. */
function checkFlowIds(body: SetupBody, ctx: z.RefinementCtx): void {
	const seen = new Set<string>()
	for (const [list, entries] of [
		["incomes", body.incomes],
		["costs", body.costs],
	] as const) {
		for (const [index, entry] of entries.entries()) {
			if (seen.has(entry.id)) issue(ctx, [list, index, "id"], "a repeated flow id")
			seen.add(entry.id)
		}
	}
}

/** A pot entry belongs to the holder or the partner, once each. */
function checkPot(body: SetupBody, ctx: z.RefinementCtx): void {
	const seen = new Set<string>()
	for (const [index, entry] of (body.pot ?? []).entries()) {
		const who = body.people.find((person) => person.id === entry.person)
		if (who === undefined || who.role === "dependent") {
			issue(ctx, ["pot", index, "person"], "a pot entry belongs to the holder or the partner")
		}
		if (seen.has(entry.person)) issue(ctx, ["pot", index, "person"], "a repeated pot person")
		seen.add(entry.person)
	}
}

/** Every rule the body's shape cannot state. */
export function checkSetup(body: SetupBody, ctx: z.RefinementCtx): void {
	const hasPartner = checkPeople(body, ctx)
	checkOwners(body, hasPartner, ctx)
	checkFlowIds(body, ctx)
	checkPot(body, ctx)
	checkExpect(body, ctx)
	checkAges(body, ctx)
}
