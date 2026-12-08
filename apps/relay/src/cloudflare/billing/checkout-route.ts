import type { CoreResponse } from "../../core/index"
import { createCheckout, fieldOf } from "./polar-api"
import type { PlanRouteInput } from "./routes"
import { productFor } from "./settings"

/**
 * `POST /v1/plan/checkout {plan, interval}`: Polar's hosted checkout for the caller. An unknown product is `404`; with
 * no Polar token, or when Polar does not answer, the call is `503` and nothing is charged.
 */
export async function checkoutRoute(input: PlanRouteInput): Promise<CoreResponse> {
	const { plan, interval } = textFields(input.core.body)
	const product = productFor(input.settings.products, plan, interval)
	if (product === undefined) return { status: 404, body: { error: "no-such-plan" } }
	if (input.token === undefined) return unavailable()
	const url = await createCheckout({
		api: input.settings.polarApi,
		token: input.token,
		productId: product.productId,
		customer: input.caller,
		ip: input.ip,
		successUrl: input.settings.checkoutSuccessUrl,
	})
	return url === undefined ? unavailable() : { status: 200, body: { url } }
}

/** The `plan` and `interval` strings from the body; anything else reads as empty, which no product matches. */
function textFields(body: unknown): { plan: string; interval: string } {
	const plan = fieldOf(body, "plan")
	const interval = fieldOf(body, "interval")
	return {
		plan: typeof plan === "string" ? plan : "",
		interval: typeof interval === "string" ? interval : "",
	}
}

function unavailable(): CoreResponse {
	return { status: 503, body: { error: "billing-unavailable" } }
}
