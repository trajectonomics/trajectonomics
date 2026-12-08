import type { Server, ServerWebSocket } from "bun"
import type { Effect } from "../core/index"

/** Who a live socket belongs to: the space it watches and the account that opened it. */
export type SocketData = { readonly spaceId: string; readonly accountId: string }

export type Socket = ServerWebSocket<SocketData>

/** The close code of a socket whose space was deleted, or whose account left it (relay ADR 0001, decision 14). */
export const GONE_CODE = 4410

const topicOf = (spaceId: string): string => `space:${spaceId}`

/** The live sockets of a relay: subscribed by topic, announced to after each commit, closed when access ends. */
export type Live = {
	bind(server: Server<SocketData>): void
	open(socket: Socket): void
	close(socket: Socket): void
	announce(effects: readonly Effect[]): void
	closeAll(): void
}

export function createLive(): Live {
	const sockets = new Set<Socket>()
	let server: Server<SocketData> | undefined
	const publish = (spaceId: string, message: object): void => {
		server?.publish(topicOf(spaceId), JSON.stringify(message))
	}
	const closeWhere = (matches: (socket: Socket) => boolean, code: number, reason: string): void => {
		for (const socket of [...sockets]) {
			if (matches(socket)) socket.close(code, reason)
		}
	}
	return {
		bind(bound) {
			server = bound
		},
		open(socket) {
			socket.subscribe(topicOf(socket.data.spaceId))
			sockets.add(socket)
		},
		close(socket) {
			sockets.delete(socket)
		},
		announce(effects) {
			for (const effect of effects) {
				switch (effect.kind) {
					case "moved":
						publish(effect.space_id, { seq: effect.seq })
						break
					case "log":
						publish(effect.space_id, { n: effect.n })
						break
					case "closed":
						closeWhere((s) => s.data.spaceId === effect.space_id, GONE_CODE, "space gone")
						break
					case "membership":
						if (effect.role === null) {
							closeWhere(
								(s) => s.data.spaceId === effect.space_id && s.data.accountId === effect.account_id,
								GONE_CODE,
								"no longer a member",
							)
						}
						break
				}
			}
		},
		closeAll() {
			closeWhere(() => true, 1001, "relay stopping")
		},
	}
}
