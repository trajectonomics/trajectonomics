/** A membership delivery's stamp: the space's restore count, then its membership clock (relay ADR 0002, decision 6). */
export type Stamp = { readonly epoch: number; readonly clock: number }

/**
 * Whether `incoming` is newer than the stamp an account holds for a space, compared as a pair: the epoch
 * first, then the clock. No stored stamp is always older. A delayed or repeated delivery never undoes a newer role.
 */
export function isNewerStamp(stored: Stamp | undefined, incoming: Stamp): boolean {
	if (stored === undefined) return true
	if (incoming.epoch !== stored.epoch) return incoming.epoch > stored.epoch
	return incoming.clock > stored.clock
}
