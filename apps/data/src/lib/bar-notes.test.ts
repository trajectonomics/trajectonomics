import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
	CHECKER_OPACITY,
	ESTIMATE_NOTE,
	EXPORT_LABEL_FONT,
	EXPORT_LABEL_MIN_FONT,
	HATCH_NOTE,
	ROUGH_DASH,
	ROUGH_NOTE,
} from "./bar-notes"

const estimateCss = readFileSync(join(import.meta.dir, "../styles/estimate.css"), "utf8")

describe("the chart's shared notes and paint", () => {
	test("names each mark with the words a reader sees", () => {
		expect(ESTIMATE_NOTE).toContain("Checkered")
		expect(ROUGH_NOTE).toContain("Few meter points or under a day of use")
		expect(HATCH_NOTE).toBe("Hatched: the most we used, a lower bound, not the limit.")
	})

	test("the checker and dash match the stylesheet", () => {
		expect(estimateCss).toContain(`fill-opacity: ${CHECKER_OPACITY};`)
		expect(estimateCss).toContain(`stroke-dasharray: ${ROUGH_DASH};`)
	})

	test("an exported label keeps its words even at the smallest font", () => {
		expect(EXPORT_LABEL_FONT).toBeGreaterThan(EXPORT_LABEL_MIN_FONT)
		expect(EXPORT_LABEL_MIN_FONT).toBe(8)
	})
})
