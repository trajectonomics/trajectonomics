import type { Language } from "../language/language"

/**
 * The Polar checkout link the Sync page's one button opens: the free "Trajectonomics Sync waitlist"
 * product in the live organization, with the Founding Member checkbox (#971).
 */
export const SYNC_WAITLIST_URL =
	"https://buy.polar.sh/polar_cl_7vYJVelUdElufA72bzoXO9hoxVe8sx1827Fhc3klSgb"

/** The query parameter that selects the Thai price variant. */
export const PRICE_PARAM = "price"

/** The value of `?price=` that selects the ฿149 variant; a missing or other value selects ฿99. */
export const PRICE_VARIANT_149 = "149"

/** The two price variants the Thai page can show, each named after the reference id it sends. */
export type ThaiPriceVariant = "thb99" | "thb149"

/** The two amounts one price variant shows, exactly as the page writes them. */
export interface SyncPrices {
	readonly monthly: string
	readonly yearly: string
}

/** The prices every variant shows: the page renders the first, and a script swaps in the second. */
const THAI_PRICES: Readonly<Record<ThaiPriceVariant, SyncPrices>> = Object.freeze({
	thb99: Object.freeze({ monthly: "฿99", yearly: "฿990" }),
	thb149: Object.freeze({ monthly: "฿149", yearly: "฿1,490" }),
})

/** The English page's one price, whatever its address says. */
const ENGLISH_PRICES: SyncPrices = Object.freeze({ monthly: "$6", yearly: "$60" })

/** The reference id a Thai order carries for each variant. */
const THAI_REFERENCE_IDS: Readonly<Record<ThaiPriceVariant, string>> = Object.freeze({
	thb99: "price-thb99",
	thb149: "price-thb149",
})

/** The reference id the English page always sends. */
export const ENGLISH_REFERENCE_ID = "price-usd6"

/** The number of Founding Member seats, shown next to the plan's name in both Languages. */
export const FOUNDING_MEMBER_SEATS = 20

/** The Founding Member's monthly price, in the Language's own currency. */
export function foundingMemberPrice(language: Language): string {
	return language === "th" ? "฿1,690" : "$55"
}

/** The reference id a Founding Member sign-up carries, so it stays distinct from a Sync one. */
export function founderReferenceId(referenceId: string): string {
	return `founder-${referenceId}`
}

/** The number of accounts the Sync plan covers: you and a partner. */
export const SYNC_ACCOUNTS = 2

/** The number of accounts the Family plan covers, each person with a private ledger. */
export const FAMILY_ACCOUNTS = 5

/** The Family plan's monthly price, in the Language's own currency. */
export function familyPrice(language: Language): string {
	return language === "th" ? "฿169" : "$10"
}

/** The reference id a Family sign-up carries, so it names the Sync variant the visitor saw. */
export function familyReferenceId(referenceId: string): string {
	return `family-${referenceId}`
}

/** The query parameters copied from the page's address onto the waitlist link. */
export const WAITLIST_UTM_PARAMS: readonly string[] = Object.freeze([
	"utm_source",
	"utm_medium",
	"utm_campaign",
	"utm_content",
	"utm_term",
])

/**
 * The Thai price variant the page's address selects: `?price=149` is the ฿149 variant, and a missing
 * or any other value is ฿99. The Site stores nothing, so the address is the whole test.
 */
export function thaiPriceVariant(search: string): ThaiPriceVariant {
	const price = new URLSearchParams(search).get(PRICE_PARAM)
	return price === PRICE_VARIANT_149 ? "thb149" : "thb99"
}

/** The two amounts one Thai variant shows. */
export function thaiPrices(variant: ThaiPriceVariant): SyncPrices {
	return THAI_PRICES[variant]
}

/** The prices one Language's page shows, for the variant its address selected. */
export function syncPrices(language: Language, variant: ThaiPriceVariant): SyncPrices {
	return language === "th" ? thaiPrices(variant) : ENGLISH_PRICES
}

/** The reference id a waitlist sign-up carries, so an order names the variant the visitor saw. */
export function waitlistReferenceId(language: Language, variant: ThaiPriceVariant): string {
	return language === "th" ? THAI_REFERENCE_IDS[variant] : ENGLISH_REFERENCE_ID
}

/**
 * The waitlist link for one page: the checkout link with `reference_id` set, and every `utm_*`
 * parameter the page's own address carried copied across, so a post keeps its attribution.
 */
export function waitlistHref(base: string, referenceId: string, search: string): string {
	const url = new URL(base)
	const page = new URLSearchParams(search)
	url.searchParams.set("reference_id", referenceId)
	for (const name of WAITLIST_UTM_PARAMS) {
		const value = page.get(name)
		if (value !== null) url.searchParams.set(name, value)
	}
	return url.toString()
}

/** What a page script writes into the page for one address and Language. */
export interface SyncPageUpdate {
	/** The amounts to show, or `null` when the page's one Language keeps its static price. */
	readonly prices: SyncPrices | null
	readonly href: string
	/** The Founding Member link, with the same attribution as the Sync one. */
	readonly founderHref: string
	/** The Family link, with the same attribution as the Sync one. */
	readonly familyHref: string
}

/**
 * What the Sync page must show for one Language and one page address: the Thai amounts when the
 * address selects another variant, and the waitlist link with its reference id and attribution.
 */
export function syncPageUpdate(language: Language, search: string): SyncPageUpdate {
	const variant = thaiPriceVariant(search)
	const referenceId = waitlistReferenceId(language, variant)
	return Object.freeze({
		prices: language === "th" ? thaiPrices(variant) : null,
		href: waitlistHref(SYNC_WAITLIST_URL, referenceId, search),
		founderHref: waitlistHref(SYNC_WAITLIST_URL, founderReferenceId(referenceId), search),
		familyHref: waitlistHref(SYNC_WAITLIST_URL, familyReferenceId(referenceId), search),
	})
}
