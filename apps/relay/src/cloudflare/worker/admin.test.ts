import { expect, test } from "bun:test"
import { timingSafeEqual } from "node:crypto"
import type { TokenSubtle } from "../admin-token"
import { adminRoute } from "./admin"
import { atOf, RECOVERY_WINDOW_MS } from "./admin-input"
import type { Env } from "./env"

/** The gate answers before any object is reached, so a fake env with no namespaces is enough for these cases. */
const TOKEN = "0123456789abcdef0123456789abcdef"
const SPACE = "0123456789abcdef0123456789abcdef"

/** WebCrypto's digest, and Node's constant-time comparison standing in for the Workers' `timingSafeEqual`. */
const subtle: TokenSubtle = {
	digest: crypto.subtle.digest.bind(crypto.subtle),
	timingSafeEqual: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)),
}

function envWith(vars: Record<string, string>): Env {
	return vars as unknown as Env
}

function request(path: string, init: RequestInit = {}): Request {
	return new Request(`https://relay.test${path}`, { method: "POST", ...init })
}

const bearer = { authorization: `Bearer ${TOKEN}` }
const body = JSON.stringify({ kind: "space", id: SPACE, at: 1 })

test("the admin routes are 404 while ADMIN_TOKEN is unset or empty", async () => {
	for (const env of [envWith({}), envWith({ ADMIN_TOKEN: "" })]) {
		const answer = await adminRoute(request("/admin/restore", { headers: bearer, body }), env)
		expect(answer?.status).toBe(404)
		expect(await answer?.json()).toEqual({ error: "not-found" })
	}
	console.log("admin gate: no ADMIN_TOKEN (unset or empty) answers 404 not-found")
})

test("the test hook is 404 without RELAY_TEST_HOOKS=1, even with the token", async () => {
	const env = envWith({ ADMIN_TOKEN: TOKEN, RELAY_TEST_HOOKS: "0" })
	const answer = await adminRoute(
		request("/admin/test-mark-restored", { headers: bearer, body }),
		env,
	)
	expect(answer?.status).toBe(404)
	console.log("admin gate: the test hook without RELAY_TEST_HOOKS=1 answers 404 not-found")
})

test("a GET on an admin route is 405, and a missing or wrong token is 401, before any object is reached", async () => {
	const env = envWith({ ADMIN_TOKEN: TOKEN, RELAY_TEST_HOOKS: "1" })
	const get = await adminRoute(
		new Request("https://relay.test/admin/restore", { headers: bearer }),
		env,
	)
	expect(get?.status).toBe(405)
	const missing = await adminRoute(request("/admin/restore", { body }), env, subtle)
	expect(missing?.status).toBe(401)
	expect(missing?.headers.get("www-authenticate")).toBe("Bearer")
	const wrong = await adminRoute(
		request("/admin/restore", { headers: { authorization: "Bearer nope" }, body }),
		env,
		subtle,
	)
	expect(await wrong?.json()).toEqual({ error: "unauthorized" })
})

test("a path that is not an admin route is passed on", async () => {
	const env = envWith({ ADMIN_TOKEN: TOKEN })
	expect(await adminRoute(request("/v1/me"), env)).toBeUndefined()
})

test("at must be a whole number of ms in the last 30 days, up to now", () => {
	const now = Date.UTC(2026, 11, 8)
	const at = (value: unknown) => atOf({ at: value }, now)
	expect(at(now - RECOVERY_WINDOW_MS - 1)).toBeUndefined()
	expect(at(now - RECOVERY_WINDOW_MS)).toBe(now - RECOVERY_WINDOW_MS)
	expect(at(now + 1)).toBeUndefined()
	expect(at(now)).toBe(now)
	expect(at(now - 1.5)).toBeUndefined()
	expect(at("1765000000000")).toBeUndefined()
	expect(at(undefined)).toBeUndefined()
	console.log(
		"admin at window: too old, future, non-integer and missing are refused; the last 30 days pass",
	)
})

test("an admin body over 4 KiB is 413 too-large before it is parsed", async () => {
	const env = envWith({ ADMIN_TOKEN: TOKEN })
	const answer = await adminRoute(
		request("/admin/restore", { headers: bearer, body: "x".repeat(4097) }),
		env,
		subtle,
	)
	expect(answer?.status).toBe(413)
	expect(await answer?.json()).toEqual({ error: "too-large" })
	console.log("admin body cap: a 4097-byte body answers 413 too-large")
})
