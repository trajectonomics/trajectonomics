import { afterEach, describe, expect, test } from "bun:test"
import type { Snapshot } from "../lib/contract"
import type { EditOutcome } from "../lib/edit/outcome"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { setupAnswersOf } from "../lib/view/start/answers"
import { planLedger } from "../lib/view/start/route-fixtures.test-support"
import { setupFixtures } from "../lib/view/start/spend-fixtures.test-support"
import {
	dropStaleRetryBase,
	forgetRetryBase,
	keepRefusedAnswers,
	retryBaseLive,
	setupHashesOf,
	startAnswersOf,
} from "./setup-retry.svelte.js"

const HASH = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`

/** The hashes the page held when it sent its body. */
const HELD = { contentHash: HASH("a"), householdHash: HASH("b") }

/** The couple's answers, with the end, the Owners and the stop age the stripped re-read loses. */
const SENT = coupleBody({ expect: HELD })

/** The Snapshot the page held when it sent `SENT`. */
const HELD_SNAPSHOT = setupFixtures(SENT, HELD)

/** The re-read after the stripped household write: no Anchors and no Owners, with both hashes moved. */
const STRIPPED = planLedger({
	parts: {
		contentHash: HASH("c"),
		householdHash: HASH("d"),
		household: {
			schemaVersion: 3,
			people: [
				{ id: "me", role: "holder", born: "2003-06", lifeExpectancy: 90 },
				{ id: "dep-1", role: "dependent", relation: "child", born: "2021-06", lifeExpectancy: 90 },
				{ id: "partner", role: "partner", born: "2002-03", lifeExpectancy: 85 },
			],
			anchors: [],
			owners: [],
			married: true,
		},
		flows: SENT.costs.map((cost) => ({
			id: cost.id,
			kind: "expense" as const,
			displayLabel: cost.label,
			amount: cost.amount,
			frequency: cost.frequency,
			start: SENT.asOf,
		})),
	},
})

type Refused = Extract<EditOutcome, { kind: "refused" }>

/** One refusal: whether a real write landed, and the Snapshot it answered. */
function refused(
	wrote: boolean,
	code = "database_busy",
	snapshot: Snapshot | null = STRIPPED,
): Refused {
	return { kind: "refused", error: { code, exitCode: 2, message: "busy" }, snapshot, wrote }
}

/** The stripped answers the page reads when no base is kept. */
const STRIPPED_ANSWERS = setupAnswersOf(STRIPPED)

afterEach(forgetRetryBase)

describe("the retry base a refused save-setup keeps", () => {
	// Mutation: drop the `live` check, and a stale draft's body sets a base this fails on.
	test("a live body from a refusal that wrote keeps the answers it sent, under the new hashes", () => {
		keepRefusedAnswers(SENT, HELD_SNAPSHOT, refused(true), true)
		const kept = startAnswersOf(STRIPPED)
		expect(kept.expect).toEqual(setupHashesOf(STRIPPED))
		expect(kept.costs).toEqual(SENT.costs)
		expect(kept.accountOwners).toEqual(SENT.accountOwners)
		expect(kept.stopAge).toBe(SENT.stopAge)
		expect(retryBaseLive(STRIPPED)).toBe(true)
	})

	// Mutation: set the base without `outcome.wrote`, and this passes where it must not.
	test("a refusal with wrote: false keeps no answers", () => {
		keepRefusedAnswers(SENT, HELD_SNAPSHOT, refused(false), true)
		expect(startAnswersOf(STRIPPED)).toEqual(STRIPPED_ANSWERS)
	})

	// Mutation: set the base for scenario_changed too, and another writer's plan is overwritten on the retry.
	test("a scenario_changed refusal keeps no answers, even when it wrote", () => {
		keepRefusedAnswers(SENT, HELD_SNAPSHOT, refused(true, "scenario_changed"), true)
		expect(startAnswersOf(STRIPPED)).toEqual(STRIPPED_ANSWERS)
	})

	// Mutation: drop the body's `expect` check, and a body built from an older Snapshot sets a base.
	test("a body whose expect is not the held Snapshot's hashes keeps no answers", () => {
		const stale = { ...SENT, expect: { contentHash: HASH("e"), householdHash: HASH("f") } }
		keepRefusedAnswers(stale, HELD_SNAPSHOT, refused(true), true)
		expect(startAnswersOf(STRIPPED)).toEqual(STRIPPED_ANSWERS)
	})

	// Mutation: keep the base past a moved Snapshot, and the old answers come back over the new plan.
	test("a Snapshot with other hashes ignores the base, and dropping it forgets the answers", () => {
		keepRefusedAnswers(SENT, HELD_SNAPSHOT, refused(true), true)
		const other = setupFixtures(SENT, { contentHash: HASH("e"), householdHash: HASH("f") })
		expect(startAnswersOf(other)).toEqual(setupAnswersOf(other))
		dropStaleRetryBase(other)
		expect(startAnswersOf(STRIPPED)).toEqual(STRIPPED_ANSWERS)
	})
})
