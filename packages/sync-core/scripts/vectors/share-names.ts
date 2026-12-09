import { ACCOUNT, type Row, refused } from "./share-fixtures"

/** A card whose name breaks one more part of the name rule (ADR 0010, decision 3). */
const badName = (what: string, name: string, note: string): Row => [
	`card: refuse a name with ${what}`,
	"sync.card",
	ACCOUNT,
	{ name },
	refused(["bad-field", "name"]),
	note,
]

/** The name rule's categories and edges that the other rows leave out. */
export const NAME_ROWS: readonly Row[] = [
	badName("a line separator", "Bo Ana", "Zl is refused."),
	badName("a paragraph separator", "Bo Ana", "Zp is refused."),
	badName("a private-use character", "Bo", "Co is refused."),
	badName("a zero-width space", "Bo​", "U+200B is Cf, so it is refused."),
	badName(
		"a no-break space at its edge",
		" Bo",
		"A name has no white space at either edge, NBSP included.",
	),
	badName("an ideographic space at its edge", "Bo　", "U+3000 is white space at the edge."),
]
