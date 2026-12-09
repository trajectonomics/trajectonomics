import { describe, expect, test } from "bun:test"
import { spawn } from "node:child_process"
import { exitedOf, exitedWithin, hasExited } from "./relay-durable-wait"

/** How long the stop path gets to resolve for a child that has already exited. */
const SECOND_MS = 1_000

/** `promise`, or a failure if it takes longer than a second: a hang is the bug this file pins. */
async function withinSecond<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => reject(new Error("did not resolve within a second")), SECOND_MS)
	})
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

describe("a child that has already exited", () => {
	test("the exit promise taken at spawn resolves, one taken late resolves too, and the stop wait does not hang", async () => {
		const proc = spawn("node", ["-e", ""])
		const exited = exitedOf(proc)
		expect(await withinSecond(exited)).toBe(0)
		expect(hasExited(proc)).toBe(true)
		expect(await withinSecond(exitedOf(proc))).toBe(0)
		expect(await withinSecond(exitedWithin(exited, SECOND_MS))).toBe(0)
	})
})
