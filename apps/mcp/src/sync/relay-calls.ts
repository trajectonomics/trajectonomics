import {
	type JoinRequest,
	type PullResponse,
	validateJoinRequest,
	validateJoinStatus,
	validatePull,
	validatePullResponse,
} from "@trajectonomics/sync-core"
import { decodeLogPage, type LogPage } from "./relay-log-page"

export type { LogEnvelope, LogPage } from "./relay-log-page"

/** The relay calls the reader makes. The hosted relay and a self-hosted one answer the same wire. */
export type RelayClient = {
	readLog(spaceId: string, after: number): Promise<LogPage>
	pull(spaceId: string, cursor: number, limit: number): Promise<PullResponse>
	join(spaceId: string, inviteId: string, request: JoinRequest): Promise<void>
}

/** Builds the client for one relay origin and bearer token. Failures name the call and status, never the token. */
export function relayClientOf(input: {
	readonly origin: string
	readonly token?: string
	readonly tokenSource?: () => Promise<string>
	readonly fetchFn?: typeof fetch
}): RelayClient {
	const fetchFn = input.fetchFn ?? fetch
	return {
		readLog: (spaceId, after) => readLog(fetchFn, input, spaceId, after),
		pull: (spaceId, cursor, limit) => pull(fetchFn, input, spaceId, cursor, limit),
		join: (spaceId, inviteId, request) => join(fetchFn, input, spaceId, inviteId, request),
	}
}

type Wire = {
	readonly origin: string
	readonly token?: string
	readonly tokenSource?: () => Promise<string>
}

async function readLog(
	fetchFn: typeof fetch,
	wire: Wire,
	spaceId: string,
	after: number,
): Promise<LogPage> {
	const query = after < 0 ? "" : `?after=${after}`
	const json = await call(fetchFn, wire, "GET", `${spacePath(spaceId)}/log${query}`)
	return decodeLogPage(json)
}

async function pull(
	fetchFn: typeof fetch,
	wire: Wire,
	spaceId: string,
	cursor: number,
	limit: number,
): Promise<PullResponse> {
	const request = { cursor, limit }
	const checked = validatePull(request)
	if (!checked.ok) throw new Error(`pull request refused before send: ${checked.code}`)
	const json = await call(fetchFn, wire, "POST", `${spacePath(spaceId)}/pull`, checked.value)
	const page = validatePullResponse(json)
	if (!page.ok) throw new Error(`pull response refused: ${page.code}`)
	return page.value
}

async function join(
	fetchFn: typeof fetch,
	wire: Wire,
	spaceId: string,
	inviteId: string,
	request: JoinRequest,
): Promise<void> {
	const checked = validateJoinRequest(request)
	if (!checked.ok) throw new Error(`join request refused before send: ${checked.code}`)
	const json = await call(
		fetchFn,
		wire,
		"POST",
		`${spacePath(spaceId)}/invites/${inviteId}/join`,
		checked.value,
	)
	const status = validateJoinStatus(json)
	if (!status.ok) throw new Error(`join reply refused: ${status.code}`)
}

async function call(
	fetchFn: typeof fetch,
	wire: Wire,
	method: string,
	path: string,
	body?: unknown,
): Promise<unknown> {
	const headers: Record<string, string> = { accept: "application/json" }
	const token = wire.tokenSource !== undefined ? await wire.tokenSource() : wire.token
	if (token !== undefined) headers["authorization"] = `Bearer ${token}`
	if (body !== undefined) headers["content-type"] = "application/json"
	const init: RequestInit = {
		method,
		headers,
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	}
	const reply = await fetchFn(`${wire.origin}${path}`, init)
	if (!reply.ok) throw new Error(`relay ${method} ${path} answered ${reply.status}`)
	return reply.json()
}

const spacePath = (spaceId: string): string => `/v1/spaces/${encodeURIComponent(spaceId)}`
