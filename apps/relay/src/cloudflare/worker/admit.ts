import { responseOf } from "../../web/http"
import type { WorkerConfig } from "../config"
import { isCreate } from "../worker-route"
import type { Env } from "./env"

export function bearerOf(request: Request): string | undefined {
	return /^bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]
}

export function refusedAuth(status: 401 | 503): Response {
	if (status === 503) return responseOf({ status: 503, body: { error: "auth-unavailable" } })
	return responseOf({
		status: 401,
		body: { error: "unauthorized" },
		headers: { "www-authenticate": "Bearer" },
	})
}

/** The stage gate, then the request limits: `undefined` when the call may go on (relay ADR 0002, decisions 4 and 5). */
export async function admit(
	request: Request,
	env: Env,
	config: WorkerConfig,
	caller: string,
): Promise<Response | undefined> {
	if (config.stage === "allow-list" && !config.allowedAccounts.has(caller)) {
		return responseOf({ status: 403, body: { error: "closed-beta" } })
	}
	const tooMany = responseOf({ status: 429, body: { error: "rate-limited", retry_after: 60 } })
	if (!(await env.REQUESTS.limit({ key: caller })).success) return tooMany
	const path = new URL(request.url).pathname
	if (
		isCreate({ method: request.method, path }) &&
		!(await env.CREATES.limit({ key: caller })).success
	) {
		return tooMany
	}
	return undefined
}
