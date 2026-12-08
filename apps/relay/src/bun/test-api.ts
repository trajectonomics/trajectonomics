/** One answer of the relay: its status, its JSON body, and its headers. */
export type Answer<T> = { readonly status: number; readonly body: T; readonly headers: Headers }

/** A client for one account's bearer token, over plain `fetch`. */
export type Api = {
	readonly base: string
	call<T = Record<string, unknown>>(
		method: string,
		path: string,
		body?: unknown,
	): Promise<Answer<T>>
}

/** Throws, naming the step, when the relay answers with any status but the one expected. */
export function expectStatus(answer: Answer<unknown>, status: number, step: string): void {
	if (answer.status !== status) {
		throw new Error(
			`${step}: expected status ${status}, got ${answer.status} ${JSON.stringify(answer.body)}`,
		)
	}
}

export function apiAt(base: string, token: string): Api {
	return {
		base,
		async call<T>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
			const response = await fetch(`${base}${path}`, {
				method,
				headers: {
					authorization: `Bearer ${token}`,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			})
			const text = await response.text()
			return {
				status: response.status,
				body: (text === "" ? {} : JSON.parse(text)) as T,
				headers: response.headers,
			}
		},
	}
}

/** A live socket: its messages in order, a way to wait for the next one, and the close code once it closes. */
export type Live = { next(): Promise<string>; close(): void; closed: Promise<number> }

/** Opens a WebSocket with the bearer in its `Authorization` header, and resolves once it is open. */
export async function openLive(url: string, token: string): Promise<Live> {
	const socket = new WebSocket(url, { headers: { authorization: `Bearer ${token}` } })
	const queue: string[] = []
	const waiting: ((message: string) => void)[] = []
	const closed = new Promise<number>((resolve) => {
		socket.onclose = (event) => resolve(event.code)
	})
	socket.onmessage = (event) => {
		const resolve = waiting.shift()
		if (resolve === undefined) queue.push(String(event.data))
		else resolve(String(event.data))
	}
	await new Promise<void>((resolve, reject) => {
		socket.onopen = () => resolve()
		socket.onerror = () => reject(new Error(`websocket ${url} failed`))
	})
	return {
		next: () =>
			queue.length > 0
				? Promise.resolve(queue.shift() as string)
				: new Promise((resolve) => waiting.push(resolve)),
		close: () => socket.close(),
		closed,
	}
}
