import type { Effect, Outcome } from "../../core/index"
import { responseOf } from "../../web/http"

/** The WebSocket close code for a space that is gone, or a member taken off it (relay ADR 0002, decision 7). */
export const CLOSED = 4410

/**
 * Sends each `moved` and `log` to every live socket, then closes the sockets a closed space or a removed member
 * leaves. The messages go first, because a close can come before a message in the same call's effects and a
 * closing socket can't be sent to.
 */
export function announce(ctx: DurableObjectState, outcome: Outcome): void {
	for (const effect of outcome.effects) sendFor(ctx, effect)
	for (const effect of outcome.effects) closeFor(ctx, effect)
}

function sendFor(ctx: DurableObjectState, effect: Effect): void {
	if (effect.kind === "moved") broadcast(ctx, { seq: effect.seq })
	else if (effect.kind === "log") broadcast(ctx, { n: effect.n })
}

function closeFor(ctx: DurableObjectState, effect: Effect): void {
	if (effect.kind === "closed") closeAll(ctx.getWebSockets())
	else if (effect.kind === "membership" && effect.role === null) {
		closeAll(ctx.getWebSockets(effect.account_id))
	}
}

/** A socket that is already closing can't take a message; it is leaving, so the rest still get theirs. */
function broadcast(ctx: DurableObjectState, message: unknown): void {
	const text = JSON.stringify(message)
	for (const socket of ctx.getWebSockets()) {
		try {
			socket.send(text)
		} catch {
			// The socket is closing.
		}
	}
}

/** A lapsed space's deletion closes every live socket of it (relay ADR 0002, decision 8). */
export function closeEverySocket(ctx: DurableObjectState): void {
	closeAll(ctx.getWebSockets())
}

/**
 * Answers a live request: a plain answer when the call does not subscribe; otherwise the socket is accepted under the
 * caller's tag, so `announce` and the close paths reach it (relay ADR 0002, decision 7).
 */
export function acceptLive(ctx: DurableObjectState, caller: string, outcome: Outcome): Response {
	if (!outcome.effects.some((effect) => effect.kind === "subscribe")) {
		return responseOf(outcome.response)
	}
	const pair = new WebSocketPair()
	ctx.acceptWebSocket(pair[1], [caller])
	return new Response(null, {
		status: 101,
		webSocket: pair[0],
		headers: { ...outcome.response.headers },
	})
}

function closeAll(sockets: WebSocket[]): void {
	for (const socket of sockets) socket.close(CLOSED, "membership changed")
}
