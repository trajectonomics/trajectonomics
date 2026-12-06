import { handleRequest } from "../../src/http/router"
import type { Harness } from "./env"

export const PUBLIC_HOST = "intake.trajectonomics.com"
export const INTERNAL_HOST = "intake.internal"

export type RequestOptions = {
	host?: string
	headers?: Record<string, string>
	omitClient?: boolean
	omitLength?: boolean
	omitContentType?: boolean
	method?: string
}

function request(
	path: string,
	bytes: Uint8Array | null,
	contentType: string | null,
	options: RequestOptions = {},
): Request {
	const headers = new Headers(options.headers)
	if (!options.omitContentType && contentType !== null && !headers.has("content-type")) {
		headers.set("content-type", contentType)
	}
	if (!options.omitClient && !headers.has("x-intake-client")) {
		headers.set("x-intake-client", "traj/0.0.0")
	}
	if (!options.omitLength && bytes !== null) {
		headers.set("content-length", String(bytes.byteLength))
	}
	const host = options.host ?? PUBLIC_HOST
	return new Request(`https://${host}${path}`, {
		method: options.method ?? "POST",
		headers,
		body: bytes,
	})
}

export function jsonRequest(path: string, body: unknown, options: RequestOptions = {}): Request {
	return request(path, new TextEncoder().encode(JSON.stringify(body)), "application/json", options)
}

export function bytesRequest(
	path: string,
	bytes: Uint8Array,
	contentType: string,
	options: RequestOptions = {},
): Request {
	return request(path, bytes, contentType, options)
}

export async function multipartRequest(
	path: string,
	form: FormData,
	options: RequestOptions = {},
): Promise<Request> {
	const response = new Response(form)
	const contentType = response.headers.get("content-type")
	const bytes = new Uint8Array(await response.arrayBuffer())
	return request(path, bytes, contentType, options)
}

export function getRequest(path: string, options: RequestOptions = {}): Request {
	return request(path, null, null, { ...options, method: "GET" })
}

export type Answer = {
	status: number
	body: Record<string, unknown>
	response: Response
}

export async function send(harness: Harness, req: Request): Promise<Answer> {
	const response = await handleRequest(req, harness.env, harness.context)
	const text = await response.text()
	return {
		status: response.status,
		body: text === "" ? {} : (JSON.parse(text) as Record<string, unknown>),
		response,
	}
}
