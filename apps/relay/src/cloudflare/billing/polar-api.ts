import type { PolarProduct, Subscription } from "./rules"

/**
 * Polar's side of billing: the subscription shape the webhook and the listing share, and the checkout call. The
 * paged listing is in `polar-list.ts`; the decisions are in `rules.ts` and `reconcile.ts`.
 */

export type PolarSubscription = {
	readonly id: string
	readonly status: string
	readonly productId: string
	readonly periodEnd: number | null
	readonly modifiedAt: number
	readonly holder: string | null
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null

/** A field of a parsed JSON value, or `undefined` when the value is not an object. */
export function fieldOf(value: unknown, key: string): unknown {
	return isRecord(value) ? value[key] : undefined
}

function timeOf(value: unknown): number | undefined {
	if (typeof value !== "string") return undefined
	const ms = Date.parse(value)
	return Number.isFinite(ms) ? ms : undefined
}

/** A Polar subscription, or `undefined` when the object is not one. `modified_at` may be null: then `created_at` stands. */
export function parsePolarSubscription(value: unknown): PolarSubscription | undefined {
	if (!isRecord(value)) return undefined
	const { id, status, product_id: productId, customer } = value
	if (typeof id !== "string" || typeof status !== "string" || typeof productId !== "string") {
		return undefined
	}
	const modifiedAt = timeOf(fieldOf(value, "modified_at")) ?? timeOf(fieldOf(value, "created_at"))
	if (modifiedAt === undefined) return undefined
	const external = fieldOf(customer, "external_id")
	return {
		id,
		status,
		productId,
		periodEnd: timeOf(fieldOf(value, "current_period_end")) ?? null,
		modifiedAt,
		holder: typeof external === "string" ? external : null,
	}
}

/** The stored row for a Polar subscription, or `undefined` when its product is not configured or it has no customer id. */
export function subscriptionFor(
	polar: PolarSubscription,
	products: readonly PolarProduct[],
): Subscription | undefined {
	const product = products.find((entry) => entry.productId === polar.productId)
	if (product === undefined || polar.holder === null) return undefined
	return {
		id: polar.id,
		holder: polar.holder,
		plan: product.plan,
		status: polar.status,
		periodEnd: polar.periodEnd,
		modifiedAt: polar.modifiedAt,
	}
}

/** Polar's hosted checkout for one product, or `undefined` when Polar does not answer with a URL. */
export async function createCheckout(input: {
	readonly api: string
	readonly token: string
	readonly productId: string
	readonly customer: string
	readonly ip: string | undefined
	readonly successUrl: string | undefined
}): Promise<string | undefined> {
	const body = {
		products: [input.productId],
		external_customer_id: input.customer,
		...(input.ip === undefined ? {} : { customer_ip_address: input.ip }),
		...(input.successUrl === undefined ? {} : { success_url: input.successUrl }),
	}
	try {
		const response = await fetch(`${input.api}/v1/checkouts/`, {
			method: "POST",
			headers: { authorization: `Bearer ${input.token}`, "content-type": "application/json" },
			body: JSON.stringify(body),
		})
		if (!response.ok) return undefined
		const answer: unknown = await response.json()
		const url = fieldOf(answer, "url")
		return typeof url === "string" ? url : undefined
	} catch {
		return undefined
	}
}
