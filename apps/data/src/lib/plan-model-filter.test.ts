import { describe, expect, test } from "bun:test"
import { modelVisible, planModelKeys } from "./model-selection"
import { planBars } from "./plan-bars"
import { barsForView, emptyBarsNote, missingModelPlans } from "./plan-model-bars"
import { tierBars } from "./tier-variants"
import type { Limit, ModelLimit, Peak, PeakWindowKey, PlanPeak, UsageRow } from "./types"

const DAY = "2026-11-27"
const OLD = { claude: "2026-11-01" }

function usage(plan: string, model: string, tokensTotal = 30): UsageRow {
	return {
		day: DAY,
		plan,
		model,
		tokensIn: 10,
		tokensOut: 20,
		cacheRead: 0,
		cacheWrite: 0,
		tokensTotal,
		requests: 1,
		granularity: "day",
		bestEffort: false,
	}
}

function peak(tokens: number): Peak {
	return { tokens, fromDay: "2026-11-20", cacheRead: 0 }
}

function limit(tokens: number, overrides: Partial<Limit> = {}): Limit {
	return {
		tokens,
		low: Math.round(tokens * 0.9),
		high: Math.round(tokens * 1.1),
		points: 10,
		readings: 3,
		rough: false,
		...overrides,
	}
}

function own(model: string, tokens: number): ModelLimit {
	const low = Math.round(tokens * 0.9)
	const high = Math.round(tokens * 1.1)
	return {
		model,
		tokens,
		low,
		high,
		processed: { value: tokens, low, high },
		usd: { value: tokens / 1000, low: low / 1000, high: high / 1000 },
		points: 10,
		readings: 3,
		rough: false,
	}
}

function plan(overrides: Partial<PlanPeak> = {}): PlanPeak {
	return {
		plan: "claude",
		tier: "Max",
		fiveHours: peak(100),
		sevenDays: peak(1_000),
		thirtyDays: peak(5_000),
		limits: null,
		measured: [],
		...overrides,
	}
}

/** Claude with a measured meter mix and one model of its own over the week. */
function withOwn(byModel: ModelLimit[]): PlanPeak {
	return plan({
		limits: {
			fiveHours: null,
			sevenDays: limit(1_000, {
				mix: [{ model: "claude-opus-5-5", tokens: 1, processed: 1, usd: 1 }],
				byModel,
			}),
			thirtyDays: null,
		},
	})
}

/** A plan whose week and month windows are still filling: a collecting bar with no model mix. */
function collectingPlan(): PlanPeak {
	return plan({ plan: "cursor", tier: "Premium" })
}

const barsOf = (plans: PlanPeak[]) =>
	planBars(plans, { day: DAY, planSince: OLD, window: "sevenDays" })
const ROWS = [usage("claude", "claude-opus-5-5"), usage("cursor", "composer-2")]
const shown = (bars: ReturnType<typeof barsOf>, view: "model" | "mix", models: Set<string>) =>
	barsForView(bars, view).filter((bar) => modelVisible(models, bar, planModelKeys(ROWS, models)))

describe("a None model filter", () => {
	const plans = [withOwn([own("claude-opus-5-5", 900)]), collectingPlan()]
	const planSince = { claude: OLD.claude, cursor: DAY }
	const windows: PeakWindowKey[] = ["fiveHours", "sevenDays", "thirtyDays"]
	const none = new Set<string>()

	test("hides every bar, including a collecting one, in both views and every window", () => {
		for (const window of windows) {
			const bars = tierBars(planBars(plans, { day: DAY, planSince, window }), window)
			const keys = planModelKeys(ROWS, none)
			expect(barsForView(bars, "mix").length).toBeGreaterThan(0)
			for (const view of ["model", "mix"] as const) {
				expect(barsForView(bars, view).filter((bar) => modelVisible(none, bar, keys))).toEqual([])
			}
		}
	})

	test("hides a collecting bar once its plan's only model is unticked", () => {
		const bars = planBars([collectingPlan()], { day: DAY, planSince, window: "sevenDays" })
		const collecting = barsForView(bars, "mix")
		expect(collecting.map((bar) => [bar.kind, bar.mix.length])).toEqual([["collecting", 0]])
		expect(shown(bars, "mix", new Set(["composer-2"])).map((bar) => bar.key)).toEqual([
			"cursor:Premium",
		])
		expect(shown(bars, "mix", new Set(["claude-opus-5-5"]))).toEqual([])
	})
})

describe("missingModelPlans", () => {
	const bars = barsOf([
		withOwn([own("claude-opus-5-5", 900)]),
		plan({ plan: "cursor", tier: "Premium", sevenDays: peak(1_200) }),
	])

	test("names a ticked plan whose ticked models have no model bar", () => {
		expect(missingModelPlans(bars, planModelKeys(ROWS, null), null)).toEqual(["Cursor"])
	})

	test("does not name a plan with no ticked model", () => {
		const models = new Set(["claude-opus-5-5"])
		expect(missingModelPlans(bars, planModelKeys(ROWS, models), models)).toEqual([])
	})

	test("does not name a plan the Plans filter unticked", () => {
		const plans = new Set(["claude:Max"])
		expect(missingModelPlans(bars, planModelKeys(ROWS, null), plans)).toEqual([])
	})

	test("does not name a plan whose model bar the model filter hides", () => {
		// Claude's model bar exists in this window, so it is not missing one while unticked.
		const models = new Set(["composer-2"])
		expect(missingModelPlans(bars, planModelKeys(ROWS, models), null)).toEqual(["Cursor"])
	})
})

describe("emptyBarsNote", () => {
	test("offers My real mix only when the model view has no bars at all", () => {
		expect(emptyBarsNote("model", 0)).toEqual({
			text: "No single-model estimate for this window yet.",
			mixLink: true,
		})
		expect(emptyBarsNote("model", 3)).toEqual({
			text: "Nothing ticked in the filters.",
			mixLink: false,
		})
		expect(emptyBarsNote("mix", 0)).toEqual({
			text: "No plan has a figure for this window yet.",
			mixLink: false,
		})
		expect(emptyBarsNote("mix", 2)).toEqual({
			text: "Nothing ticked in the filters.",
			mixLink: false,
		})
	})
})
