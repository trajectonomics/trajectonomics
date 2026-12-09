import { expect } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import type { PhoneSetup } from "../../src/finish"
import type { World } from "../../src/world"
import { type Books, ownBooksSql } from "./books"
import { RECOVERY_KEY, registerRecoveryKey } from "./steps"
import { newRecordsSql } from "./steps-records"

/** B's own account and category: ids the seed does not use, so the join merges two sets of books. */
export const B_BOOKS: Books = { account: "bank_b", category: "cat_b" }

/** The records B writes before it joins. */
export const B_IDS: readonly string[] = ["rec_b1", "rec_b2"]

/** Whether a relay reply is a success. */
function isSuccess(status: number): boolean {
	return status >= 200 && status <= 299
}

/**
 * A turn-on whose space request is refused after the keys are on the relay. It fails with no keystore on the
 * phone, and the next turn-on resumes with the same password (`docs/sync-adapter.md`, "Decided where the design
 * was silent": a partial turn-on is resumed). Returns the recovery key the resumed turn-on was shown.
 */
export async function interruptedTurnOn(a: PhoneSetup, world: World): Promise<string> {
	a.proxy.failNext({ method: "POST", path: /^\/v1\/spaces$/, mode: "refuse" })
	const refused = await a.phone.tryRun("turn-on", {
		relayUrl: a.relayUrl,
		token: world.token,
		password: world.password,
	})
	expect(refused).toMatchObject({ ok: false, code: "relay-unreachable" })
	const keys = a.proxy.records().filter((e) => e.method === "PUT" && e.path === "/v1/me/keys")
	expect(keys.some((e) => isSuccess(e.status))).toBe(true)
	expect(existsSync(join(a.phone.dir, "keystore"))).toBe(false)
	const key = await a.phone.turnOn(a.relayUrl, world.token, world.password)
	expect(key).toMatch(RECOVERY_KEY)
	registerRecoveryKey(world, key)
	return key
}

/** B writes its own account, category and records before it joins the account. */
export async function ownRecordsOf(b: PhoneSetup, world: World): Promise<void> {
	await b.phone.sql(`${ownBooksSql(B_BOOKS)}\n${newRecordsSql(world, B_IDS, "Own", B_BOOKS)}`)
}

/**
 * B's first push, whose reply is lost: the relay accepts it, and B reports `relay-unreachable`. B's next run
 * finds the push already there, and ends `idle`.
 */
export async function lostFirstPush(b: PhoneSetup): Promise<void> {
	b.proxy.failNext({ method: "POST", path: /\/push$/, mode: "lose-reply" })
	const lost = await b.phone.sync()
	expect(lost.state).toBe("problem")
	expect(lost.problem).toBe("relay-unreachable")
	const acked = b.proxy
		.records()
		.some(
			(e) =>
				e.fault === "lost-reply" &&
				e.method === "POST" &&
				/\/push$/.test(e.path) &&
				isSuccess(e.status),
		)
	expect(acked).toBe(true)
	const again = await b.phone.sync()
	expect(again.state).toBe("idle")
	expect(again.problem).toBeNull()
	const pushes = b.proxy
		.records()
		.filter((e) => e.method === "POST" && /\/push$/.test(e.path) && isSuccess(e.status))
	expect(pushes).toHaveLength(1)
}
