import { entryHash, type LogEntry, type LogState, toHex } from "@trajectonomics/sync-core"
import { type Memo, replayMemo } from "./memo"
import { relayHistory } from "./relay-history"
import { relayLog } from "./relay-log"
import { relayPull } from "./relay-pull"
import { relayPush } from "./relay-push"
import { refuse } from "./relay-store"
import type { Bug } from "./types"
import type { World } from "./world"

/** One current change per blind id, as the relay stores it (ADR 0002, decision 3). */
export type Row = {
	readonly blind: Uint8Array
	readonly seq: number
	readonly author: string
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly ciphertext: Uint8Array
	readonly signature: Uint8Array
	readonly cause?: number | "restore"
	readonly ackTick: number
}

export type RelaySpace = {
	readonly index: number
	readonly spaceId: Uint8Array
	readonly log: LogEntry[]
	/** Each entry's hash in hex, in entry order, so a log head's number is a lookup. */
	readonly heads: string[]
	state: LogState
	readonly rows: Map<string, Row>
	readonly history: Row[]
	seq: number
}

/** The model relay. It keeps ciphertext, signatures and the log, and never a key (ADR 0002). */
export type Relay = {
	readonly spaces: RelaySpace[]
	readonly memo: Memo
	readonly marker: string
	readonly leaks: string[]
	readonly written: Set<string>
	readonly dropAckAt: number | undefined
	readonly onAccept: (space: number, row: Row) => void
	accepted: number
	conflicts: number
	/** Changes accepted with a numeric cause: the re-signs the relay has let in (ADR 0002, decision 4). */
	resigned: number
}

/** A request from a device. `author` stands in for the platform token (ADR 0002, decision 6). */
export type Request = {
	readonly id: string
	readonly op: "push" | "pull" | "log" | "history"
	readonly space: number
	readonly author: string
	readonly push?: unknown
	readonly logAfter?: number
	readonly pull?: unknown
	readonly log?: unknown
}

export type Reply = { readonly status: number; readonly body: unknown }

export function createRelay(input: {
	readonly world: World
	readonly memo: Memo
	readonly marker: string
	readonly bug?: Bug
	readonly onAccept: (space: number, row: Row) => void
}): Relay {
	const spaces = input.world.spaces.map((spec): RelaySpace => {
		const log = [...spec.log]
		const result = replayMemo(input.memo, log, spec.spaceId)
		if (!result.ok) throw new Error(`space ${spec.index} does not replay at genesis`)
		return {
			index: spec.index,
			spaceId: input.world.keyring.spaceId(spec.index),
			log,
			heads: log.map((entry) => toHex(entryHash(entry))),
			state: result.state,
			rows: new Map(),
			history: [],
			seq: 0,
		}
	})
	const leaks: string[] = []
	for (const space of spaces) {
		if (space.log.some((entry) => JSON.stringify(entry).includes(input.marker))) {
			leaks.push(`space ${space.index} log`)
		}
	}
	return {
		spaces,
		memo: input.memo,
		marker: input.marker,
		leaks,
		written: new Set(),
		dropAckAt: input.bug === "drop-ack" ? 3 : undefined,
		onAccept: input.onAccept,
		accepted: 0,
		conflicts: 0,
		resigned: 0,
	}
}

/** Answers one request. A refusal carries its status and a code, and never a key or a plain-text field. */
export function handleRelay(relay: Relay, request: Request, tick: number): Reply {
	const space = relay.spaces[request.space]
	if (space === undefined) return refuse(404, "no-such-space")
	if (request.op === "push") return relayPush(relay, space, request, tick)
	if (request.op === "log") return relayLog(relay, space, request)
	if (request.op === "history") return relayHistory(space, request)
	return relayPull(space, request)
}
