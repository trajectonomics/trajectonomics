import { describe, expect, test } from "bun:test"
import { modelName } from "./model-name"

describe("modelName", () => {
	test("names the models we run", () => {
		expect(modelName("claude-opus-5-5")).toBe("Opus 5.5")
		expect(modelName("claude-opus-5-5-high")).toBe("Opus 5.5 (high)")
		expect(modelName("gemini-4-neon-medium")).toBe("Gemini 4 Neon (medium)")
		expect(modelName("gemini-4-hydrogen-tiered-high")).toBe("Gemini 4 Hydrogen Tiered (high)")
		expect(modelName("claude-sonnet-5-5")).toBe("Sonnet 5.5")
		expect(modelName("claude-haiku-5-5")).toBe("Haiku 5.5")
		expect(modelName("deepseek-v4.1-flash")).toBe("DeepSeek V4.1 Flash")
		expect(modelName("hy4-flash-free")).toBe("Hy4 Flash")
		expect(modelName("muse-ember-1.0")).toBe("Muse Ember")
		expect(modelName("muse-spark-1.3")).toBe("Muse Spark 1.3")
		expect(modelName("muse-wonder-1.0")).toBe("Muse Wonder")
		expect(modelName("gemini-4-neon-high")).toBe("Gemini 4 Neon (high)")
		expect(modelName("grok-4.7")).toBe("Grok 4.7")
	})

	test("moves a trailing reasoning suffix into parentheses", () => {
		expect(modelName("claude-opus-5-5-reasoning")).toBe("Opus 5.5 (reasoning)")
		expect(modelName("grok-4.7-thinking")).toBe("Grok 4.7 (thinking)")
		expect(modelName("made-up-model-reasoning")).toBe("made-up-model (reasoning)")
	})

	test("keeps an unknown id as it was written", () => {
		expect(modelName("made-up-model")).toBe("made-up-model")
		expect(modelName("")).toBe("")
	})
})
