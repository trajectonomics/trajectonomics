import { describe, expect, test } from "bun:test"
import { modelKey, modelPriceOn } from "../src/price-catalog"

describe("the free route of a listed model", () => {
	test("adds Hy4 Flash at its stated list price", () => {
		expect(modelPriceOn("hy4-flash")).toMatchObject({
			input: 0.07,
			output: 0.281,
			cacheRead: 0.003,
			cacheWrite: null,
			source: { url: "https://www.tencentcloud.com/document/product/1300/78937" },
		})
	})

	test("prices a -free id as the model it routes to", () => {
		expect(modelKey("hy4-flash-free")).toBe("hy4-flash")
		expect(modelKey("opencode-go/hy4-flash-free")).toBe("hy4-flash")
		expect(modelPriceOn("hy4-flash-free")?.input).toBe(0.07)
		expect(modelPriceOn("opencode-go/hy4-flash-free")?.output).toBe(0.281)
		expect(modelKey("deepseek-v4.1-flash-free")).toBe("deepseek-v4.1-flash")
		expect(modelPriceOn("deepseek-v4.1-flash-free")?.input).toBe(0.15)
	})

	test("leaves a -free id whose base the catalogue does not price alone", () => {
		expect(modelKey("made-up-model-free")).toBe("made-up-model-free")
		expect(modelPriceOn("made-up-model-free")).toBeNull()
	})
})

describe("a pooled tiered id", () => {
	test("prices bare -tiered as its base model, like its effort variants", () => {
		expect(modelKey("gemini-4-hydrogen-tiered")).toBe("gemini-4-hydrogen")
		expect(modelPriceOn("gemini-4-hydrogen-tiered")?.input).toBe(1.5)
	})
})
