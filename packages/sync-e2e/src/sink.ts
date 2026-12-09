/**
 * Where a phone's traffic goes if it is not meant for the relay. A raw TCP listener: it records the
 * first bytes of each connection and closes it, so a plain proxied request and an HTTPS CONNECT are
 * both caught. Any entry in `records()` is a request that must not have happened.
 */
export type Sink = {
	readonly url: string
	/** One entry per connection, in order: its first bytes, or nothing when it sent none. */
	records(): Uint8Array[]
	stop(): void
}

type Slot = { index: number; recorded: boolean }

/** Starts the sink on a free loopback port. */
export function startSink(): Sink {
	const records: Uint8Array[] = []
	const listener = Bun.listen<Slot>({
		hostname: "127.0.0.1",
		port: 0,
		socket: {
			open(socket) {
				socket.data = { index: records.push(new Uint8Array(0)) - 1, recorded: false }
			},
			data(socket, data) {
				if (socket.data.recorded) return
				socket.data.recorded = true
				records[socket.data.index] = new Uint8Array(data)
				socket.end()
			},
			error() {
				// A client that resets its connection still counts: its entry is already recorded.
			},
		},
	})
	return {
		url: `http://127.0.0.1:${listener.port}`,
		records: () => [...records],
		stop: () => listener.stop(true),
	}
}
