import { describe, expect, test } from "bun:test"
import { due, fateOf, newNetwork, send } from "./network"

describe("the faulty network", () => {
	test("a message sent with faults off arrives one tick later, in send order", () => {
		const net = newNetwork(1)
		net.faults = false
		send(net, 5, 0, "up", "first")
		send(net, 5, 1, "down", "second")
		send(net, 6, 0, "up", "third")
		expect(due(net, 5)).toEqual([])
		expect(due(net, 6).map((message) => message.body)).toEqual(["first", "second"])
		expect(due(net, 7).map((message) => message.body)).toEqual(["third"])
		expect(due(net, 99)).toEqual([])
	})

	test("a message's fate depends only on its place: the tick, the device, the direction and its order", () => {
		const net = newNetwork(7)
		expect(fateOf(net, 3, 2, "up", 1)).toEqual(fateOf(newNetwork(7), 3, 2, "up", 1))
		const fates = new Set([0, 1, 2, 3].map((nth) => JSON.stringify(fateOf(net, 3, 2, "up", nth))))
		expect(fates.size).toBeGreaterThan(1)
	})

	test("with faults off nothing drops, duplicates or waits", () => {
		const net = newNetwork(3)
		net.faults = false
		for (let index = 0; index < 500; index++) send(net, 1, 0, "up", String(index))
		expect(net.queue.length).toBe(500)
		expect(net.stats).toEqual({})
		expect(due(net, 2).every((message) => message.deliverAt === 2)).toBe(true)
	})

	test("over many messages the drop and duplicate rates land near their design rates", () => {
		const net = newNetwork(11)
		const total = 20_000
		const fates = Array.from({ length: total }, (_, index) =>
			fateOf(net, index, index % 5, index % 2 === 0 ? "up" : "down", 0),
		)
		const share = (test: (fate: (typeof fates)[number]) => boolean) =>
			fates.filter(test).length / total
		expect(share((fate) => fate.drop)).toBeGreaterThan(0.035)
		expect(share((fate) => fate.drop)).toBeLessThan(0.065)
		expect(share((fate) => fate.duplicate)).toBeGreaterThan(0.02)
		expect(share((fate) => fate.duplicate)).toBeLessThan(0.04)
		expect(share((fate) => fate.delay > 1)).toBeGreaterThan(0.3)
	})

	test("a dropped message is never queued, and a duplicate is queued twice", () => {
		const net = newNetwork(2)
		let dropped = 0
		let duplicated = 0
		for (let tick = 1; tick <= 2000; tick++) {
			const before = net.queue.length
			send(net, tick, 0, "down", "x")
			const added = net.queue.length - before
			if (added === 0) dropped += 1
			if (added === 2) duplicated += 1
		}
		expect(dropped).toBe(net.stats["drop"] ?? 0)
		expect(duplicated).toBe(net.stats["duplicate"] ?? 0)
	})
})
