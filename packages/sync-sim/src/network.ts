import { mix, seeded } from "./random"

export type Dir = "up" | "down"

/** A message in flight. `device` is the device at the other end: its sender going up, its receiver coming down. */
export type Message = {
	readonly deliverAt: number
	readonly order: number
	readonly dir: Dir
	readonly device: number
	readonly body: string
}

export type Network = {
	readonly seed: number
	queue: Message[]
	order: number
	faults: boolean
	countTick: number
	counts: Map<string, number>
	readonly stats: Record<string, number>
}

export function newNetwork(seed: number): Network {
	return { seed, queue: [], order: 0, faults: true, countTick: -1, counts: new Map(), stats: {} }
}

/** The fate of one message: whether it is dropped, duplicated, and how many ticks each copy takes. */
export type Fate = {
	readonly drop: boolean
	readonly duplicate: boolean
	readonly delay: number
	readonly duplicateDelay: number
}

const CLEAN: Fate = { drop: false, duplicate: false, delay: 1, duplicateDelay: 1 }

/**
 * A message's fate comes from its own stream, seeded by the run, the tick, the device and the
 * direction, and the message's place among those sent that tick. It never reads a shared stream, so
 * removing one event from a trace leaves every kept message with the fate it had.
 */
export function fateOf(net: Network, tick: number, device: number, dir: Dir, nth: number): Fate {
	if (!net.faults) return CLEAN
	const rng = seeded(mix(net.seed, tick, device, dir === "up" ? 0 : 1, nth))
	const drop = rng() < 0.05
	const duplicate = rng() < 0.03
	return { drop, duplicate, delay: delayOf(rng()), duplicateDelay: delayOf(rng()) }
}

function delayOf(draw: number): number {
	if (draw < 0.6) return 1
	if (draw < 0.85) return 2
	return draw < 0.925 ? 3 : 4
}

/** Sends one message at `tick`. A dropped one is never queued: a dropped response is the ack lost after the write. */
export function send(net: Network, tick: number, device: number, dir: Dir, body: string): void {
	if (net.countTick !== tick) {
		net.countTick = tick
		net.counts.clear()
	}
	const key = `${device}|${dir}`
	const nth = net.counts.get(key) ?? 0
	net.counts.set(key, nth + 1)
	const fate = fateOf(net, tick, device, dir, nth)
	if (fate.drop) {
		count(net, "drop")
		return
	}
	enqueue(net, tick + fate.delay, device, dir, body)
	if (fate.delay > 1) count(net, "delay")
	if (fate.duplicate) {
		count(net, "duplicate")
		enqueue(net, tick + fate.duplicateDelay, device, dir, body)
	}
}

function enqueue(net: Network, deliverAt: number, device: number, dir: Dir, body: string): void {
	net.order += 1
	net.queue.push({ deliverAt, order: net.order, dir, device, body })
}

/** Removes and returns the messages due by `tick`, in delivery order: the tick they arrive, then the send order. */
export function due(net: Network, tick: number): Message[] {
	const ready = net.queue
		.filter((message) => message.deliverAt <= tick)
		.sort((a, b) => a.deliverAt - b.deliverAt || a.order - b.order)
	net.queue = net.queue.filter((message) => message.deliverAt > tick)
	return ready
}

export function count(net: Network, name: string): void {
	net.stats[name] = (net.stats[name] ?? 0) + 1
}
