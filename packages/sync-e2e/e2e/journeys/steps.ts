import { expect } from "bun:test"
import type { PhoneSetup } from "../../src/finish"
import { compare } from "../../src/oracle"
import { rows } from "../../src/oracle-read"
import type { SyncStatus } from "../../src/phone-types"
import { randomInt } from "../../src/random"
import type { World } from "../../src/world"
import { booksSql, sqlText } from "./books"

/** The record every journey starts from, which the seed writes. */
export const RECORD_ID = "rec_spend"

/** A recovery key as `sync/core/recovery_key.rs` writes it: 56 Crockford base32 characters in 14 groups of four. */
export const RECOVERY_KEY: RegExp = /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){13}$/

/**
 * A field's clock is milliseconds, then a counter (`apps/openjot/src-tauri/src/sync/clock.rs`). Over a second apart, an
 * edit is later on every phone's clock even on a loaded machine.
 */
const LATER_MS = 1100

/** What the seed wrote: the note and the amount the search must not find outside a phone. */
export type Seeded = { readonly note: string; readonly amount: number }

/** The two phones every journey starts from, and the recovery key A was shown when Sync was turned on. */
export type Pair = {
	readonly a: PhoneSetup
	readonly b: PhoneSetup
	readonly seeded: Seeded
	readonly recoveryKey: string
}

/** A nine-digit amount in minor units, so its minor units are searched as well as its decimal text. */
export function nineDigits(): number {
	return randomInt(100_000_000, 999_999_999)
}

/**
 * Seeds a phone's books, with one record whose note and amount are registered needles. The tag's name
 * is the world's first memo: no journey edits or deletes that tag, so the privacy control can find it
 * in a phone's database at the end of every journey, which the record's note cannot promise.
 */
export async function seedBooks(setup: PhoneSetup, world: World): Promise<Seeded> {
	const tag = world.memo("Trip")
	const note = world.memo("Seeded note for the record")
	const amount = world.amount(nineDigits())
	await setup.phone.sql(booksSql(RECORD_ID, { tag, note, amountSatang: amount }))
	return { note, amount }
}

/** Registers a recovery key's three forms as secret needles: dashed, undashed and lowercase. */
export function registerRecoveryKey(world: World, key: string): void {
	world.secret("recovery key", key)
	world.secret("recovery key without dashes", key.replaceAll("-", ""))
	world.secret("recovery key in lowercase", key.toLowerCase())
}

/** A seeds and turns Sync on, and B joins with the password. Both must then hold the same rows. */
export async function twoPhones(world: World): Promise<Pair> {
	const a = world.phone("a")
	const seeded = await seedBooks(a, world)
	const key = await a.phone.turnOn(a.relayUrl, world.token, world.password)
	expect(key).toMatch(RECOVERY_KEY)
	registerRecoveryKey(world, key)
	expect((await a.phone.sync()).state).toBe("idle")
	const b = world.phone("b")
	await b.phone.addPhone(b.relayUrl, world.token, { password: world.password })
	expectNoProblem(await b.phone.sync(), "B")
	expectSame(a, b)
	return { a, b, seeded, recoveryKey: key }
}

/** Fails when a run ends with a problem, naming the problem's fixed code. */
export function expectNoProblem(status: SyncStatus, who: string): void {
	if (status.state === "problem" || status.problem !== null) {
		throw new Error(`${who} ends its run with a problem: ${status.problem ?? status.state}`)
	}
}

/** A, then B, then A: each run must end without a problem, so each phone ends with the other's changes. */
export async function syncBoth(a: PhoneSetup, b: PhoneSetup): Promise<void> {
	expectNoProblem(await a.phone.sync(), "A")
	expectNoProblem(await b.phone.sync(), "B")
	expectNoProblem(await a.phone.sync(), "A")
}

/** The two phones' databases hold the same rows, and neither holds a held or a review record. */
export function expectSame(a: PhoneSetup, b: PhoneSetup): void {
	const result = compare(a.phone.dbPath, b.phone.dbPath)
	const noneHeld = result.held.every((count) => count === 0)
	const noneForReview = result.review.every((count) => count === 0)
	if (!result.same || !noneHeld || !noneForReview) {
		throw new Error(`${a.name} and ${b.name} do not match:\n${result.report.join("\n")}`)
	}
}

/** One record's note and amount, as a phone holds them. */
export function noteAndAmount(setup: PhoneSetup, id: string): { note: unknown; amount: unknown } {
	const [row] = rows(setup.phone.dbPath, "SELECT note, amount_satang FROM records WHERE id = ?", [
		id,
	])
	return { note: row?.["note"], amount: row?.["amount_satang"] }
}

/** Fails when a phone still holds the record. */
export function expectAbsent(setup: PhoneSetup, id: string): void {
	const found = rows(setup.phone.dbPath, "SELECT id FROM records WHERE id = ?", [id])
	if (found.length > 0) throw new Error(`${setup.name} still holds the record ${id}`)
}

/** A SQL update of one record's note, as the phone's own connection writes it. */
export async function setNote(setup: PhoneSetup, id: string, note: string): Promise<void> {
	await setup.phone.sql(`UPDATE records SET note = ${sqlText(note)} WHERE id = ${sqlText(id)};`)
}

/** A SQL update of one record's amount, in minor units. */
export async function setAmount(setup: PhoneSetup, id: string, amount: number): Promise<void> {
	await setup.phone.sql(`UPDATE records SET amount_satang = ${amount} WHERE id = ${sqlText(id)};`)
}

/** A wait after which the next edit is later than the last one on every clock. */
export async function later(): Promise<void> {
	await Bun.sleep(LATER_MS)
}
