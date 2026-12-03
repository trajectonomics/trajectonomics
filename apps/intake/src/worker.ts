import { utcDate } from "./core/retention"
import { sweep } from "./db/sweep"
import type { Env, RequestContext } from "./env"
import { handleRequest } from "./http/router"
import { randomBytes } from "./store/random"

export default {
	fetch(request: Request, env: Env, execution: ExecutionContext): Promise<Response> {
		const context: RequestContext = {
			nowMs: Date.now(),
			randomBytes,
			waitUntil: (promise) => execution.waitUntil(promise),
		}
		return handleRequest(request, env, context)
	},
	async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
		try {
			await sweep(env.DB, env.IMAGES, utcDate(Date.now()))
		} catch {
			console.warn("intake: sweep failed; expired rows stay for the next tick")
		}
	},
}
