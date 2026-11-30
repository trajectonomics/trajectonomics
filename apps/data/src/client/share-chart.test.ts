import { afterEach, describe, expect, mock, test } from "bun:test"
import { ESTIMATE_NOTE, HATCH_NOTE, ROUGH_NOTE } from "../lib/bar-notes"
import type { PlanBar } from "../lib/plan-bars"
import type { ChartShareState } from "./share-chart"

/** The browser's PNG step is the only part of a share that needs a DOM. */
mock.module("./chart-share", () => ({
	downloadBlob: () => {},
	readColours: () => ({
		background: "#ffffff",
		foreground: "#0a0a0a",
		muted: "#525252",
		grid: "#e5e5e5",
		ink: () => "#171717",
	}),
	resolveColour: (value: string) => value.trim(),
	svgToPng: async () => new Blob(["png"], { type: "image/png" }),
}))

const { chartOptions, isShareAbort, nativeShare } = await import("./share-chart")

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator")

afterEach(() => {
	if (originalNavigator === undefined) delete (globalThis as { navigator?: Navigator }).navigator
	else Object.defineProperty(globalThis, "navigator", originalNavigator)
})

function state(bars: PlanBar[] = []): ChartShareState {
	return {
		bars,
		view: "mix",
		window: "thirtyDays",
		unit: "tokens",
		day: "2026-11-30",
		takeaway: "Every tier, in 30 days",
	}
}

function bar(overrides: Partial<PlanBar> = {}): PlanBar {
	return {
		plan: "cursor",
		key: "cursor:Fallback",
		planName: "Cursor",
		tier: null,
		unit: "tokens",
		kind: "fallback",
		tokens: 1200,
		low: null,
		high: null,
		rough: false,
		points: null,
		derived: false,
		scaledFrom: null,
		factor: null,
		mixScaled: false,
		model: null,
		mix: [],
		collecting: null,
		...overrides,
	}
}

function stubNavigator(
	canShare: ((data: object) => boolean) | undefined,
	share: (data: object) => Promise<void>,
): void {
	Object.defineProperty(globalThis, "navigator", {
		value: { canShare, share },
		configurable: true,
		writable: true,
	})
}

describe("chartOptions notes", () => {
	test("names every provenance its bars need, from one shared set of words", () => {
		const notes = chartOptions(
			state([
				bar({ scaledFrom: "Pro" }),
				bar({ plan: "meta", key: "meta:Max", kind: "fallback" }),
				bar({ plan: "google", key: "google:Ultra", kind: "estimate", rough: true }),
			]),
		).notes
		expect(notes).toEqual([ESTIMATE_NOTE, HATCH_NOTE, ROUGH_NOTE])
	})

	test("a chart with no fallback bar carries no hatch note", () => {
		expect(chartOptions(state([bar({ kind: "estimate", scaledFrom: null })])).notes).toEqual([])
	})
})

describe("nativeShare", () => {
	test("shares a PNG file when the browser accepts files", async () => {
		const share = mock(async (_data: object) => {})
		stubNavigator(() => true, share)
		expect(await nativeShare(state(), "https://trajectonomics.com/data/?plans=all")).toBe(true)
		const sent = share.mock.calls[0]?.[0] as { files?: File[]; url: string } | undefined
		expect(sent?.files?.[0]).toBeInstanceOf(File)
		expect(sent?.url).toBe("https://trajectonomics.com/data/?plans=all")
	})

	test("shares a plain link when files are not accepted", async () => {
		const share = mock(async (_data: object) => {})
		stubNavigator(() => false, share)
		expect(await nativeShare(state(), "https://trajectonomics.com/data/")).toBe(true)
		const sent = share.mock.calls[0]?.[0] as { files?: File[]; text: string } | undefined
		expect(sent?.files).toBeUndefined()
		expect(sent?.text).toBe("Every tier, in 30 days")
	})

	test("reports that no native share exists so the menu can open", async () => {
		Object.defineProperty(globalThis, "navigator", {
			value: {},
			configurable: true,
			writable: true,
		})
		expect(await nativeShare(state(), "https://trajectonomics.com/data/")).toBe(false)
	})

	test("a dismissed share sheet is an abort, not a failure", async () => {
		const abort = Object.assign(new Error("dismissed"), { name: "AbortError" })
		stubNavigator(
			undefined,
			mock(async () => Promise.reject(abort)),
		)
		const caught = await nativeShare(state(), "https://trajectonomics.com/data/").catch(
			(error: unknown) => error,
		)
		expect(isShareAbort(caught)).toBe(true)
	})

	test("a real share failure is not an abort, so the caller opens the menu", async () => {
		const failure = new Error("share unavailable")
		stubNavigator(
			undefined,
			mock(async () => Promise.reject(failure)),
		)
		const caught = await nativeShare(state(), "https://trajectonomics.com/data/").catch(
			(error: unknown) => error,
		)
		expect(isShareAbort(caught)).toBe(false)
		expect(caught).toBe(failure)
	})
})
