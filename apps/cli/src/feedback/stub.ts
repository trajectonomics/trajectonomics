/**
 * A local stand-in for the intake Worker, for tests and help examples only. It implements the
 * three routes this CLI calls, keeps receipts in memory and refuses a request the real Worker
 * would refuse, so no test reaches intake.trajectonomics.com (cli ADR-0093).
 */

import { createStubStore, type StubStore } from "./stub-store"

const BODY_MAX = 8 * 1024
const CLIENT = /^(openjot|traj|desktop)\/[0-9A-Za-z.+-]{1,32}$/

type Answer = { status: number; body: unknown }

export type StubOptions = {
	/** Answers every feedback POST with this response instead of issuing a receipt. */
	feedback?: Answer | undefined
	/** Runs just before a receipt is issued, after the CLI has checked it can save one. */
	beforeIssue?: (() => void) | undefined
}

export type StubIntake = {
	/** `http://127.0.0.1:<port>`, the value TRAJ_INTAKE_URL takes. */
	url: string
	/** Forgets every receipt and starts the ids again, so a leaf's setup is repeatable. */
	reset: () => void
	close: () => void
	/** The receipts the stub still holds, by id. */
	held: () => Map<string, { secret: string; kind: string }>
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	})
}

/** The request checks the Worker makes before it reads a body. */
function headerFailure(request: Request): Response | undefined {
	const client = request.headers.get("x-intake-client")
	if (client === null || !CLIENT.test(client)) return json(415, { error: "client" })
	if (request.headers.get("origin") !== null) return json(400, { error: "origin" })
	const type = request.headers.get("content-type") ?? ""
	if (!type.startsWith("application/json")) return json(415, { error: "content_type" })
	return undefined
}

async function bodyOf(request: Request): Promise<unknown | undefined> {
	const text = await request.text()
	if (new TextEncoder().encode(text).length > BODY_MAX) return undefined
	try {
		return JSON.parse(text)
	} catch {
		return undefined
	}
}

/** True when a receipts body holds only `receipts`, each with only `id` and `secret`, as the Worker's closed schema demands. */
function closedReceipts(body: unknown): boolean {
	if (typeof body !== "object" || body === null) return false
	const keys = Object.keys(body)
	if (keys.length !== 1 || keys[0] !== "receipts") return false
	const list = (body as { receipts: unknown }).receipts
	if (!Array.isArray(list)) return false
	return list.every(
		(entry) =>
			typeof entry === "object" &&
			entry !== null &&
			Object.keys(entry).sort().join(",") === "id,secret",
	)
}

function route(path: string, body: unknown, options: StubOptions, store: StubStore): Response {
	const receiptsPath = path === "/v1/receipts/status" || path === "/v1/receipts/delete"
	if (receiptsPath && !closedReceipts(body)) return json(400, { error: "unknown_field" })
	if (path === "/v1/feedback") {
		if (options.feedback !== undefined) {
			return json(options.feedback.status, options.feedback.body)
		}
		options.beforeIssue?.()
		return json(201, store.issue())
	}
	if (path === "/v1/receipts/status") return json(200, store.status(body))
	if (path === "/v1/receipts/delete") return json(200, store.delete(body))
	return json(404, { error: "not_found" })
}

/** Starts the stub on a free loopback port. */
export function startStubIntake(options: StubOptions = {}): StubIntake {
	const store = createStubStore()
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request) {
			if (request.method !== "POST") return json(405, { error: "method" })
			const refused = headerFailure(request)
			if (refused !== undefined) return refused
			const body = await bodyOf(request)
			if (body === undefined) return json(413, { error: "body" })
			return route(new URL(request.url).pathname, body, options, store)
		},
	})
	return {
		url: `http://127.0.0.1:${server.port}`,
		reset: store.reset,
		close: () => {
			server.stop(true)
		},
		held: () => store.receipts,
	}
}
