import { describe, expect, it } from "bun:test"
import { syncDictionaryFor } from "../language/sync-dictionary"
import {
	ENGLISH_REFERENCE_ID,
	FAMILY_ACCOUNTS,
	FOUNDING_MEMBER_SEATS,
	familyPrice,
	familyReferenceId,
	founderReferenceId,
	foundingMemberPrice,
	PRICE_PARAM,
	SYNC_ACCOUNTS,
	SYNC_WAITLIST_URL,
	syncPageUpdate,
	syncPrices,
	thaiPrices,
	thaiPriceVariant,
	WAITLIST_UTM_PARAMS,
	waitlistHref,
	waitlistReferenceId,
} from "./waitlist"

/** The checkout link's own URL, so a test reads the link a page writes under it. */
function hrefFor(referenceId: string, search = ""): string {
	return waitlistHref(SYNC_WAITLIST_URL, referenceId, search)
}

describe("the Thai price test's variant", () => {
	it("selects the ฿149 variant only when the address says price=149", () => {
		expect(thaiPriceVariant("?price=149")).toBe("thb149")
		expect(thaiPriceVariant("price=149")).toBe("thb149")
		expect(thaiPriceVariant("")).toBe("thb99")
		expect(thaiPriceVariant("?price=99")).toBe("thb99")
		expect(thaiPriceVariant("?price=150")).toBe("thb99")
		expect(thaiPriceVariant("?price=")).toBe("thb99")
		expect(thaiPriceVariant("?other=149")).toBe("thb99")
	})

	it("shows the amounts the approved page states, in both variants", () => {
		expect(thaiPrices("thb99")).toEqual({ monthly: "฿99", yearly: "฿990" })
		expect(thaiPrices("thb149")).toEqual({ monthly: "฿149", yearly: "฿1,490" })
	})

	it("keeps the English page at its dollar price in every variant", () => {
		expect(syncPrices("en", "thb99")).toEqual({ monthly: "$6", yearly: "$60" })
		expect(syncPrices("en", "thb149")).toEqual({ monthly: "$6", yearly: "$60" })
		expect(syncPrices("th", "thb149")).toEqual(thaiPrices("thb149"))
	})

	it("names the variant by the reference id the order carries", () => {
		expect(waitlistReferenceId("th", "thb99")).toBe("price-thb99")
		expect(waitlistReferenceId("th", "thb149")).toBe("price-thb149")
		expect(waitlistReferenceId("en", "thb99")).toBe(ENGLISH_REFERENCE_ID)
		expect(waitlistReferenceId("en", "thb149")).toBe(ENGLISH_REFERENCE_ID)
	})
})

describe("the waitlist link the button opens", () => {
	it("adds the reference id to the checkout link", () => {
		expect(hrefFor("price-thb99")).toBe(`${SYNC_WAITLIST_URL}?reference_id=price-thb99`)
	})

	it("copies every utm parameter from the page's address, and nothing else", () => {
		const utm = {
			utm_source: "line",
			utm_medium: "post",
			utm_campaign: "sync-launch",
			utm_content: "thai",
			utm_term: "waitlist",
		}
		const search = new URLSearchParams({
			...utm,
			price: "149",
			reference_id: "someone-elses",
		}).toString()
		const url = new URL(hrefFor("price-thb149", search))
		expect(url.searchParams.get("reference_id")).toBe("price-thb149")
		expect(url.searchParams.get(PRICE_PARAM)).toBeNull()
		for (const name of WAITLIST_UTM_PARAMS) {
			expect({ name, value: url.searchParams.get(name) }).toEqual({
				name,
				value: utm[name as keyof typeof utm],
			})
		}
	})

	it("keeps a utm parameter out when the page's address does not carry it", () => {
		const url = new URL(hrefFor("price-thb99", "?utm_source=line"))
		expect(url.searchParams.get("utm_source")).toBe("line")
		expect(url.searchParams.get("utm_medium")).toBeNull()
	})

	it("gives the page its static price and the reference id its address selected", () => {
		expect(syncPageUpdate("th", "")).toEqual({
			prices: { monthly: "฿99", yearly: "฿990" },
			href: hrefFor("price-thb99"),
			founderHref: hrefFor("founder-price-thb99"),
			familyHref: hrefFor("family-price-thb99"),
		})
		expect(syncPageUpdate("th", "?price=149")).toEqual({
			prices: { monthly: "฿149", yearly: "฿1,490" },
			href: hrefFor("price-thb149", "?price=149"),
			founderHref: hrefFor("founder-price-thb149", "?price=149"),
			familyHref: hrefFor("family-price-thb149", "?price=149"),
		})
		expect(syncPageUpdate("en", "?price=149")).toEqual({
			prices: null,
			href: hrefFor("price-usd6", "?price=149"),
			founderHref: hrefFor("founder-price-usd6", "?price=149"),
			familyHref: hrefFor("family-price-usd6", "?price=149"),
		})
	})
})

describe("the Founding Member seat", () => {
	it("has one monthly price per Language", () => {
		expect(foundingMemberPrice("th")).toBe("฿1,690")
		expect(foundingMemberPrice("en")).toBe("$55")
	})

	it("names a founder's reference id after the price the visitor saw", () => {
		expect(founderReferenceId("price-thb99")).toBe("founder-price-thb99")
		expect(founderReferenceId("price-thb149")).toBe("founder-price-thb149")
		expect(founderReferenceId("price-usd6")).toBe("founder-price-usd6")
	})

	it("keeps the page's attribution on the founder link", () => {
		const url = new URL(syncPageUpdate("th", "?price=149&utm_source=x").founderHref)
		expect(url.searchParams.get("reference_id")).toBe("founder-price-thb149")
		expect(url.searchParams.get("utm_source")).toBe("x")
		expect(new URL(syncPageUpdate("en", "").founderHref).searchParams.get("reference_id")).toBe(
			"founder-price-usd6",
		)
	})

	it("states the same seat count in both Languages", () => {
		for (const language of ["th", "en"] as const) {
			expect(syncDictionaryFor(language).founderSeats).toContain(String(FOUNDING_MEMBER_SEATS))
		}
	})
})

describe("the Family plan", () => {
	it("has one monthly price per Language, the same in both Thai variants", () => {
		expect(familyPrice("th")).toBe("฿169")
		expect(familyPrice("en")).toBe("$10")
	})

	it("names a Family sign-up after the Sync variant the visitor saw", () => {
		expect(familyReferenceId("family-price-thb99")).toBe("family-family-price-thb99")
		expect(familyReferenceId("price-thb99")).toBe("family-price-thb99")
		expect(familyReferenceId("price-thb149")).toBe("family-price-thb149")
		expect(familyReferenceId("price-usd6")).toBe("family-price-usd6")
	})

	it("keeps the page's attribution on the Family link", () => {
		const url = new URL(syncPageUpdate("th", "?price=149&utm_source=x").familyHref)
		expect(url.searchParams.get("reference_id")).toBe("family-price-thb149")
		expect(url.searchParams.get("utm_source")).toBe("x")
	})

	it("states the account counts in both Languages", () => {
		for (const language of ["th", "en"] as const) {
			const dictionary = syncDictionaryFor(language)
			expect(dictionary.syncAccounts).toContain(String(SYNC_ACCOUNTS))
			expect(dictionary.familyAccounts).toContain(String(FAMILY_ACCOUNTS))
		}
	})
})
