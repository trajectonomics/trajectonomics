import { type PulledChange, toHex } from "../../src/index"
import type { Device } from "./scenario-state"

/**
 * A newer change for a blind id replaces the older one at the relay, which keeps only the latest, so an
 * older waiting or quarantined copy of it can never be released and is dropped (the CLI's `supersede` in
 * `apps/cli/src/sync/engine/pull.ts`). Held changes are never superseded.
 */
export function supersede(device: Device, change: PulledChange): void {
	const blind = toHex(change.blind_id)
	const seq = change.seq
	const waiting = device.waiting.filter(
		(item) => toHex(item.change.blind_id) !== blind || item.seq >= seq,
	)
	device.waiting.splice(0, device.waiting.length, ...waiting)
	const quarantined = device.quarantined.filter((item) => item.blind !== blind || item.seq >= seq)
	device.quarantined.splice(0, device.quarantined.length, ...quarantined)
}
