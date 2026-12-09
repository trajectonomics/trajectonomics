import { expect } from "bun:test"
import type { SyncStatus } from "../../src/phone-types"
import type { World } from "../../src/world"
import { expectNoProblem, type Pair, syncBoth, twoPhones } from "./steps"
import { accountIdOf, newRecordsSql, recordIdsOf } from "./steps-records"

/**
 * Sixty records A adds on top of the seed. B holds 181 synced records besides them (117 accounts, 31 tags and 32 payee
 * rules from the app's own rows, and the seed's transaction), and a hold needs one author's deletes above a fifth of
 * what B holds (`exceeds` in `core/hold.rs`). Sixty-one deletes against 241 held is above that line; twenty-one is not.
 */
const ADDED = Array.from(
	{ length: 60 },
	(_, index) => `rec_mass_${String(index + 1).padStart(2, "0")}`,
)

/** What the mass delete leaves: the pair, every id A deleted, and the status B's pull of the deletes ends with. */
export type Massed = Pair & { readonly deleted: readonly string[]; readonly held: SyncStatus }

/**
 * A adds twenty records and syncs, then deletes every record it holds and syncs. B's pull of those deletes is
 * held: they are more than a fifth of what B holds, from one author (root ADR 0002, decision 4). B still holds
 * every record when it is held.
 */
export async function massDeleteHeldOnB(world: World): Promise<Massed> {
	const pair = await twoPhones(world)
	const { a, b } = pair
	await a.phone.sql(newRecordsSql(world, ADDED, "Mass"))
	await syncBoth(a, b)
	const deleted = recordIdsOf(a)
	for (const id of deleted) await a.phone.deleteRecord(id)
	expectNoProblem(await a.phone.sync(), "A")
	const held = await b.phone.sync()
	expect(held.state).toBe("held")
	expect(held.problem).toBeNull()
	expect(held.held).toEqual([
		{ author: accountIdOf(a), count: deleted.length, deleted: deleted.length },
	])
	expect(recordIdsOf(b)).toEqual(deleted)
	return { ...pair, deleted, held }
}
