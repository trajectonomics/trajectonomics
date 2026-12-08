import { type Env, textOf } from "../../bun/config-env"
import { isHttps } from "../config"
import { type Interval, PLAN_NAMES, type PlanName, type PolarProduct } from "./rules"

/** The billing settings, read from the Worker's variables. `paidFrom` unset means billing is off. */
export type BillingSettings = {
	readonly paidFrom: number | undefined
	readonly polarApi: string
	readonly products: readonly PolarProduct[]
	readonly checkoutSuccessUrl: string | undefined
}

export type BillingResult =
	| { readonly ok: true; readonly settings: BillingSettings }
	| { readonly ok: false; readonly errors: readonly string[] }

const DEFAULT_POLAR_API = "https://api.polar.sh"
const PRODUCT = /^([a-z]+)-(month|year):(\S+)$/

/** Reads and checks the billing settings, and returns every problem it finds. */
export function billingFrom(env: Env): BillingResult {
	const errors: string[] = []
	const paidFrom = paidFromOf(textOf(env, "RELAY_PAID_FROM"), errors)
	const polarApi = textOf(env, "RELAY_POLAR_API") ?? DEFAULT_POLAR_API
	const successUrl = textOf(env, "RELAY_CHECKOUT_SUCCESS_URL")
	if (!isHttps(polarApi)) errors.push(`RELAY_POLAR_API must be an https URL, got "${polarApi}"`)
	if (successUrl !== undefined && !isHttps(successUrl)) {
		errors.push(`RELAY_CHECKOUT_SUCCESS_URL must be an https URL, got "${successUrl}"`)
	}
	const products = productsOf(textOf(env, "RELAY_POLAR_PRODUCTS"), errors)
	if (errors.length > 0) return { ok: false, errors }
	return {
		ok: true,
		settings: { paidFrom, polarApi, products, checkoutSuccessUrl: successUrl },
	}
}

/** An ISO date or epoch milliseconds. */
function paidFromOf(text: string | undefined, errors: string[]): number | undefined {
	if (text === undefined) return undefined
	const ms = /^\d+$/.test(text) ? Number(text) : Date.parse(text)
	if (Number.isFinite(ms)) return ms
	errors.push(`RELAY_PAID_FROM must be an ISO date or milliseconds, got "${text}"`)
	return undefined
}

/** `<plan>-<month|year>:<product id>`, comma-separated. A bad entry is reported and skipped. */
export function productsOf(text: string | undefined, errors: string[]): PolarProduct[] {
	if (text === undefined) return []
	const products: PolarProduct[] = []
	for (const entry of text.split(",").map((part) => part.trim())) {
		if (entry === "") continue
		const [, plan = "", interval = "", productId = ""] = PRODUCT.exec(entry) ?? []
		if (!isPlan(plan) || !isInterval(interval)) {
			errors.push(`RELAY_POLAR_PRODUCTS entry "${entry}" must be <plan>-<month|year>:<product id>`)
			continue
		}
		products.push({ plan, interval, productId })
	}
	return products
}

function isPlan(value: string): value is PlanName {
	return PLAN_NAMES.some((name) => name === value)
}

function isInterval(value: string): value is Interval {
	return value === "month" || value === "year"
}

/** The configured product for a plan and interval, if there is one. */
export function productFor(
	products: readonly PolarProduct[],
	plan: string,
	interval: string,
): PolarProduct | undefined {
	return products.find((product) => product.plan === plan && product.interval === interval)
}
