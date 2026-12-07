import { pull, run } from "./hold-runs"
import { casesOf } from "./ops"

/** Who is held: authors sorted, zero held records, mixed causes, and the refusals. */
export async function holdAuthorsCases() {
	return casesOf([
		[
			"the held authors come back sorted by name",
			"should-hold",
			pull(1_000, [run("zoe", "delete", 501), run("ana", "delete", 501), run("ben", "delete", 3)]),
			"zoe and ana are over 500; ben is not. The output is sorted, so every device lists them the same way.",
		],
		[
			"an author that is not text is refused, not thrown",
			"should-hold",
			pull(1_000, [{ ...run("zoe", "delete", 501), author: 7 }, run("zoe", "delete", 501)]),
			"Held authors are sorted by name, and a name that is not text has no UTF-8 form to sort by: invalid-input.",
		],
		[
			"a non-text author is refused even when it is the only held author",
			"should-hold",
			pull(1_000, [{ ...run("zoe", "delete", 501), author: 7 }]),
			"zoe's author is text; the 7 is not, and a held author with no text form is invalid-input.",
		],
		[
			"a non-text author is refused even when no author is held",
			"should-hold",
			pull(1_000, [{ ...run("ben", "delete", 3), author: 7 }]),
			"ben's 3 deletes are 0.3% of 1,000, so nothing is held, yet the author 7 still has no text form: invalid-input.",
		],
		[
			"with no records held, one delete is more than 20% of zero, so it is held",
			"should-hold",
			pull(0, [run("x", "delete", 1)]),
			"1 * 5 = 5 is more than 0.",
		],
		[
			"caused changes do not count toward the 20%, but uncaused ones do",
			"should-hold",
			pull(100, [run("admin", "delete", 400, 12), run("admin", "change", 20)]),
			"The 400 caused changes are exempt. The 20 uncaused ones are exactly 20% of 100, so nothing is held. Counting all 420 would have held the author.",
		],
		[
			"a change kind that is not create, change or delete is refused, so it cannot slip past the hold",
			"should-hold",
			pull(100, [run("x", "update", 1)]),
			"An unknown kind is invalid-input rather than being treated as exempt.",
		],
		[
			"a negative held count is refused",
			"should-hold",
			pull(-1, []),
			"A held count below zero is not a count of records, so it is invalid-input.",
		],
	])
}
