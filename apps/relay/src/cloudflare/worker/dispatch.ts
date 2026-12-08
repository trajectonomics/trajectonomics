import { type CoreRequest, type CoreResponse, handle, type Target } from "../../core/index"
import { createMemoryStorage } from "../../memory/index"
import { responseOf } from "../../web/http"
import { relayConfigOf, type WorkerConfig } from "../config"
import { resolvedPlan } from "../plan"
import { createSpaceIdOf } from "../worker-route"
import { accountStub, type Env, spaceStub, workerRandom } from "./env"

/**
 * Sends a routed call to the object that holds it. An object that throws answers `503` and the error is logged,
 * so a client never sees an internal failure (relay ADR 0002, decision 3).
 */
export async function dispatch(
	request: Request,
	env: Env,
	config: WorkerConfig,
	caller: string,
	core: CoreRequest,
	target: Target,
): Promise<Response> {
	try {
		return await answer(request, env, config, caller, core, target)
	} catch (error) {
		console.error("relay: an object call failed", error)
		return responseOf({ status: 503, body: { error: "unavailable" } })
	}
}

async function answer(
	request: Request,
	env: Env,
	config: WorkerConfig,
	caller: string,
	core: CoreRequest,
	target: Target,
): Promise<Response> {
	switch (target.kind) {
		case "me":
		case "keys":
			return responseOf(await accountStub(env, caller).call(caller, core))
		case "create":
			return create(env, config, caller, core)
		case "space":
			if (target.op === "live") return live(request, env, caller, target.spaceId)
			return responseOf(await spaceStub(env, target.spaceId).call(caller, target.spaceId, core))
	}
}

/** A create past the owned-space cap is refused; a body with no space id is answered by the core over an empty store. */
async function create(
	env: Env,
	config: WorkerConfig,
	caller: string,
	core: CoreRequest,
): Promise<Response> {
	if ((await accountStub(env, caller).ownedCount()) >= config.maxSpaces) {
		return responseOf({ status: 403, body: { error: "too-many-spaces" } })
	}
	const spaceId = createSpaceIdOf(core.body)
	if (spaceId === undefined) return responseOf(refusedWithoutSpace(caller, config, core))
	return responseOf(await spaceStub(env, spaceId).call(caller, spaceId, core))
}

function refusedWithoutSpace(
	caller: string,
	config: WorkerConfig,
	core: CoreRequest,
): CoreResponse {
	return handle(core, {
		caller,
		now: Date.now(),
		random: workerRandom,
		plan: resolvedPlan(new Map()),
		config: relayConfigOf(config),
		storage: createMemoryStorage(),
	}).response
}

/**
 * The live socket goes to the space's object with the caller the Worker verified, replacing any the client sent.
 * A request that isn't a WebSocket upgrade is answered `426` before it reaches the object.
 */
async function live(
	request: Request,
	env: Env,
	caller: string,
	spaceId: string,
): Promise<Response> {
	if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
		return responseOf({ status: 426, body: { error: "upgrade-required" } })
	}
	const headers = new Headers(request.headers)
	headers.delete("x-relay-caller")
	headers.set("x-relay-caller", caller)
	return spaceStub(env, spaceId).fetch(
		new Request(request.url, { method: request.method, headers }),
	)
}
