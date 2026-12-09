import { type Fault, type FaultMode, takeFault } from "./proxy-faults"
import { forward, type Reply, type Sent } from "./proxy-forward"
import { EMPTY, type Exchange, type Ledger, record } from "./proxy-ledger"

export type { Fault, FaultMode } from "./proxy-faults"
export type { Exchange } from "./proxy-ledger"

/** A reverse proxy on 127.0.0.1, in front of the relay, that records every exchange and injects faults on request. */
export type RecordingProxy = {
	readonly url: string
	setUpstream(url: string): void
	/** While on, every request is answered 503 and none is forwarded. */
	setOffline(on: boolean): void
	failNext(rule: Fault): void
	records(): Exchange[]
	stop(): Promise<void>
}

type State = { upstream: string; offline: boolean }

/** Starts a proxy in front of `upstream`, on a free loopback port. */
export function startProxy(upstream: string): RecordingProxy {
	const state: State = { upstream, offline: false }
	const ledger: Ledger = { faults: [], exchanges: [] }
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		// Bun's default idle timeout is 10 s, and a phone waits 30 s for the relay (`relay.rs`). A review of #1533 saw a
		// 12 s upstream reset through this proxy; the unit tests could not reproduce that, so this is a defence, not a
		// tested fix. A slow relay on a loaded machine must reach the phone as the relay answered it.
		idleTimeout: 120,
		fetch: (request) => answer(request, state, ledger),
	})
	return {
		url: `http://127.0.0.1:${server.port}`,
		setUpstream: (url) => {
			state.upstream = url
		},
		setOffline: (on) => {
			state.offline = on
		},
		failNext: (rule) => {
			ledger.faults.push(rule)
		},
		records: () => [...ledger.exchanges],
		stop: () => server.stop(true),
	}
}

async function answer(request: Request, state: State, ledger: Ledger): Promise<Response> {
	const url = new URL(request.url)
	const sent: Sent = {
		method: request.method,
		path: `${url.pathname}${url.search}`,
		headers: request.headers,
		body: new Uint8Array(await request.arrayBuffer()),
	}
	// OpenJot has no live socket, so an upgrade is refused rather than tunnelled.
	if (request.headers.has("upgrade")) return refused(ledger, sent, 501, "upgrade")
	if (state.offline) return refused(ledger, sent, 503, "offline")
	const fault = takeFault(ledger.faults, sent.method, sent.path)
	if (fault?.mode === "refuse") return refused(ledger, sent, 503, "refuse")
	return relay(state, ledger, sent, fault?.mode)
}

/** Answers without forwarding, and records that it did not. */
function refused(ledger: Ledger, sent: Sent, status: number, fault: string): Response {
	record(ledger, sent, status, EMPTY, fault)
	return new Response(EMPTY, { status })
}

async function relay(
	state: State,
	ledger: Ledger,
	sent: Sent,
	mode: FaultMode | undefined,
): Promise<Response> {
	let reply: Reply
	try {
		reply = await forward(state.upstream, sent)
	} catch {
		record(ledger, sent, 502, EMPTY, "upstream-down")
		return new Response(EMPTY, { status: 502 })
	}
	if (mode === "lose-reply") {
		// The relay acted on the request, so its reply is recorded; the phone sees a 502 and must retry.
		record(ledger, sent, reply.status, reply.body, "lost-reply", reply.headers)
		return new Response(EMPTY, { status: 502 })
	}
	record(ledger, sent, reply.status, reply.body, undefined, reply.headers)
	const bodiless = reply.status === 204 || reply.status === 304
	return new Response(bodiless ? null : reply.body, {
		status: reply.status,
		headers: reply.headers,
	})
}
