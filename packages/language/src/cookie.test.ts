import { describe, expect, it } from "bun:test"
import {
	LANGUAGE_CHOICE_COOKIE,
	LANGUAGE_CHOICE_DOMAIN,
	LANGUAGE_CHOICE_MAX_AGE_SECONDS,
	languageChoiceCookies,
	languageFromCookie,
} from "./cookie"

const HOST_ONLY = `${LANGUAGE_CHOICE_COOKIE}=th; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`
const EXPIRY = `${LANGUAGE_CHOICE_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`
const SHARED = `${LANGUAGE_CHOICE_COOKIE}=th; Domain=${LANGUAGE_CHOICE_DOMAIN}; Path=/; Secure; SameSite=Lax; Max-Age=${LANGUAGE_CHOICE_MAX_AGE_SECONDS}`

describe("the Language the visitor stored", () => {
	it("reads the Language a cookie names", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=th`)).toBe("th")
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=en`)).toBe("en")
	})

	it("reads it among other cookies, whatever their order", () => {
		expect(languageFromCookie(`a=1; ${LANGUAGE_CHOICE_COOKIE}=th; b=2`)).toBe("th")
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=en; a=1`)).toBe("en")
	})

	it("lets the last Language the rule speaks win, so a newer Domain cookie beats the old host-only one", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=th; ${LANGUAGE_CHOICE_COOKIE}=en`)).toBe(
			"en",
		)
		expect(
			languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=en; a=1; ${LANGUAGE_CHOICE_COOKIE}=th`),
		).toBe("th")
	})

	it("skips a later value it does not speak and keeps the last one it does", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=th; ${LANGUAGE_CHOICE_COOKIE}=zz`)).toBe(
			"th",
		)
	})

	it("reads no choice from a missing or empty header", () => {
		expect(languageFromCookie(null)).toBeUndefined()
		expect(languageFromCookie("")).toBeUndefined()
	})

	it("reads no choice from a cookie the request does not carry", () => {
		expect(languageFromCookie("a=1; b=2")).toBeUndefined()
	})

	it("reads no choice from a value the rule does not speak", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=zz`)).toBeUndefined()
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=`)).toBeUndefined()
	})

	it("reads no choice from a hostile value", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=../../etc/passwd`)).toBeUndefined()
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}=th; Path=/`)).toBe("th")
	})

	it("accepts a value in another letter case and with space around it", () => {
		expect(languageFromCookie(`${LANGUAGE_CHOICE_COOKIE}= TH `)).toBe("th")
	})
})

describe("the cookies one Language choice writes", () => {
	it("writes the shared Domain cookie on the apex, after expiring the old host-only one", () => {
		expect(languageChoiceCookies("th", "trajectonomics.com")).toEqual([EXPIRY, SHARED])
	})

	it("writes the same pair on every subdomain, so auth reads and writes the one choice", () => {
		expect(languageChoiceCookies("th", "platform.trajectonomics.com")).toEqual([EXPIRY, SHARED])
		expect(languageChoiceCookies("th", "blog.trajectonomics.com")).toEqual([EXPIRY, SHARED])
	})

	it("writes one host-only cookie on a host that cannot carry the Domain", () => {
		for (const hostname of [
			"localhost",
			"127.0.0.1",
			"eviltrajectonomics.com",
			"notrajectonomics.com",
			"trajectonomics.com.evil.test",
		]) {
			expect(languageChoiceCookies("th", hostname)).toEqual([HOST_ONLY])
		}
	})

	it("names the chosen Language in both the host-only and the shared value", () => {
		expect(languageChoiceCookies("en", "127.0.0.1")[0]).toStartWith(`${LANGUAGE_CHOICE_COOKIE}=en;`)
		expect(languageChoiceCookies("en", "trajectonomics.com")[1]).toContain(
			`${LANGUAGE_CHOICE_COOKIE}=en; Domain=`,
		)
	})
})
