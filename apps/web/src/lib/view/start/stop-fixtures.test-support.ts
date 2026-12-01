/**
 * Step Stop's fixtures: a Snapshot whose "My plan" holds a body's answers, an FI answer, a stored stop and a
 * projection, so the form, the timeline and Your life read what a save leaves.
 */
import type { Fi, Snapshot, TaxProfile, TaxYear } from "../../contract"
import type { SetupEdit } from "../../edit/setup-edit"
import { SETUP_HASH, SETUP_HOUSEHOLD_HASH } from "../../edit/setup-fixtures.test-support"
import { fiFixture, REFERENCE } from "../fi/fixtures.test-support"
import { projectionRunFixture } from "../projection/fixtures.test-support"
import type { LedgerAccount } from "./route-fixtures.test-support"
import { SETUP_PLAN_NAME, STOP_WORK } from "./setup"
import { taxSnapshot } from "./tax-fixtures.test-support"

/** The CLI's FI answer the Stop fixtures state: the probe's date and the holder's age on it. */
export const STOP_FI: Extract<Fi["fi"], { reachable: true }> = {
	reachable: true,
	fiDate: "2036-03-01",
	reference: REFERENCE,
	ages: [{ person: "me", age: 32 }],
}

/** One run-out, as the projection states it. */
export type FixtureRunOut = { readonly date: string; readonly unmet: string }

/** Everything a Stop fixture may state beyond the body. */
export interface StopFixtureOptions {
	readonly fi?: Fi["fi"] | null
	readonly stopDate?: string | null
	readonly runsOut?: FixtureRunOut | null
	readonly horizon?: string
	readonly lifeEnds?: readonly { readonly person: string; readonly on: string | null }[]
	readonly taxYears?: readonly TaxYear[]
	readonly tax?: TaxProfile | null
	readonly accounts?: readonly LedgerAccount[]
	readonly contentHash?: string
	readonly householdHash?: string
}

/** Writes the stored stop and life ends onto the plan's own `scenario show`, when the test states them. */
function storeStop(base: Snapshot, options: StopFixtureOptions): void {
	const show = base.reads.documents[SETUP_PLAN_NAME]
	if (show?.ok !== true) return
	show.data.scenario.document.milestones =
		options.stopDate == null ? [] : [{ id: STOP_WORK, criteria: [{ on: options.stopDate }] }]
	if (options.lifeEnds !== undefined && show.data.scenario.household != null) {
		show.data.scenario.household.lifeEnds = [...options.lifeEnds]
	}
}

/** The projection the fixture states, with the run-out and tax years a test gives it. */
function projectionOf(
	body: SetupEdit,
	options: StopFixtureOptions,
): Snapshot["reads"]["projections"][string] {
	return {
		argv: [],
		ok: true,
		data: projectionRunFixture({
			asOf: body.asOf,
			horizon: options.horizon ?? "2053-12-31",
			runsOut: options.runsOut ?? null,
			taxYears: [...(options.taxYears ?? [])],
		}),
	}
}

/** A Snapshot whose "My plan" holds a body's answers, a stored stop, an FI answer and a projection. */
export function stopSnapshot(body: SetupEdit, options: StopFixtureOptions = {}): Snapshot {
	const base = taxSnapshot(body, {
		...(options.tax === undefined ? {} : { tax: options.tax }),
		...(options.taxYears === undefined ? {} : { taxYears: options.taxYears }),
		...(options.accounts === undefined ? {} : { accounts: options.accounts }),
		contentHash: options.contentHash ?? SETUP_HASH,
		householdHash: options.householdHash ?? SETUP_HOUSEHOLD_HASH,
	})
	const fi = options.fi === undefined ? STOP_FI : options.fi
	storeStop(base, options)
	return {
		...base,
		reads: {
			...base.reads,
			fi:
				fi === null
					? {}
					: { [SETUP_PLAN_NAME]: { argv: [], ok: true, data: fiFixture(fi, { fi }) } },
			projections: { [SETUP_PLAN_NAME]: projectionOf(body, options) },
		},
	}
}
