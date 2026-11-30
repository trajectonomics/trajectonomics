import { type ModelPrice, model } from "./types"

const DEEPSEEK = "https://api-docs.deepseek.com/quick_start/pricing"
const GEMINI = "https://aistudio.google.com/docs/pricing"
const GROK = "https://docs.x.ai/docs/models"
const ZAI = "https://docs.z.ai/guides/overview/pricing"
const MINIMAX = "https://platform.minimax.io/docs/guides/pricing-paygo"
const META = "https://dev.meta.ai/docs/pricing-rate-limits"
const TENCENT = "https://www.tencentcloud.com/document/product/1300/78937"

/** Every vendor here states no cache-write price, so the helper supplies the null. */
const listed = (input: number, output: number, cacheRead: number, url: string, quote: string) =>
	model(input, output, cacheRead, null, url, quote)

/**
 * The other vendors' list prices per million tokens. DeepSeek's figures are its off-peak prices;
 * peak prices are double, which the notes behind a chart say.
 */
export const otherModels: Readonly<Record<string, ModelPrice>> = {
	"deepseek-v4.1-flash": listed(
		0.15,
		0.6,
		0.003,
		DEEPSEEK,
		"deepseek-flash (DeepSeek-V4.1-Flash-1017): cache hit $0.003, cache miss $0.15, output $0.6 (off-peak)",
	),
	"deepseek-v4-pro": listed(
		0.66,
		1.98,
		0.022,
		DEEPSEEK,
		"deepseek-pro: cache hit $0.022, cache miss $0.66, output $1.98 (off-peak)",
	),
	"gemini-4-hydrogen": listed(
		1.5,
		7.5,
		0.075,
		GEMINI,
		"Gemini 4 Hydrogen: input $1.50, cached input $0.075, output $7.50 per 1M tokens",
	),
	"gemini-4-argon": listed(
		2,
		10,
		0.1,
		GEMINI,
		"Gemini 4 Argon: input $2, cached input $0.10, output $10 per 1M tokens",
	),
	"gemini-4-neon": listed(
		3,
		15,
		0.15,
		GEMINI,
		"Input price $3.00; Output price (including thinking tokens) $15.00; Context caching price $0.15",
	),
	"hy4-flash": listed(
		0.07,
		0.281,
		0.003,
		TENCENT,
		"Hy4 flash | hy4-flash | 0.07 | 0.281 | 0.003 (Input, Output, Cache; USD / million tokens)",
	),
	"grok-4.7": listed(
		2,
		6,
		0.5,
		GROK,
		"Grok 4.7 (under 200k prompt): input $2, cached input $0.50, output $6 per 1M tokens",
	),
	"glm-5.3-flash": listed(
		0.15,
		0.5,
		0.03,
		ZAI,
		"GLM-5.3-Flash: input $0.15, cached input $0.03, output $0.50 per 1M tokens",
	),
	"minimax-m3": listed(
		0.3,
		1.2,
		0.06,
		MINIMAX,
		"MiniMax M3: input $0.30, cached input $0.06, output $1.20 per 1M tokens",
	),
	"muse-spark-1.3": listed(
		1.25,
		4.25,
		0.15,
		META,
		"muse-spark-1.3 Standard: cached input $0.15, input $1.25, output $4.25",
	),
	// Meta prices this per tier of total input; coding requests fall into the 200K-and-under tier.
	"muse-ember-1.0": listed(
		0.1,
		0.5,
		0.004,
		META,
		"muse-ember-1.0 Standard (<=200K input): cached input $0.004, input $0.10, output $0.50",
	),
	"muse-wonder-1.0": listed(
		4,
		20,
		0.2,
		META,
		"muse-wonder-1.0 Standard: cached input $0.20, input $4.00, output $20.00",
	),
}
