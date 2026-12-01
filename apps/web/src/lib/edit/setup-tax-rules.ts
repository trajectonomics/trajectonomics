/**
 * The rules the `save-setup` tax section states and its shape cannot (design H §4): a label names an income Flow, a
 * Return names an adult, and a claim goes only to the person the filing makes it: no other Return carries one under a
 * one-return filing, no person repeats, and a shared loan is refused outside a separate filing. Pure.
 */
import { z } from "zod"
import type { SetupBody, SetupTax } from "./setup-edit"
import { adultsOf, claimantOf, filingStatus, type SetupFilingStatus } from "./setup-tax"

type Claims = SetupTax["returns"][number]["claims"]

function issue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
	ctx.addIssue({ code: z.ZodIssueCode.custom, message, path })
}

/** The name a sentence names its Return by, or the id when no person states one. */
function nameOf(body: SetupBody, id: string): string {
	return body.people.find((person) => person.id === id)?.name ?? id
}

/** Whether a claim value is stated and not zero: the argv leaves a zero out, so a zero is no claim. */
function stated(value: string | undefined): boolean {
	return value !== undefined && Number(value) !== 0
}

/** Whether a Return states any claim at all. */
function carriesClaim(claims: Claims): boolean {
	return Object.values(claims).some((value) => typeof value === "string" && stated(value))
}

/** Every label names an income Flow of the body, and every income Flow has one. */
function checkLabels(body: SetupBody, claims: SetupTax, ctx: z.RefinementCtx): void {
	const incomes = new Set(body.incomes.map((income) => income.id))
	for (const [index, entry] of claims.labels.entries()) {
		if (!incomes.has(entry.flow)) {
			issue(ctx, ["tax", "labels", index, "flow"], `no income Flow has the id "${entry.flow}"`)
		}
	}
	const labelled = new Set(claims.labels.map((entry) => entry.flow))
	if (body.incomes.some((income) => !labelled.has(income.id))) {
		issue(ctx, ["tax", "labels"], "with tax, every income Flow needs a label")
	}
}

/** Another Return carries no claim under a one-return filing: its person would lose it silently. */
function checkClaimant(
	body: SetupBody,
	claimant: string | null,
	person: string,
	claims: Claims,
	index: number,
	ctx: z.RefinementCtx,
): void {
	if (claimant === null || person === claimant || !carriesClaim(claims)) return
	const message = `This filing has one return. Move or clear ${nameOf(body, person)}'s claims.`
	issue(ctx, ["tax", "returns", index], message)
}

/**
 * A shared home loan is one loan of a separate filing's two earners, stated on one Return: `traj` refuses it under any
 * other filing, and refuses it stated twice. Returns whether this Return states it.
 */
function checkShared(
	status: SetupFilingStatus | null,
	claims: Claims,
	index: number,
	before: boolean,
	ctx: z.RefinementCtx,
): boolean {
	if (!stated(claims.sharedMortgageInterest)) return false
	const path = ["tax", "returns", index, "claims", "sharedMortgageInterest"]
	if (status !== "married_separate") {
		issue(ctx, path, "shared home-loan interest needs two earners filing separately")
	} else if (before) issue(ctx, path, "shared home-loan interest is stated on one return only")
	return true
}

/** Every Return names an adult once, and only its filed person carries a claim. */
function checkReturns(body: SetupBody, tax: SetupTax, ctx: z.RefinementCtx): void {
	const adults = new Set(adultsOf(body))
	const status = filingStatus(body)
	const claimant = status === null ? null : claimantOf(body, status)
	const seen = new Set<string>()
	let shared = false
	for (const [index, entry] of tax.returns.entries()) {
		if (!adults.has(entry.person)) {
			issue(ctx, ["tax", "returns", index, "person"], `no adult has the id "${entry.person}"`)
		}
		if (seen.has(entry.person)) {
			issue(ctx, ["tax", "returns", index, "person"], "a repeated Return person")
		}
		seen.add(entry.person)
		checkClaimant(body, claimant, entry.person, entry.claims, index, ctx)
		shared = checkShared(status, entry.claims, index, shared, ctx) || shared
	}
}

/** Every rule the tax section states: its labels and Returns, and the claims each filing can send. */
export function checkTax(body: SetupBody, ctx: z.RefinementCtx): void {
	const tax = body.tax
	if (tax === null) return
	checkLabels(body, tax, ctx)
	checkReturns(body, tax, ctx)
}
