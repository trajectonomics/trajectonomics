import { TOOLS } from "./tool-defs"
import { ToolProblem } from "./tools-shared"

/** This server's identity in an `initialize` reply. */
export const SERVER_INFO = { name: "openjot-mcp", title: "OpenJot MCP", version: "0.1.0" } as const

const LATEST_PROTOCOL = "2025-06-18"
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const

/** Answers a chat app's tools, by name and arguments. The handler owns the sync behind it. */
export type ToolResponder = (name: string, args: unknown) => Promise<unknown>

/** One JSON-RPC reply, or `undefined` body for a notification the server accepts silently (HTTP 202). */
export type RpcOutcome = { readonly status: number; readonly body?: unknown }

/** A JSON-RPC error body, for the handler's own refusals (bad JSON, unauthorized, wrong method). */
export function rpcErrorBody(id: unknown, code: number, message: string): unknown {
	return { jsonrpc: "2.0", id: id ?? null, error: { code, message } }
}

/** Handles one parsed JSON-RPC message. Notifications are accepted with no body; tool failures are results, not protocol errors. */
export async function handleRpc(message: unknown, respond: ToolResponder): Promise<RpcOutcome> {
	if (typeof message !== "object" || message === null || Array.isArray(message)) {
		return reply(null, -32600, "a request is one JSON object")
	}
	const request = message as { id?: unknown; method?: unknown; params?: unknown }
	if (request.id === undefined) return { status: 202 }
	if (typeof request.method !== "string") return reply(request.id, -32600, "method is required")
	switch (request.method) {
		case "initialize":
			return result(request.id, initializeOf(request.params))
		case "ping":
			return result(request.id, {})
		case "tools/list":
			return result(request.id, { tools: TOOLS })
		case "tools/call":
			return toolCall(request.id, request.params, respond)
		default:
			return reply(request.id, -32601, `unknown method: ${request.method}`)
	}
}

function initializeOf(params: unknown): unknown {
	const offered =
		typeof params === "object" && params !== null
			? (params as { protocolVersion?: unknown }).protocolVersion
			: undefined
	const protocolVersion = SUPPORTED_PROTOCOLS.includes(offered as never)
		? offer(offered)
		: LATEST_PROTOCOL
	return { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO }
}

const offer = (value: unknown): string => (typeof value === "string" ? value : LATEST_PROTOCOL)

async function toolCall(id: unknown, params: unknown, respond: ToolResponder): Promise<RpcOutcome> {
	if (typeof params !== "object" || params === null)
		return reply(id, -32602, "tools/call params are required")
	const call = params as { name?: unknown; arguments?: unknown }
	if (typeof call.name !== "string" || call.name === "")
		return reply(id, -32602, "tools/call needs a tool name")
	try {
		const value = await respond(call.name, call.arguments ?? {})
		return result(id, {
			content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
			structuredContent: value,
			isError: false,
		})
	} catch (error) {
		const text =
			error instanceof ToolProblem ? error.message : `the tool failed: ${firstLine(error)}`
		return result(id, { content: [{ type: "text", text }], isError: true })
	}
}

const firstLine = (error: unknown): string =>
	error instanceof Error ? (error.message.split("\n")[0] ?? "unknown error") : "unknown error"

const result = (id: unknown, value: unknown): RpcOutcome => ({
	status: 200,
	body: { jsonrpc: "2.0", id: id ?? null, result: value },
})
const reply = (id: unknown, code: number, message: string): RpcOutcome => ({
	status: 200,
	body: rpcErrorBody(id, code, message),
})
