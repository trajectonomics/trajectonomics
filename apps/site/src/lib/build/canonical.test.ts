import { describe, expect, it } from "bun:test"
import { ABSOLUTE_CLEAN_URL, localizedUrl } from "../language/languages"
import { checkCanonical } from "./canonical"
import { codes, edited, entryAt, homes } from "./testing/homes"

const HOME = entryAt(0).language

/** The canonical a home names, so a test can point it somewhere else. */
const CANONICAL = /<link rel="canonical"[^>]*>/

describe("the canonical of a Language home", () => {
	it("passes homes that name their own copy as the canonical", () => {
		expect(codes(checkCanonical)).toEqual([])
		expect(checkCanonical(homes())).toEqual([])
	})

	it("fails a home that names no canonical", () => {
		expect(codes(checkCanonical, edited(HOME, CANONICAL, ""))).toEqual(["CANONICAL_MISSING"])
	})

	it("fails a home whose canonical names the other Language's copy", () => {
		expect(
			codes(
				checkCanonical,
				edited(HOME, CANONICAL, `<link rel="canonical" href="${ABSOLUTE_CLEAN_URL}">`),
			),
		).toEqual(["CANONICAL_TARGET"])
	})

	it("fails a home that names two canonicals", () => {
		expect(
			codes(
				checkCanonical,
				edited(
					HOME,
					CANONICAL,
					`<link rel="canonical" href="${localizedUrl("th", "/")}"><link rel="canonical" href="${localizedUrl("th", "/")}">`,
				),
			),
		).toEqual(["CANONICAL_DUPLICATE"])
	})
})
