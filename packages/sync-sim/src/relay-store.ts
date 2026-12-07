import type { Relay, RelaySpace, Reply, Row } from "./relay"
import { b64, hexOf } from "./wire"

export function refuse(status: number, code: string): Reply {
	return { status, body: { error: code } }
}

/** Stores a row, keeping the one it replaces in history (ADR 0002, decision 4), and scans its bytes for the marker. */
export function storeRow(relay: Relay, space: RelaySpace, row: Row): void {
	const key = hexOf(row.blind)
	const old = space.rows.get(key)
	if (old !== undefined) space.history.push(old)
	for (const bytes of [row.blind, row.ciphertext, row.signature]) {
		if (textOf(bytes).includes(relay.marker))
			relay.leaks.push(`space ${space.index} seq ${row.seq}`)
	}
	space.rows.set(key, row)
}

const wires = new WeakMap<Row, Record<string, unknown>>()

/** A row as a pull page carries it. A row never changes, so its wire form is built once. */
export function wireRow(row: Row): Record<string, unknown> {
	const known = wires.get(row)
	if (known !== undefined) return known
	const wire = {
		seq: row.seq,
		blind_id: b64(row.blind),
		epoch: row.epoch,
		author: row.author,
		log_head: b64(row.logHead),
		ciphertext: b64(row.ciphertext),
		signature: b64(row.signature),
		...(row.cause === undefined ? {} : { cause: row.cause }),
	}
	wires.set(row, wire)
	return wire
}

function textOf(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")
}
