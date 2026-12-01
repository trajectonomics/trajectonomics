import { describe, expect, spyOn, test } from "bun:test"
import { fetchProductMetrics } from "../src/sources/product"
import { NOW_MS } from "./support/fixtures"
import {
	fakeFetch,
	HOSTILE,
	OTHER_OWNER_ID,
	OWNER_ID,
	testEnv,
	warnings,
} from "./support/product-sources"

const SKIPPED = "data: product metric weekly_people skipped (owner ids missing or invalid)"

/** Each shape of a broken secret, hand-written and synthetic. */
const BAD_LISTS: readonly [string, string | undefined][] = [
	["unset", undefined],
	["empty", ""],
	["newline-separated", `${OWNER_ID}\n${OTHER_OWNER_ID}`],
	["semicolon-separated", `${OWNER_ID};${OTHER_OWNER_ID}`],
	["quoted", `'${OWNER_ID}'`],
	["one bad item", `${OWNER_ID},${HOSTILE}`],
]

describe("the owner exclusion fails closed", () => {
	for (const [label, raw] of BAD_LISTS) {
		test(`skips weekly_people and never calls PostHog when ids are ${label}`, async () => {
			const warn = spyOn(console, "warn").mockImplementation(() => {})
			try {
				const { fn, calls } = fakeFetch()
				const env = testEnv()
				if (raw === undefined) delete env.OWNER_TELEMETRY_IDS
				else env.OWNER_TELEMETRY_IDS = raw
				const rows = await fetchProductMetrics(env, fn, NOW_MS)
				expect(rows.map((row) => row.metric)).not.toContain("weekly_people")
				expect(rows).toHaveLength(6)
				expect(
					calls.some(
						(call) =>
							call.url.startsWith("https://eu.posthog.com") &&
							String(call.init?.body).includes("traj_command_run"),
					),
				).toBe(false)
				expect(warnings(warn)).toContain(SKIPPED)
				expect(warnings(warn).some((message) => message.includes(OWNER_ID))).toBe(false)
			} finally {
				warn.mockRestore()
			}
		})
	}

	test("a valid list is called and quoted into NOT IN", async () => {
		const { fn, calls } = fakeFetch()
		const rows = await fetchProductMetrics(
			testEnv({ OWNER_TELEMETRY_IDS: `${OTHER_OWNER_ID}, ${OWNER_ID}` }),
			fn,
			NOW_MS,
		)
		expect(rows.map((row) => row.metric)).toContain("weekly_people")
		const posthog = calls.find((call) => call.url.startsWith("https://eu.posthog.com"))
		const body = JSON.parse(String(posthog?.init?.body)) as { query: { query: string } }
		expect(body.query.query).toContain(`NOT IN ('${OTHER_OWNER_ID}', '${OWNER_ID}')`)
	})
})
