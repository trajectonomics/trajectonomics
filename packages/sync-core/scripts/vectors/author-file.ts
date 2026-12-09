import { genesisEntry } from "./author-base"
import { authorRow, type Row } from "./author-check"
import { rowsOne } from "./author-rows-1"
import { rowsTwo } from "./author-rows-2"
import { rowsThree } from "./author-rows-3"
import { rowsFour } from "./author-rows-4"
import { rowsFive } from "./author-rows-5"
import { add, grow, leave } from "./author-steps"
import type { VectorCase, VectorFile } from "./helpers"

/** The author file: the membership entries a member writes, drawn and checked against the log's rules. */
export async function authorFile(): Promise<VectorFile> {
	const genesis = await genesisEntry()
	const team = await grow(
		[genesis],
		[
			add("ana", "ben", "admin", "all"),
			add("ben", "bo", "writer", "all"),
			add("ana", "cy", "reader", "from-now"),
			add("ben", "dee", "writer", "all"),
			add("ana", "ed", "writer", "from-now"),
		],
	)
	const teamLeft = await grow(team, [leave("bo")])
	const cases: Row[] = [
		...rowsOne(team),
		...rowsTwo(team),
		...rowsThree(team, teamLeft),
		...rowsFour(team),
		...rowsFive(team),
	]
	const rows: VectorCase[] = []
	for (const row of cases) rows.push(await authorRow(row))
	return {
		note: "Membership entries that a member writes (ADR 0010, decision 5). Each case names a log by its entries, the author and its key, the kind and body, the epochs the author holds, and the random bytes its entry draws in the order decision 5 fixes. A written entry gives its JSON and envelopes; a refused one gives the problem.",
		cases: rows,
	}
}
