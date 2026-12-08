import { responseOf } from "../../web/http"
import { bearerOf, type TokenSubtle, tokenMatches } from "../admin-token"
import { atOf, holdOf, jsonBodyOf, type Target, TOO_LARGE, targetOf } from "./admin-input"
import { accountStub, type Env, spaceStub } from "./env"
import type { RestoreAnswer } from "./restore-gate"

const RESTORE = "/admin/restore"
const TEST_MARK = "/admin/test-mark-restored"

/**
 * The admin routes, answered before the platform check (relay ADR 0002, decision 10). They are `404` while the
 * secret `ADMIN_TOKEN` is unset, and the test hook is `404` without `RELAY_TEST_HOOKS=1`. `undefined` for any other path.
 */
export async function adminRoute(
	request: Request,
	env: Env,
	subtle?: TokenSubtle,
): Promise<Response | undefined> {
	const path = new URL(request.url).pathname
	if (path !== RESTORE && path !== TEST_MARK) return undefined
	return (await refusalOf(request, env, path, subtle)) ?? (await answerOf(request, env, path))
}

/** The checks before any work: the route is open, the method is POST, and the token is the secret. */
async function refusalOf(
	request: Request,
	env: Env,
	path: string,
	subtle?: TokenSubtle,
): Promise<Response | undefined> {
	const token = env.ADMIN_TOKEN
	if (typeof token !== "string" || token === "") return notFound()
	if (path === TEST_MARK && env["RELAY_TEST_HOOKS"] !== "1") return notFound()
	if (request.method !== "POST") {
		return responseOf({ status: 405, body: { error: "method-not-allowed" } })
	}
	if (!(await tokenMatches(bearerOf(request), token, subtle))) return unauthorized()
	return undefined
}

/** The restore or the test hook itself, for a request that passed the checks. */
async function answerOf(request: Request, env: Env, path: string): Promise<Response> {
	const body = await jsonBodyOf(request)
	if (body === TOO_LARGE) return responseOf({ status: 413, body: { error: "too-large" } })
	const target = targetOf(body)
	if (target === undefined) return responseOf({ status: 400, body: { error: "bad-request" } })
	if (path === TEST_MARK) return testMarkOf(env, target, body)
	const at = atOf(body, Date.now())
	if (at === undefined) {
		return responseOf({ status: 400, body: { error: "bad-request", field: "at" } })
	}
	return answerResponse(await stubOf(env, target).beginRestore(at))
}

async function testMarkOf(env: Env, target: Target, body: unknown): Promise<Response> {
	const hold = holdOf(body)
	if (hold === undefined) {
		return responseOf({ status: 400, body: { error: "bad-request", field: "hold_ms" } })
	}
	return answerResponse(await stubOf(env, target).testMarkRestored(hold))
}

/** The answer for an object's restore: `202` with the new restore count, `501` with Cloudflare's reason, or `503` when one is under way. */
function answerResponse(answer: RestoreAnswer): Response {
	if ("busy" in answer) return responseOf({ status: 503, body: { error: "restoring" } })
	if ("unsupported" in answer) {
		return responseOf({
			status: 501,
			body: { error: "restore-unsupported", detail: answer.detail },
		})
	}
	return responseOf({ status: 202, body: { restoring: true, epoch: answer.epoch } })
}

/** The object a restore is for: a space by its 32-hex id, or an account by its id. */
function stubOf(env: Env, target: Target) {
	return target.kind === "space" ? spaceStub(env, target.id) : accountStub(env, target.id)
}

function notFound(): Response {
	return responseOf({ status: 404, body: { error: "not-found" } })
}

function unauthorized(): Response {
	return responseOf({
		status: 401,
		body: { error: "unauthorized" },
		headers: { "www-authenticate": "Bearer" },
	})
}
