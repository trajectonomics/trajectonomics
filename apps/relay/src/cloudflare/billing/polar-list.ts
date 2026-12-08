import { fieldOf, type PolarSubscription, parsePolarSubscription } from "./polar-api"

/** The statuses the listing asks for: everything that can still entitle. */
const LISTED_STATUSES = ["active", "trialing", "past_due"]

/**
 * Every page of the listing, or `undefined` when any page fails, is not JSON, has a malformed item, or the items
 * collected differ from the listing's `total_count` (a subscription that moved while paging shifts an offset page).
 * A partial listing must never reach the database, so the caller records nothing on `undefined`.
 */
export async function listSubscriptions(
	api: string,
	token: string,
): Promise<PolarSubscription[] | undefined> {
	const items: PolarSubscription[] = []
	for (let page = 1; ; page++) {
		const found = await listPage(api, token, page)
		if (found === undefined) return undefined
		items.push(...found.items)
		if (page >= Math.max(1, found.maxPage)) return items.length === found.total ? items : undefined
	}
}

async function listPage(
	api: string,
	token: string,
	page: number,
): Promise<{ items: PolarSubscription[]; maxPage: number; total: number } | undefined> {
	const statuses = LISTED_STATUSES.map((status) => `status=${status}`).join("&")
	const url = `${api}/v1/subscriptions/?${statuses}&page=${page}&limit=100`
	try {
		const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } })
		if (!response.ok) return undefined
		const body: unknown = await response.json()
		const items = fieldOf(body, "items")
		const pagination = fieldOf(body, "pagination")
		const maxPage = fieldOf(pagination, "max_page")
		const total = fieldOf(pagination, "total_count")
		if (!Array.isArray(items) || typeof maxPage !== "number" || typeof total !== "number") {
			return undefined
		}
		const parsed = items.map(parsePolarSubscription)
		const kept = parsed.filter((item): item is PolarSubscription => item !== undefined)
		return kept.length === parsed.length ? { items: kept, maxPage, total } : undefined
	} catch {
		return undefined
	}
}
