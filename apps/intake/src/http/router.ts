import { routeRequest } from "../core/route"
import type { Env, RequestContext } from "../env"
import { handleDonation } from "./donation"
import { handleFeedback } from "./feedback"
import { handleHealth } from "./health"
import { handleAttach } from "./internal-attach"
import { handleInternalDelete } from "./internal-delete"
import { handleForget } from "./internal-forget"
import { handleInternalList } from "./internal-list"
import { handleReceiptDelete } from "./receipt-delete"
import { methodNotAllowed, notFound } from "./responses"
import { handleReceiptStatus } from "./status"

/** Routes one request to its handler. */
export function handleRequest(
	request: Request,
	env: Env,
	context: RequestContext,
): Promise<Response> {
	const url = new URL(request.url)
	const route = routeRequest({
		hostname: url.hostname,
		pathname: url.pathname,
		method: request.method,
	})
	switch (route.kind) {
		case "health":
			return Promise.resolve(handleHealth())
		case "feedback":
			return handleFeedback(request, env, context)
		case "donation":
			return handleDonation(request, env, context)
		case "receipt_status":
			return handleReceiptStatus(request, env, context)
		case "receipt_delete":
			return handleReceiptDelete(request, env, context)
		case "attach":
			return handleAttach(request, env, context)
		case "internal_list":
			return handleInternalList(request, env, context)
		case "internal_delete":
			return handleInternalDelete(request, env, context)
		case "forget":
			return handleForget(request, env)
		case "method_not_allowed":
			return Promise.resolve(methodNotAllowed(route.allow))
		case "not_found":
			return Promise.resolve(notFound())
	}
}
