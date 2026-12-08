import { expect, test } from "bun:test"
import { timingSafeEqual } from "node:crypto"
import { bearerOf, type TokenSubtle, tokenMatches } from "./admin-token"

/** WebCrypto's digest, and Node's constant-time comparison standing in for the Workers' `timingSafeEqual`. */
const subtle: TokenSubtle = {
	digest: crypto.subtle.digest.bind(crypto.subtle),
	timingSafeEqual: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)),
}

const TOKEN = "0123456789abcdef0123456789abcdef"

test("the presented token matches the expected one", async () => {
	expect(await tokenMatches(TOKEN, TOKEN, subtle)).toBe(true)
})

test("another token, a prefix of it, or a longer one does not match", async () => {
	expect(await tokenMatches("0123456789abcdef0123456789abcdeX", TOKEN, subtle)).toBe(false)
	expect(await tokenMatches(TOKEN.slice(0, 16), TOKEN, subtle)).toBe(false)
	expect(await tokenMatches(`${TOKEN}extra`, TOKEN, subtle)).toBe(false)
})

test("no presented token never matches", async () => {
	expect(await tokenMatches(undefined, TOKEN, subtle)).toBe(false)
})

test("the bearer token is read from the Authorization header", () => {
	const bearer = (value: string | null) =>
		bearerOf(
			new Request("https://relay.test/admin/restore", {
				method: "POST",
				headers: value === null ? {} : { authorization: value },
			}),
		)
	expect(bearer(`Bearer ${TOKEN}`)).toBe(TOKEN)
	expect(bearer(`bearer ${TOKEN}`)).toBe(TOKEN)
	expect(bearer("Basic abc")).toBeUndefined()
	expect(bearer(null)).toBeUndefined()
})
