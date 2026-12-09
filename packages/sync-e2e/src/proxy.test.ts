import { afterAll, describe, expect, test } from "bun:test"
import { request as httpRequest } from "node:http"
import { startProxy } from "./proxy"

/** A relay that takes a while to answer. The proxy's idle timeout is a defence this test does not reach (see proxy.ts). */
const SLOW_MS = 3_000

const hits: string[] = []
const upstream = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const body = await request.text()
		hits.push(`${request.method} ${new URL(request.url).pathname} ${body}`)
		if (body === "slow") await Bun.sleep(SLOW_MS)
		const saw = request.headers.get("authorization") ?? ""
		return new Response(`echo:${body}`, {
			status: 200,
			headers: { "Sync-Generation": "7", "X-Saw-Authorization": saw },
		})
	},
})
const upstreamUrl = `http://127.0.0.1:${upstream.port}`

afterAll(() => upstream.stop(true))

const decode = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes)

/** One POST over `node:http`, which does not retry after a reset as Bun's `fetch` does, so a dropped connection fails. */
function postOnce(url: string, body: string): Promise<{ status: number; text: string }> {
	return new Promise((resolve, reject) => {
		const headers = { "content-length": String(Buffer.byteLength(body)) }
		const sent = httpRequest(url, { method: "POST", agent: false, headers }, (reply) => {
			let text = ""
			reply.setEncoding("utf8")
			reply.on("data", (chunk: string) => {
				text += chunk
			})
			reply.on("end", () => resolve({ status: reply.statusCode ?? 0, text }))
			reply.on("error", reject)
		})
		sent.on("error", reject)
		sent.end(body)
	})
}

/** The first line a raw TCP exchange gives back, so a test can read a status line the fetch client would hide. */
async function firstLine(port: number, request: string): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		let text = ""
		const done = (): void => resolve(text.split("\r\n")[0] ?? "")
		Bun.connect({
			hostname: "127.0.0.1",
			port,
			socket: {
				open(socket) {
					socket.write(request)
				},
				data(socket, data) {
					text += new TextDecoder().decode(data)
					if (text.includes("\r\n")) {
						done()
						socket.end()
					}
				},
				close: done,
				error: (_socket, error) => reject(error),
			},
		}).catch(reject)
	})
}

describe("the recording proxy", () => {
	test("forwards the request, records both bodies, and keeps Sync-Generation", async () => {
		const proxy = startProxy(upstreamUrl)
		const response = await fetch(`${proxy.url}/v1/spaces/s/push`, {
			method: "POST",
			body: "hello",
			headers: { Authorization: "Bearer t" },
		})
		expect(response.status).toBe(200)
		expect(response.headers.get("sync-generation")).toBe("7")
		expect(response.headers.get("x-saw-authorization")).toBe("Bearer t")
		expect(await response.text()).toBe("echo:hello")
		const [record] = proxy.records()
		expect(record?.status).toBe(200)
		expect(record?.path).toBe("/v1/spaces/s/push")
		expect(decode(record?.requestBody)).toBe("hello")
		expect(decode(record?.responseBody)).toBe("echo:hello")
		expect(record?.fault).toBeUndefined()
		expect(decode(record?.requestHead)).toContain("POST /v1/spaces/s/push")
		expect(decode(record?.requestHead)).not.toContain("Bearer t")
		expect(decode(record?.responseHead)).toContain("sync-generation: 7")
		await proxy.stop()
	})

	test("passes a slow relay's answer through intact, to a client that never retries", async () => {
		const proxy = startProxy(upstreamUrl)
		const response = await postOnce(`${proxy.url}/v1/slow`, "slow")
		expect(response.status).toBe(200)
		expect(response.text).toBe("echo:slow")
		expect(proxy.records()[0]?.status).toBe(200)
		await proxy.stop()
	}, 30_000)

	test("refuse answers 503 without reaching the upstream, and fires once", async () => {
		const before = hits.length
		const proxy = startProxy(upstreamUrl)
		proxy.failNext({ method: "POST", path: /push/, mode: "refuse" })
		const refused = await fetch(`${proxy.url}/v1/push`, { method: "POST", body: "x" })
		expect(refused.status).toBe(503)
		expect(hits.length).toBe(before)
		expect(proxy.records()[0]?.fault).toBe("refuse")
		const second = await fetch(`${proxy.url}/v1/push`, { method: "POST", body: "y" })
		expect(second.status).toBe(200)
		await proxy.stop()
	})

	test("lose-reply reaches the upstream and records its reply, while the client sees 502", async () => {
		const before = hits.length
		const proxy = startProxy(upstreamUrl)
		proxy.failNext({ method: "POST", path: /push/, mode: "lose-reply" })
		const lost = await fetch(`${proxy.url}/v1/push`, { method: "POST", body: "z" })
		expect(lost.status).toBe(502)
		expect(hits.length).toBe(before + 1)
		const [record] = proxy.records()
		expect(record?.status).toBe(200)
		expect(record?.fault).toBe("lost-reply")
		expect(decode(record?.responseBody)).toBe("echo:z")
		await proxy.stop()
	})

	test("offline answers 503 without forwarding, until it is turned off", async () => {
		const before = hits.length
		const proxy = startProxy(upstreamUrl)
		proxy.setOffline(true)
		expect((await fetch(`${proxy.url}/v1/x`, { method: "POST", body: "o" })).status).toBe(503)
		expect(hits.length).toBe(before)
		expect(proxy.records()[0]?.fault).toBe("offline")
		proxy.setOffline(false)
		expect((await fetch(`${proxy.url}/v1/x`, { method: "POST", body: "o" })).status).toBe(200)
		await proxy.stop()
	})

	test("setUpstream switches where the requests go", async () => {
		const second = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch: () => new Response("second"),
		})
		const proxy = startProxy(upstreamUrl)
		proxy.setUpstream(`http://127.0.0.1:${second.port}`)
		expect(await (await fetch(`${proxy.url}/v1/x`)).text()).toBe("second")
		await proxy.stop()
		second.stop(true)
	})

	test("refuses an upgrade with 501, since OpenJot has no live socket", async () => {
		const proxy = startProxy(upstreamUrl)
		const port = Number(new URL(proxy.url).port)
		const line = await firstLine(
			port,
			"GET /live HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
		)
		expect(line.startsWith("HTTP/1.1 501")).toBe(true)
		expect(proxy.records()[0]?.fault).toBe("upgrade")
		await proxy.stop()
	})

	test("answers 502 when the upstream is down, and records it", async () => {
		const proxy = startProxy("http://127.0.0.1:1")
		expect((await fetch(`${proxy.url}/v1/x`)).status).toBe(502)
		expect(proxy.records()[0]?.fault).toBe("upstream-down")
		await proxy.stop()
	})
})
