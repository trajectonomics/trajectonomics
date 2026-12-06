import { describe, expect, test } from "bun:test"
import type { Credentials } from "../src/auth/credentials"
import { accessToken, type SessionDeps } from "../src/auth/session"
import { credentials, queueFetch, ROTATED_ACCESS, ROTATED_REFRESH, tokenBody } from "./support/auth"

const NOW_ISO = "2026-11-28T12:00:00.000Z"

describe("the issuer of a saved grant", () => {
	test("refresh uses the issuer saved with the grant, not the current default", async () => {
		const legacy = credentials({ issuer: "https://auth.trajectonomics.com" })
		const fetched = queueFetch([
			{
				status: 200,
				body: tokenBody({ access_token: ROTATED_ACCESS, refresh_token: ROTATED_REFRESH }),
			},
		])
		const saved: Credentials[] = []
		const deps: SessionDeps = {
			fetch: fetched.fetch,
			nowIso: () => NOW_ISO,
			read: () => legacy,
			save: (next) => {
				saved.push(next)
			},
			sleep: () => Promise.resolve(),
		}

		expect(await accessToken(legacy, deps)).toBe(ROTATED_ACCESS)
		expect(fetched.calls[0]!.url).toBe("https://auth.trajectonomics.com/api/auth/oauth2/token")
		expect(saved[1]).toEqual({ ...legacy, refreshToken: ROTATED_REFRESH, refreshedAt: NOW_ISO })
	})
})
