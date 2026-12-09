import { expect } from "bun:test"
import type { PhoneSetup } from "../../src/finish"
import type { World } from "../../src/world"
import type { Journey } from "./journey"
import {
	expectNoProblem,
	expectSame,
	later,
	nineDigits,
	noteAndAmount,
	RECORD_ID,
	setAmount,
	setNote,
	syncBoth,
	twoPhones,
} from "./steps"

/** Offline edits to different fields, and then to the same field, both converge on every phone. */
export const offlineEditsConverge: Journey = {
	name: "offline-edits-converge",
	async run(world) {
		const { a, b } = await twoPhones(world)
		await differentFields(a, b, world)
		await sameField(a, b, world)
	},
}

/** A edits the note and B, offline, edits the amount: both edits survive the merge on both phones. */
async function differentFields(a: PhoneSetup, b: PhoneSetup, world: World): Promise<void> {
	b.proxy.setOffline(true)
	const note = world.memo("Edited on A while B was offline")
	await setNote(a, RECORD_ID, note)
	expectNoProblem(await a.phone.sync(), "A")
	const amount = world.amount(nineDigits())
	await setAmount(b, RECORD_ID, amount)
	const offline = await b.phone.sync()
	expect(offline.state).toBe("problem")
	expect(offline.problem).toBe("relay-unreachable")
	b.proxy.setOffline(false)
	await syncBoth(a, b)
	expect(noteAndAmount(a, RECORD_ID)).toEqual({ note, amount })
	expect(noteAndAmount(b, RECORD_ID)).toEqual({ note, amount })
	expectSame(a, b)
}

/**
 * Both phones offline: A sets the note, then B sets it later. B comes back and pushes first; A comes back and pushes its
 * older edit last. The later edit still wins, field by field (root ADR 0006), so the order of arrival does not decide it.
 */
async function sameField(a: PhoneSetup, b: PhoneSetup, world: World): Promise<void> {
	a.proxy.setOffline(true)
	b.proxy.setOffline(true)
	await setNote(a, RECORD_ID, world.memo("Set on A, the earlier edit"))
	await later()
	const laterNote = world.memo("Set on B, the later edit")
	await setNote(b, RECORD_ID, laterNote)
	expect((await a.phone.sync()).problem).toBe("relay-unreachable")
	expect((await b.phone.sync()).problem).toBe("relay-unreachable")
	b.proxy.setOffline(false)
	expectNoProblem(await b.phone.sync(), "B")
	a.proxy.setOffline(false)
	await syncBoth(a, b)
	expect(noteAndAmount(a, RECORD_ID).note).toBe(laterNote)
	expect(noteAndAmount(b, RECORD_ID).note).toBe(laterNote)
	expectSame(a, b)
}
