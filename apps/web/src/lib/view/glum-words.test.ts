import { describe, expect, test } from "bun:test"
import { problemsOf } from "../../routes/words.test-support"
import { ESTIMATE_NOTE, ORDER_NOTE, SSF_WORDS, STOP_WORDS } from "./allowances/words"
import { bindingSentence, type UnreachableBinding } from "./fi/binding"
import { REFERENCE } from "./fi/fixtures.test-support"
import { referenceOf } from "./fi/reference"

const BINDINGS: readonly UnreachableBinding[] = [
	"noCandidateMonth",
	"shortfallBeforeStop",
	"undrawableMoney",
	"insufficientMoney",
	"minimumBuffer",
]

/** Every word of the FI reference, its money labels included. */
function referenceWords(): string[] {
	const reference = referenceOf(REFERENCE)
	const words = Object.values(reference).filter(
		(value): value is string => typeof value === "string",
	)
	return [...words, ...reference.amounts.map((amount) => amount.label)]
}

/** The sentences the Demo never shows, each one the guard holds to the same rules as a page. */
const SENTENCES: readonly string[] = [
	...BINDINGS.map(bindingSentence),
	...referenceWords(),
	...Object.values(STOP_WORDS),
	SSF_WORDS,
	ESTIMATE_NOTE,
	ORDER_NOTE,
]

describe("the glum words the Demo never shows", () => {
	test("every binding sentence passes the word guard", () => {
		for (const binding of BINDINGS) {
			const sentence = bindingSentence(binding)
			expect(problemsOf(`<p>${sentence}</p>`), binding).toEqual([])
		}
	})

	test("the buffer sentence names the one lever left, a smaller buffer", () => {
		expect(bindingSentence("minimumBuffer")).toContain("A smaller buffer is the next thing to try.")
	})

	test("every sentence, with its words to try, stays free of glum words", () => {
		for (const sentence of SENTENCES) {
			expect(problemsOf(`<p>${sentence}</p>`), sentence).toEqual([])
		}
	})
})
