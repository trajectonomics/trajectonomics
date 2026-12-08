import { describe, expect, test } from "bun:test"
import { canon } from "./canon"
import { classify } from "./classify"
import { decodeStrict, encodeAs } from "./codec"
import { parseOnly, readConfig } from "./config"
import { changedPaths } from "./diff"
import { judge } from "./judge"
import { mutate } from "./mutate"
import { matchesPattern, normalize, pathOf } from "./paths"
import { mutantSeedText, rngFor } from "./prng"
import { sitesOf } from "./sites"
import { parseKind, type Spec } from "./spec"
import type { Target } from "./target"

const spec: Spec = {
	json: [""],
	leaves: { "items[*].id": "hex16", "items[*].tag": "b64u16", "items[*].cause": "cause" },
	unordered: ["tags"],
	bound: ["items[*].tag"],
	free: ["meta"],
}

const input = {
	items: [{ id: "00112233445566778899aabbccddeeff", tag: "AAECAwQFBgcICQoLDA0ODw" }],
	tags: ["b", "a"],
	meta: { note: "x" },
}

describe("prng", () => {
	test("the same seed text gives the same stream, and another index a different one", () => {
		const first = rngFor(mutantSeedText("s", "t", "c", 0))
		const again = rngFor(mutantSeedText("s", "t", "c", 0))
		const other = rngFor(mutantSeedText("s", "t", "c", 1))
		const draw = (rng: ReturnType<typeof rngFor>) => [rng.int(1000), rng.int(1000), rng.int(1000)]
		expect(draw(first)).toEqual(draw(again))
		expect(draw(rngFor(mutantSeedText("s", "t", "c", 0)))).not.toEqual(draw(other))
	})

	test("the seed text names the run, target, case and index, one per line", () => {
		expect(mutantSeedText("S", "wire-push", "a case", 7)).toBe("S\nwire-push\na case\n7")
	})
})

describe("paths", () => {
	test("paths are written with dots and [n], and normalised to [*]", () => {
		expect(pathOf(["items", 2, "id"])).toBe("items[2].id")
		expect(normalize("items[2].id")).toBe("items[*].id")
		expect(pathOf([])).toBe("")
	})

	test("a pattern matches itself and what lies below it, never a sibling that shares a prefix", () => {
		expect(matchesPattern("items[*].id", "items[*].id", false)).toBe(true)
		expect(matchesPattern("items[*].id.x", "items[*].id", false)).toBe(true)
		expect(matchesPattern("items[*].identity", "items[*].id", false)).toBe(false)
		expect(matchesPattern("anything", "", false)).toBe(true)
	})
})

describe("codecs", () => {
	test("hex is strict lowercase, and base64url is the one canonical spelling", () => {
		expect(decodeStrict("00ff", "hex")).toEqual(Uint8Array.of(0, 255))
		expect(decodeStrict("00FF", "hex")).toBeUndefined()
		expect(decodeStrict("AAE", "b64u")).toEqual(Uint8Array.of(0, 1))
		expect(decodeStrict("AAF", "b64u")).toBeUndefined()
		expect(encodeAs(Uint8Array.of(0, 255), "b64u")).toBe("AP8")
	})

	test("kind tokens parse to a base, a fixed length and a sealed flag", () => {
		expect(parseKind("b64u113 sealed")).toEqual({ base: "b64u", fixed: 113, sealed: true })
		expect(parseKind("int")).toEqual({ base: "int", sealed: false })
		expect(() => parseKind("float")).toThrow()
	})
})

describe("the config", () => {
	test("an only-selector names a target, a case, or one mutant of a case", () => {
		expect(parseOnly("wire-push")).toEqual({ target: "wire-push" })
		expect(parseOnly("wire-push/a case")).toEqual({ target: "wire-push", caseName: "a case" })
		expect(parseOnly("wire-push/a case/12")).toEqual({
			target: "wire-push",
			caseName: "a case",
			index: 12,
		})
	})

	test("defaults are deterministic, and a non-positive scale is refused", () => {
		const config = readConfig({})
		expect(config.seed).toBe("sync-fuzz-1")
		expect(config.scale).toBe(1)
		expect(config.callMs).toBe(2000)
		expect(() => readConfig({ SYNC_FUZZ_SCALE: "0" })).toThrow()
	})
})

describe("canon", () => {
	test("keys sort, undefined is dropped, and a value nested 5000 deep is compared, not overflowed", () => {
		expect(canon({ b: 1, a: [undefined, "x"], c: -0 })).toBe('{"a":[undefined,"x"],"b":1,"c":-0}')
		let deep: unknown = 1
		for (let i = 0; i < 5000; i++) deep = [deep]
		expect(canon(deep)).toBe(`${"[".repeat(5000)}1${"]".repeat(5000)}`)
	})
})

describe("the diff", () => {
	test("reordered keys and a swapped unordered array are no change", () => {
		const reordered = { meta: { note: "x" }, tags: ["a", "b"], items: input.items }
		expect(changedPaths(input, reordered, spec)).toEqual([])
	})

	test("a changed leaf, a removed key and an element change are each a path", () => {
		const changed = { ...input, meta: { note: "y" } }
		expect(changedPaths(input, changed, spec).map((c) => c.norm)).toEqual(["meta.note"])
		const removed = { items: input.items, tags: input.tags }
		expect(changedPaths(input, removed, spec)).toEqual([
			{ norm: "meta", before: input.meta, after: undefined },
		])
	})
})

describe("the classifier", () => {
	test("no change is equivalent; a broken fixed length is fixed", () => {
		expect(classify([], spec)).toBe("equivalent")
		const truncated = { ...input, items: [{ ...input.items[0], id: "00112233" }] }
		expect(classify(changedPaths(input, truncated, spec), spec)).toBe("fixed")
	})

	test("a bound change is bound, a change under free only is free, anything else is other", () => {
		const otherTag = encodeAs(
			Uint8Array.from({ length: 16 }, (_, i) => 15 - i),
			"b64u",
		)
		const bound = { ...input, items: [{ ...input.items[0], tag: otherTag }] }
		expect(classify(changedPaths(input, bound, spec), spec)).toBe("bound")
		const free = { ...input, meta: { note: "z" } }
		expect(classify(changedPaths(input, free, spec), spec)).toBe("free")
		const other = { ...input, tags: ["c", "a"] }
		expect(classify(changedPaths(input, other, spec), spec)).toBe("other")
	})

	test("a hex leaf whose only change is the case of its digits is other, not bound", () => {
		const upper = {
			...input,
			items: [{ ...input.items[0], id: "00112233445566778899AABBCCDDEEFF" }],
		}
		expect(classify(changedPaths(input, upper, spec), spec)).toBe("other")
	})
})

describe("the mutator", () => {
	test("a mutant is reproducible from its seed and never changes the original", () => {
		const sites = sitesOf(input, spec)
		const before = canon(input)
		const first = mutate(input, sites, rngFor("reproduce me"))
		const again = mutate(input, sites, rngFor("reproduce me"))
		expect(canon(first.input)).toBe(canon(again.input))
		expect(first.ops).toEqual(again.ops)
		expect(canon(input)).toBe(before)
	})

	test("the mutator leaves trusted inputs alone", () => {
		const sites = sitesOf({ secret: "keep", items: input.items }, { leaves: {}, params: ["items"] })
		for (let i = 0; i < 50; i++) {
			const mutant = mutate({ secret: "keep", items: input.items }, sites, rngFor(`t${i}`))
			expect((mutant.input as { secret: string }).secret).toBe("keep")
		}
	})
})

describe("the judge", () => {
	const target: Target = {
		name: "t",
		op: "t",
		spec,
		candidates: () => [],
		refused: (answer) => answer["valid"] === false,
		neverThrows: true,
	}

	test("an untyped throw fails the typed oracle, and a slow call fails the slow oracle", () => {
		const thrown = judge(target, "other", "{}", { thrown: new TypeError("x"), ms: 1 }, {}, 2000)
		expect(thrown?.oracle).toBe("typed")
		const slow = judge(target, "other", "{}", { answer: {}, ms: 3000 }, {}, 2000)
		expect(slow?.oracle).toBe("slow")
	})

	test("an equivalent mutant must answer as the original does", () => {
		const original = canon({ valid: true })
		const same = judge(target, "equivalent", original, { answer: { valid: true }, ms: 1 }, {}, 2000)
		expect(same).toBeUndefined()
		const differs = judge(
			target,
			"equivalent",
			original,
			{ answer: { valid: false }, ms: 1 },
			{},
			2000,
		)
		expect(differs?.oracle).toBe("equal")
	})
})
