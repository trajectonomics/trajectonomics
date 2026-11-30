import { type AllowancePlan, checkAllowances } from "./allowance-params"
import { type ChanceErrorCode, type ChancePlan, chancePlanOf, checkChance } from "./chance-params"
import { checkAges, checkCompare, checkDates } from "./params-rules"

/** The caller's parameters, as the command line states them. An unset date is null. */
export type PlanInput = {
	asOf: string | null
	horizon: string | null
	/** Whether the caller takes the horizon from the main plan's household (cli ADR-0089); null or unset keeps it. */
	horizonFrom?: "household" | null | undefined
	/** The Scenarios to project by name; empty means every Scenario in the ledger. */
	scenarios: readonly string[]
	compare: { a: string; b: string } | null
	birthDate: string | null
	ages: readonly number[]
	monthly: boolean
	/** Whether the caller supplies Carry-in records; the records themselves are read by the runner. */
	carryIn: boolean
	/** The Return model file the chance reads draw from. The three chance flags go together. */
	returnModel: string | null
	paths: number | null
	seed: string | null
	/** The `projection allowances` reads' inputs; left out or null, the Snapshot reads none. */
	allowances?: AllowancePlan | null | undefined
	/**
	 * Whether the chance reads list every Market path (`--outcomes`) and the Snapshot reads the five representative paths
	 * ([web ADR 0020](../../../docs/adr/0020-the-chance-page-lists-every-future-and-opens-one-year-by-year.md)). Left out, it is true;
	 * only the Demo snapshot says false, as web ADR 0020 decided. Its file is gitignored (web ADR 0021), so no
	 * formatter's size limit applies to it.
	 */
	futures?: boolean | undefined
	/**
	 * Whether the Snapshot also reads the five representative paths in advance, so the offline Snapshot opens them with
	 * no server. Left out, it is false: a live dashboard reads a future when it is opened (web ADR 0020). Only the
	 * snapshot command says true.
	 */
	readPaths?: boolean | undefined
}

/** The parameters once every rule has held. */
export type PlanParams = {
	asOf: string
	horizon: string
	/** Whether the household may move the horizon (cli ADR-0089); the horizon the reads use is in `horizon`. */
	horizonFrom: "household" | null
	scenarios: readonly string[]
	compare: { a: string; b: string } | null
	birthDate: string | null
	ages: readonly number[]
	monthly: boolean
	carryIn: boolean
	/** The chance reads' inputs, or null when the caller stated no Return model. */
	chance: ChancePlan | null
	/** The allowance reads' inputs, or null when none are stated: no `projection allowances` read is made. */
	allowances: AllowancePlan | null
	/** Whether the chance reads take `--outcomes` and the Snapshot holds the representative paths. */
	futures: boolean
	/** Whether the five representative paths are read in advance, for the offline Snapshot (web ADR 0020). */
	readPaths: boolean
}

/** One code per rule the parameters can break. */
export type ParamsErrorCode =
	| "as_of_required"
	| "invalid_as_of"
	| "horizon_required"
	| "invalid_horizon"
	| "horizon_before_as_of"
	| "compare_needs_two_names"
	| "invalid_birth_date"
	| "age_needs_birth_date"
	| "invalid_age"
	| "invalid_allowances"
	| ChanceErrorCode

/** A rule the parameters broke, with the sentence a person reads. */
export type ParamsError = { code: ParamsErrorCode; message: string }

/** Checks the parameters, returning the first rule they break. */
export function checkParams(
	input: PlanInput,
): { ok: true; params: PlanParams } | { ok: false; error: ParamsError } {
	const error =
		checkDates(input) ??
		checkAges(input) ??
		checkCompare(input) ??
		checkChance(input) ??
		checkAllowances(input.allowances)
	if (error) return { ok: false, error }
	// checkDates has held, so both dates are set; the fallbacks below are never taken.
	const {
		returnModel: _r,
		paths: _p,
		seed: _s,
		allowances: _a,
		futures: _f,
		readPaths: _w,
		...rest
	} = input
	return {
		ok: true,
		params: {
			...rest,
			asOf: input.asOf ?? "",
			horizon: input.horizon ?? "",
			horizonFrom: input.horizonFrom ?? null,
			chance: chancePlanOf(input),
			allowances: input.allowances ?? null,
			futures: input.futures ?? true,
			readPaths: input.readPaths ?? false,
		},
	}
}
