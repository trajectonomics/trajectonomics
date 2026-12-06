import { describe, expect, test } from "bun:test"
import type { Credentials } from "../src/auth/credentials"
import type { AuthFetch } from "../src/auth/http"
import { accessToken, type SessionDeps, SignInExpiredError } from "../src/auth/session"
import {
	credentials,
	formFields,
	REFRESH_TOKEN,
	ROTATED_ACCESS,
	ROTATED_REFRESH,
	tokenBody,
} from "./support/auth"

const NOW_ISO = "2026-11-28T12:00:00.000Z"

function deferred() {
	let resolve: () => void = () => {}
	const promise = new Promise<void>((done) => {
		resolve = done
	})
	return { promise, resolve }
}

/** One fake credentials file shared by every run, with a signal when it first rotates. */
function memoryFile(initial: Credentials) {
	let current: Credentials = initial
	const rotated = deferred()
	let hasRotated = false
	return {
		read: (): Credentials | null => current,
		save: (next: Credentials): void => {
			current = next
			if (!hasRotated && next.refreshToken !== initial.refreshToken) {
				hasRotated = true
				rotated.resolve()
			}
		},
		current: (): Credentials => current,
		rotated: rotated.promise,
	}
}

/** A fake auth server that rotates the refresh token once per accepted grant. */
function rotatingServer(rotated: Promise<void>) {
	const valid = new Set([REFRESH_TOKEN])
	const calls: string[] = []
	const grants: { accessToken: string; refreshToken: string }[] = []
	let generation = 1
	const fetch: AuthFetch = async (_url, init) => {
		const token = formFields({ init })["refresh_token"] ?? ""
		calls.push(token)
		if (!valid.has(token)) {
			// The loser reaches auth only after the winner rotated; let the winner save first.
			await rotated
			return { ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) }
		}
		valid.delete(token)
		generation += 1
		const grant = { accessToken: `at-test-${generation}`, refreshToken: `rt-test-${generation}` }
		grants.push(grant)
		valid.add(grant.refreshToken)
		return {
			ok: true,
			status: 200,
			json: async () =>
				tokenBody({ access_token: grant.accessToken, refresh_token: grant.refreshToken }),
		}
	}
	return { calls, fetch, grants }
}

describe("overlapping credential runs", () => {
	test("both runs finish when the first rotates the refresh token away", async () => {
		const file = memoryFile(credentials())
		const server = rotatingServer(file.rotated)
		const deps: SessionDeps = {
			fetch: server.fetch,
			nowIso: () => NOW_ISO,
			read: file.read,
			save: file.save,
			sleep: async () => {},
		}

		const tokens = await Promise.all([
			accessToken(credentials(), deps),
			accessToken(credentials(), deps),
		])

		expect(server.calls).toEqual([REFRESH_TOKEN, REFRESH_TOKEN, ROTATED_REFRESH])
		expect(tokens.sort()).toEqual([ROTATED_ACCESS, "at-test-3"])
		expect(server.grants.map((grant) => grant.accessToken)).toEqual(tokens)
		expect(file.current().refreshToken).toBe("rt-test-3")
	})

	test("an invalid_grant with an unchanged file still reports the sign-in as expired", async () => {
		const file = memoryFile(credentials())
		const sleeps: number[] = []
		let calls = 0
		const deps: SessionDeps = {
			fetch: async () => {
				calls += 1
				return { ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) }
			},
			nowIso: () => NOW_ISO,
			read: file.read,
			save: file.save,
			sleep: async (milliseconds) => {
				sleeps.push(milliseconds)
			},
		}

		const error = await accessToken(credentials(), deps).catch((reason: unknown) => reason)

		expect(error).toBeInstanceOf(SignInExpiredError)
		expect(calls).toBe(1)
		expect(sleeps).toEqual([])
		expect(file.current()).toEqual(credentials())
	})
})
