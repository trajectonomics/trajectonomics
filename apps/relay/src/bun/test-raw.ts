import { connect } from "node:net"

/** One HTTP answer read off the wire: its status, its headers (names lower-cased) and its body. */
export type RawAnswer = {
	readonly status: number
	readonly headers: Headers
	readonly body: string
}

const HEAD_END = "\r\n\r\n"

/** The request text: `Host` is this machine's port unless given, and `Connection: close` lets the relay close after answering. */
export function requestText(
	method: string,
	path: string,
	port: number,
	headers: Record<string, string> = {},
): string {
	const merged = { Host: `127.0.0.1:${port}`, Connection: "close", ...headers }
	const lines = [`${method} ${path} HTTP/1.1`]
	for (const [name, value] of Object.entries(merged)) lines.push(`${name}: ${value}`)
	return `${lines.join("\r\n")}\r\n\r\n`
}

/** The WebSocket upgrade request's headers, with the bearer when one is given. */
export function upgradeHeaders(token?: string): Record<string, string> {
	return {
		Connection: "Upgrade",
		Upgrade: "websocket",
		"Sec-WebSocket-Version": "13",
		"Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
		...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
	}
}

/**
 * Sends raw bytes over TCP and reads the whole answer, which the relay ends with `Connection: close`.
 * Bytes the relay never reads (after a refusal) may fail to send; a write callback takes that failure, so
 * it cannot race ahead of the answer. The answer is decided at `close`, not at the first `error`: on a busy
 * runner the error can be delivered before the answer data already queued, and the head is read by then.
 */
export function rawExchange(
	port: number,
	chunks: readonly (string | Uint8Array)[],
): Promise<RawAnswer> {
	return new Promise((resolve, reject) => {
		let text = ""
		const socket = connect({ host: "127.0.0.1", port }, () => {
			for (const chunk of chunks) socket.write(chunk, () => {})
		})
		socket.setEncoding("utf8")
		socket.on("data", (chunk: string) => {
			text += chunk
		})
		socket.on("error", () => {})
		socket.on("close", () => {
			if (text.includes(HEAD_END)) resolve(parseAnswer(text))
			else reject(new Error("the relay closed before answering"))
		})
	})
}

/** The answer's head only, for an upgrade: the socket stays open after a `101`, so the head is all there is to read. */
export function rawHead(
	port: number,
	text: string,
): Promise<{ readonly status: number; readonly headers: Headers }> {
	return new Promise((resolve, reject) => {
		let received = ""
		const socket = connect({ host: "127.0.0.1", port }, () => socket.write(text))
		socket.setEncoding("utf8")
		socket.on("data", (chunk: string) => {
			received += chunk
			const end = received.indexOf(HEAD_END)
			if (end === -1) return
			socket.destroy()
			const { status, headers } = parseAnswer(received.slice(0, end + HEAD_END.length))
			resolve({ status, headers })
		})
		socket.on("error", reject)
		socket.on("close", () => reject(new Error("the relay closed before answering")))
	})
}

function parseAnswer(text: string): RawAnswer {
	const end = text.indexOf(HEAD_END)
	const [statusLine = "", ...lines] = text.slice(0, end).split("\r\n")
	const headers = new Headers()
	for (const line of lines) {
		const colon = line.indexOf(":")
		if (colon > 0) headers.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
	}
	const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(statusLine)?.[1] ?? 0)
	return { status, headers, body: text.slice(end + HEAD_END.length) }
}
