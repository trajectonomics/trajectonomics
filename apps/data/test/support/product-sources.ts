import type { Env } from "../../src/env"
import { PLAY_BUCKET, PLAY_INSTALLS_DAYS, PLAY_SA_KEY, playCsvBytes } from "./play-fixture"

export { PLAY_BUCKET, PLAY_INSTALLS_DAYS, PLAY_SA_KEY }

/** Synthetic placeholders and ids, hand-written; none is a credential or an install id. */
export const POSTHOG_KEY = "synthetic-posthog-key"
export const POLAR_KEY = "synthetic-polar-token"
export const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
export const OTHER_OWNER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
export const HOSTILE = "x') OR 1=1 --"

/** Every source has a key and at least one valid owner id unless a test names an override. */
export function testEnv(overrides: Partial<Env> = {}): Env {
	return {
		DB: {} as Env["DB"],
		AUTH_ISSUER: "https://auth.example.test",
		POSTHOG_PERSONAL_API_KEY: POSTHOG_KEY,
		POLAR_ACCESS_TOKEN: POLAR_KEY,
		OWNER_TELEMETRY_IDS: OWNER_ID,
		PLAY_SA_KEY,
		PLAY_REPORTS_BUCKET: PLAY_BUCKET,
		...overrides,
	}
}

/** The page-view days the synthetic PostHog project returns; hand-written and before `NOW_MS`. */
export const PAGE_VIEW_DAYS: readonly (readonly [string, number])[] = [
	["2026-11-23", 2],
	["2026-11-24", 3],
	["2026-11-25", 5],
]

/** A well-formed body for each JSON vendor; a test replaces one with a failure or a malformed body. */
export function bodyFor(url: string, init?: RequestInit): unknown {
	if (url.startsWith("https://eu.posthog.com")) {
		const query = typeof init?.body === "string" ? init.body : ""
		if (query.includes("$pageview")) {
			return { results: PAGE_VIEW_DAYS.map(([day, views]) => [day, views]) }
		}
		return { results: [[7]] }
	}
	if (url.startsWith("https://api.github.com")) return { stargazers_count: 42 }
	if (url.startsWith("https://api.npmjs.org")) return { downloads: 1234 }
	if (url.startsWith("https://oauth2.googleapis.com")) {
		return { access_token: "synthetic-play-token" }
	}
	return { periods: [{ annual_recurring_revenue: 120_000 }] }
}

/** A well-formed Response for any product vendor, including Play's UTF-16 CSV. */
export function responseFor(url: string, init?: RequestInit): Response {
	if (url.startsWith("https://storage.googleapis.com")) {
		return new Response(playCsvBytes(PLAY_INSTALLS_DAYS), { status: 200 })
	}
	return new Response(JSON.stringify(bodyFor(url, init)), { status: 200 })
}

export type SourceCall = { url: string; init?: RequestInit | undefined }

/** A fake fetch that fails one prefix and answers everything else with a valid body. */
export function fakeFetch(failPrefix: string | null = null) {
	const calls: SourceCall[] = []
	const fn = (async (input: unknown, init?: RequestInit): Promise<Response> => {
		const url = String(input)
		calls.push({ url, init })
		if (failPrefix !== null && url.startsWith(failPrefix)) {
			return new Response("{}", { status: 503 })
		}
		return responseFor(url, init)
	}) as unknown as typeof fetch
	return { fn, calls }
}

/** The messages a test cares about, in one place. */
export function warnings(warn: { mock: { calls: unknown[][] } }): string[] {
	return warn.mock.calls.map((call) => String(call[0]))
}
