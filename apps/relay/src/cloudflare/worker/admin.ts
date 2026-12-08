import { responseOf } from "../../web/http"
import { bearerOf, type TokenSubtle, tokenMatches } from "../admin-token"
import { accountStub, type Env, spaceStub } from "./env"

const RESTORE = "/admin/restore"
const TEST_MARK = "/admin/test-mark-restored"

type Target = { readonly kind: "space" | "account"; readonly id: string }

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
	const body: unknown = await request.json().catch(() => undefined)
	const target = targetOf(body)
	if (target === undefined) return responseOf({ status: 400, body: { error: "bad-request" } })
	if (path === TEST_MARK) {
		const marked = await stubOf(env, target).testMarkRestored()
		return responseOf({ status: 202, body: { marked: true, epoch: marked.epoch } })
	}
	const at = atOf(body)
	if (at === undefined) return responseOf({ status: 400, body: { error: "bad-request" } })
	const answer = await stubOf(env, target).beginRestore(at)
	if ("unsupported" in answer) {
		return responseOf({ status: 501, body: { error: "restore-unsupported" } })
	}
	return responseOf({ status: 202, body: { restoring: true, epoch: answer.epoch } })
}

/** The object a restore is for: a space by its 32-hex id, or an account by its id. */
function stubOf(env: Env, target: Target) {
	return target.kind === "space" ? spaceStub(env, target.id) : accountStub(env, target.id)
}

function targetOf(body: unknown): Target | undefined {
	if (typeof body !== "object" || body === null) return undefined
	const { kind, id } = body as Record<string, unknown>
	if (typeof id !== "string" || id.length === 0 || id.length > 256) return undefined
	if (kind === "space" && /^[0-9a-f]{32}$/.test(id)) return { kind, id }
	if (kind === "account") return { kind, id }
	return undefined
}

/** The point in time to restore to, in milliseconds since the epoch: a whole, non-negative number. */
function atOf(body: unknown): number | undefined {
	const at = (body as Record<string, unknown>)["at"]
	return typeof at === "number" && Number.isSafeInteger(at) && at >= 0 ? at : undefined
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
