import { describe, expect, test } from "bun:test"
import { SECRET, SPACE } from "../scripts/vectors/invite-fixtures"
import { cardWith } from "../scripts/vectors/invite-values"
import { accountOf, publicKeysOf } from "../scripts/vectors/log-people"
import {
	checkJoinRequest,
	fromHex,
	makeInviteSecret,
	makeJoinRequest,
	SyncError,
	toBase64url,
} from "./index"

const secret = fromHex(SECRET)
const invitee = accountOf("bo")
const keys = publicKeysOf("bo")
const random = (length: number): Uint8Array => new Uint8Array(length).fill(9)

function requestFor(name: string) {
	return makeJoinRequest({
		secret,
		spaceId: SPACE,
		accountId: invitee,
		publicKeys: keys,
		name,
		random,
	})
}

describe("join requests against their invite (ADR 0010, decision 3)", () => {
	test("a request made from the invite checks, and its card names the invitee", () => {
		const check = checkJoinRequest({ secret, spaceId: SPACE, request: requestFor("Bo") })
		expect(check.ok).toBe(true)
		if (check.ok) expect([check.accountId, check.name]).toEqual([invitee, "Bo"])
	})

	test("a MAC that does not match the invite is refused", () => {
		const request = { ...requestFor("Bo"), mac: toBase64url(new Uint8Array(32)) }
		expect(checkJoinRequest({ secret, spaceId: SPACE, request })).toEqual({
			ok: false,
			problem: "bad-mac",
		})
	})

	test("a card whose plaintext is not JSON is refused", () => {
		const check = checkJoinRequest({ secret, spaceId: SPACE, request: cardWith("not json") })
		expect(check).toEqual({ ok: false, problem: "bad-card" })
	})

	test("a space id that is not 32 lowercase hex characters cannot make a request", () => {
		const make = () =>
			makeJoinRequest({
				secret,
				spaceId: SPACE.toUpperCase(),
				accountId: invitee,
				publicKeys: keys,
				name: "Bo",
				random,
			})
		expect(make).toThrow(SyncError)
	})
})

describe("invite secrets (ADR 0010, decision 1)", () => {
	test("a secret is 32 bytes drawn from the caller's randomness", () => {
		let asked = 0
		const drawn = makeInviteSecret((length) => {
			asked = length
			return new Uint8Array(length).fill(5)
		})
		expect(asked).toBe(32)
		expect(drawn).toEqual(new Uint8Array(32).fill(5))
	})
})

describe("the caller's own inputs (review of #1526)", () => {
	test("a request is never made for an empty account id", () => {
		expect(() =>
			makeJoinRequest({
				secret,
				spaceId: SPACE,
				accountId: "",
				publicKeys: keys,
				name: "Bo",
				random,
			}),
		).toThrow(SyncError)
	})

	test("a bad space id or secret is a problem, not a throw", () => {
		const request = requestFor("Bo")
		expect(checkJoinRequest({ secret, spaceId: "zz", request })).toEqual({
			ok: false,
			problem: "bad-shape",
		})
		expect(checkJoinRequest({ secret: secret.subarray(1), spaceId: SPACE, request })).toEqual({
			ok: false,
			problem: "bad-shape",
		})
	})
})
