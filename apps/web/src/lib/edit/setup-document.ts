/**
 * The plan a `save-setup` applies: the CLI's as-of template keeps its Accounts, routing, economy and currency, and its
 * Flows are rebuilt from the answers only, with the answers' own ids (design E). With a stop age it adds the
 * `stop-work` Milestone and ends every earned income there, as ADR 0031 does. Pure: the template text and the body in,
 * the document or a typed refusal out.
 */
import type { ErrorBody } from "../contract"
import { type ScenarioDocument, type ScenarioFlow, scenarioDocument } from "../contract"
import { START_WORDS } from "../view/start/words"
import { endedAt, stopWork } from "./guided-flows"
import type { SetupEdit } from "./setup-edit"

/** The server code for a template that is not the contract's document (design E). */
export const SETUP_TEMPLATE_MISMATCH = "setup_template_mismatch"

/** The refusal when the CLI's own template is not the document the contract states. */
export const TEMPLATE_MISMATCH: ErrorBody = {
	code: SETUP_TEMPLATE_MISMATCH,
	exitCode: 2,
	message: START_WORDS.templateMismatch,
}

/** What the builder came to: the decimal document to apply, or the refusal that stops it. */
export type SetupDocument =
	| { readonly ok: true; readonly document: ScenarioDocument }
	| { readonly ok: false; readonly error: ErrorBody }

/** The template parsed as the decimal document the contract states, or null when it is not one. */
function parsedTemplate(text: string): ScenarioDocument | null {
	try {
		const parsed = scenarioDocument.safeParse(JSON.parse(text))
		return parsed.success ? parsed.data : null
	} catch {
		return null
	}
}

type Income = SetupEdit["incomes"][number]
type Cost = SetupEdit["costs"][number]

/** One income Flow from its answer: monthly or yearly, from the As-of, grown by inflation. */
function incomeFlow(income: Income, asOf: string, stop: boolean): ScenarioFlow {
	const flow: ScenarioFlow = {
		id: income.id,
		kind: "income",
		displayLabel: income.label,
		amount: income.amount,
		frequency: income.frequency,
		start: asOf,
		growth: "inflation",
		earned: income.earned,
	}
	return stop ? endedAt(flow) : flow
}

/** One cost Flow from its answer, in the same shape. */
function costFlow(cost: Cost, asOf: string): ScenarioFlow {
	return {
		id: cost.id,
		kind: "expense",
		displayLabel: cost.label,
		amount: cost.amount,
		frequency: cost.frequency,
		start: asOf,
		growth: "inflation",
	}
}

/** The document one save-setup applies, or the refusal that stops it. */
export function setupDocument(template: string, body: SetupEdit): SetupDocument {
	const parsed = parsedTemplate(template)
	if (parsed === null) return { ok: false, error: TEMPLATE_MISMATCH }
	const stop = body.stopAge !== null
	const flows = [
		...body.incomes.map((income) => incomeFlow(income, body.asOf, stop)),
		...body.costs.map((cost) => costFlow(cost, body.asOf)),
	]
	const document: ScenarioDocument = {
		...parsed,
		flows,
		...(stop ? { milestones: [...(parsed.milestones ?? []), stopWork(body.asOf)] } : {}),
	}
	return { ok: true, document }
}
