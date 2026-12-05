import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { FILE_DEPS } from "../src/auth/credential-fs"
import { deleteCredentials, readCredentials, writeCredentials } from "../src/auth/credentials"
import type { AuthFetch } from "../src/auth/http"
import { type LoginDeps, login } from "../src/auth/login"
import { logout } from "../src/auth/logout"
import { accessToken, type SessionDeps } from "../src/auth/session"
import {
	ACCOUNT_ID,
	credentials,
	deviceBody,
	fakeJwt,
	ROTATED_ACCESS,
	ROTATED_REFRESH,
	tokenBody,
} from "./support/auth"

const NOW_ISO = "2026-11-28T12:00:00.000Z"
const ISSUER = "https://auth.synthetic.test"

function deferred() {
	let resolve: () => void = () => {}
	const promise = new Promise<void>((done) => {
		resolve = done
	})
	return { promise, resolve }
}

let root: string | null = null

function makeCredentialsFile(): string {
	root = mkdtempSync(join(tmpdir(), "traj-rotation-"))
	const dir = join(root, ".config/traj-data")
	mkdirSync(dir, { recursive: true })
	const file = join(dir, "credentials.json")
	writeCredentials(file, credentials(), FILE_DEPS)
	return file
}

afterEach(() => {
	if (root !== null) rmSync(root, { recursive: true, force: true })
	root = null
})

function realFileDeps(file: string, fetch: AuthFetch): SessionDeps {
	return {
		fetch,
		nowIso: () => NOW_ISO,
		read: () => readCredentials(file, FILE_DEPS),
		save: (next) => writeCredentials(file, next, FILE_DEPS),
		sleep: async () => {},
	}
}

/** A refresh held open until the test has acted on the file; it never rotates the grant. */
function gatedRefresh() {
	const gate = deferred()
	const began = deferred()
	const fetch: AuthFetch = async () => {
		began.resolve()
		await gate.promise
		return {
			ok: true,
			status: 200,
			json: async () => tokenBody({ access_token: ROTATED_ACCESS, refresh_token: ROTATED_REFRESH }),
		}
	}
	return { began: began.promise, fetch, release: gate.resolve }
}

describe("a refresh racing logout and login", () => {
	test("a logout during a refresh leaves no file behind", async () => {
		const file = makeCredentialsFile()
		const refresh = gatedRefresh()
		const pending = accessToken(credentials(), realFileDeps(file, refresh.fetch))
		await refresh.began

		const outs: string[] = []
		const outcome = await logout({
			fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
			read: () => readCredentials(file, FILE_DEPS),
			remove: () => deleteCredentials(file, FILE_DEPS),
			defaultIssuer: ISSUER,
			log: () => {},
			out: (line) => outs.push(line),
		})

		expect(outcome.exitCode).toBe(0)
		expect(outs).toEqual(["Signed out."])
		expect(existsSync(file)).toBe(false)
		refresh.release()
		expect(await pending).toBe(ROTATED_ACCESS)
		expect(existsSync(file)).toBe(false)
	})

	test("a sign-in saved during a refresh is not overwritten", async () => {
		const file = makeCredentialsFile()
		const refresh = gatedRefresh()
		const pending = accessToken(credentials(), realFileDeps(file, refresh.fetch))
		await refresh.began

		let now = Date.parse("2026-11-28T12:05:00.000Z")
		const loginDeps: LoginDeps = {
			fetch: async (url) => {
				if (url.endsWith("/device/code")) {
					return { ok: true, status: 200, json: async () => deviceBody() }
				}
				return {
					ok: true,
					status: 200,
					json: async () =>
						tokenBody({
							access_token: fakeJwt({ sub: ACCOUNT_ID }),
							refresh_token: "rt-test-login",
						}),
				}
			},
			sleep: async (milliseconds) => {
				now += milliseconds
			},
			nowMs: () => now,
			save: (next) => writeCredentials(file, next, FILE_DEPS),
			read: () => readCredentials(file, FILE_DEPS),
			log: () => {},
			out: () => {},
		}

		expect(await login(ISSUER, loginDeps)).toEqual({ ok: true, accountId: ACCOUNT_ID })
		const signedIn = readCredentials(file, FILE_DEPS)
		expect(signedIn?.refreshToken).toBe("rt-test-login")

		refresh.release()
		expect(await pending).toBe(ROTATED_ACCESS)
		expect(readCredentials(file, FILE_DEPS)).toEqual(signedIn)
	})
})
