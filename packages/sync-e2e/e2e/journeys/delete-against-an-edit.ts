import { expect } from "bun:test"
import type { PhoneSetup } from "../../src/finish"
import type { World } from "../../src/world"
import { recordSql } from "./books"
import type { Journey } from "./journey"
import {
	expectAbsent,
	expectNoProblem,
	expectSame,
	nineDigits,
	RECORD_ID,
	setNote,
	syncBoth,
	twoPhones,
} from "./steps"

const SECOND_ID = "rec_second"

/** A delete and an edit to another field of the same record, in either order, never bring it back (root ADR 0006). */
export const deleteAgainstAnEdit: Journey = {
	name: "delete-against-an-edit",
	async run(world) {
		const { a, b } = await twoPhones(world)
		await deleteThenEdit(a, b, world)
		await editThenDelete(a, b, world)
	},
}

/** A deletes the seeded record and syncs; B, offline, edits its note; B comes back and both converge. */
async function deleteThenEdit(a: PhoneSetup, b: PhoneSetup, world: World): Promise<void> {
	await a.phone.deleteRecord(RECORD_ID)
	expectNoProblem(await a.phone.sync(), "A")
	b.proxy.setOffline(true)
	await setNote(b, RECORD_ID, world.memo("Edited on B after A deleted the record"))
	expect((await b.phone.sync()).problem).toBe("relay-unreachable")
	b.proxy.setOffline(false)
	await syncBoth(a, b)
	expectAbsent(a, RECORD_ID)
	expectAbsent(b, RECORD_ID)
	expectSame(a, b)
}

/** A second record both phones hold: B, offline, edits it first; A deletes it and syncs; B comes back. */
async function editThenDelete(a: PhoneSetup, b: PhoneSetup, world: World): Promise<void> {
	const note = world.memo("A second record, held by both phones")
	await a.phone.sql(recordSql(SECOND_ID, note, world.amount(nineDigits())))
	expectNoProblem(await a.phone.sync(), "A")
	expectNoProblem(await b.phone.sync(), "B")
	b.proxy.setOffline(true)
	await setNote(b, SECOND_ID, world.memo("Edited on B, first, while offline"))
	expect((await b.phone.sync()).problem).toBe("relay-unreachable")
	await a.phone.deleteRecord(SECOND_ID)
	expectNoProblem(await a.phone.sync(), "A")
	b.proxy.setOffline(false)
	await syncBoth(a, b)
	expectAbsent(a, SECOND_ID)
	expectAbsent(b, SECOND_ID)
	expectSame(a, b)
}
