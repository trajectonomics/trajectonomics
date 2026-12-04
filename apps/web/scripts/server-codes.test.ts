import { describe, expect, test } from "bun:test"
import { join, relative } from "node:path"
import { SERVER_CODES } from "../src/lib/edit/failure"
import { allConstants, type Source, scan } from "./server-codes"

/** Codes the CLI prints too, so the Dashboard cannot own them: `isCliError` tells a taken name by its path. */
const SHARED: ReadonlySet<string> = new Set(["internal", "scenario_name_taken", "AMOUNT_OVERFLOW"])

/** One expression the scan cannot read on purpose, why, and how many times its file reads exactly it. */
interface Allowed {
	readonly file: string
	readonly text: string
	/** The occurrences in the file: 1 unless it writes the expression more than once. */
	readonly count?: number
	readonly why: string
}

const NOT_A_CODE: readonly Allowed[] = [
	{
		file: "src/lib/edit/guard.ts",
		text: "code",
		why: "`refusal(status, code, …)` builds `{ status, code, message }`, and each call site states one",
	},
	{
		file: "src/lib/snapshot/chance-params.ts",
		text: "code",
		why: '`fail(code)` builds `{ code, message }`, and each call site is `fail("…")`',
	},
	{
		file: "src/lib/view/health/read-audit.ts",
		text: "code",
		why: "it passes the code a Read already states straight through",
	},
	{
		file: "src/lib/view/net-worth/history.ts",
		text: "read.data.totalsError?.code ?? null",
		why: "it passes the code a Read already states, or null when it states none",
	},
	{
		file: "src/lib/view/net-worth/history.ts",
		text: "read.error.code",
		why: "it passes the code a failed Read already states",
	},
	{
		file: "scripts/serve-edit-answer.ts",
		text: "code",
		why: "`refused(status, code, …)` builds `{ code, … }`, and each call site states one",
	},
	{
		file: "scripts/serve-admit.ts",
		text: "refusal.code",
		why: "it passes the guard's own `Refusal.code` through to `refused`",
	},
	{
		file: "scripts/serve-ledger-gate.ts",
		text: "refusal.code",
		why: "it passes the ledger guard's own `Refusal.code` through to `refused`",
	},
	{
		file: "scripts/serve-session.ts",
		text: "refusal.code",
		why: "it passes the session guard's own `Refusal.code` through to `refused`",
	},
	{
		file: "src/lib/contract/read.ts",
		text: "z.string()",
		why: "the `errorBody` schema reads any code the CLI prints; it writes none",
	},
	{
		file: "src/lib/view/check-in/actuals-refusal.ts",
		text: "z.string()",
		why: "reads the code of each row `openretire tx import` rejects; it writes none",
	},
	{
		file: "src/lib/edit/setup-ages.ts",
		text: "z.ZodIssueCode.custom",
		why: "`issue(ctx, path, message)` builds a custom issue, which is not an error code of the Dashboard",
	},
	{
		file: "src/lib/edit/setup-rules.ts",
		text: "z.ZodIssueCode.custom",
		why: "`issue(ctx, path, message)` builds a custom issue, which is not an error code of the Dashboard",
	},
	{
		file: "src/lib/edit/setup-tax-rules.ts",
		text: "z.ZodIssueCode.custom",
		why: "`issue(ctx, path, message)` builds a custom issue, which is not an error code of the Dashboard",
	},
	{
		file: "scripts/spawn.ts",
		text: "await proc.exited",
		why: "a process's exit status, not an error code",
	},
]

/** The allow-list as a map of `file: text` to its occurrence count, for the scan. */
const ALLOWED: Map<string, number> = new Map(
	NOT_A_CODE.map((one) => [`${one.file}: ${one.text}`, one.count ?? 1]),
)

/** How many times each unreadable expression occurs, so a new occurrence and a stale entry both show. */
function occurrences(hidden: readonly string[]): Map<string, number> {
	const counts = new Map<string, number>()
	for (const key of hidden) counts.set(key, (counts.get(key) ?? 0) + 1)
	return counts
}

/** One fixture source: a file name and the text the scan reads. */
function fixture(file: string, text: string): Source {
	return { file, text }
}

/** Every source file of the Dashboard outside its tests, by its path from `apps/web`. */
async function sources(): Promise<Source[]> {
	const root = join(import.meta.dir, "..")
	const paths = [join(root, "src"), import.meta.dir].flatMap((dir) =>
		[...new Bun.Glob("**/*.{ts,svelte}").scanSync({ cwd: dir })]
			.filter((file) => !/\.test(-support)?\.ts$/.test(file))
			.map((file) => join(dir, file)),
	)
	return Promise.all(
		paths.map(async (path) => ({ file: relative(root, path), text: await Bun.file(path).text() })),
	)
}

describe("the Dashboard's own error codes", () => {
	test("are all in SERVER_CODES, so none is shown as the CLI's text", async () => {
		const all = await sources()
		const { codes } = scan(all)
		const read = new Set(codes)
		expect(allConstants(all).get("CONTRACT_MISMATCH")).toBe("contract_mismatch")
		expect(read.size).toBe(59)
		for (const code of SERVER_CODES) expect(read).toContain(code)
		expect([...read].filter((code) => !SERVER_CODES.has(code) && !SHARED.has(code))).toEqual([])
	})

	test("each `code` is readable once for each occurrence the allow-list states", async () => {
		expect(occurrences(scan(await sources()).hidden)).toEqual(ALLOWED)
	})

	test("counts every occurrence, so a new one fails and a stale entry fails", () => {
		const once: Source = { file: "once.ts", text: "const a = { code }" }
		const twice: Source = { file: "twice.ts", text: "const a = { code }\nconst b = { code }" }
		expect(occurrences(scan([once]).hidden)).toEqual(new Map([["once.ts: code", 1]]))
		expect(occurrences(scan([twice]).hidden)).toEqual(new Map([["twice.ts: code", 2]]))
		// A new occurrence of an allowed expression no longer matches the count its entry states.
		expect(occurrences(scan([twice]).hidden)).not.toEqual(new Map([["twice.ts: code", 1]]))
		// A stale entry states occurrences the scan never found.
		expect(occurrences(scan([once]).hidden)).not.toEqual(new Map([["once.ts: gone", 1]]))
	})

	test("a `let` reassigned in a branch is unreadable, not its first value", () => {
		const source = fixture(
			"let.ts",
			'const x = true\nlet c = "invalid_edit"\nif (x) c = "zz_new"\nconst answer = { code: c }',
		)
		const { codes, hidden } = scan([source])
		expect(hidden).toEqual(["let.ts: c"])
		expect(codes).not.toContain("invalid_edit")
		expect(codes).not.toContain("zz_new")
	})

	test("a parameter that shadows a const of the same name is unreadable", () => {
		const source = fixture(
			"parameter.ts",
			'const c = "shadowed_const"\nfunction pick(c: string) {\n\treturn { code: c }\n}',
		)
		const { codes, hidden } = scan([source])
		expect(hidden).toEqual(["parameter.ts: c"])
		expect(codes).not.toContain("shadowed_const")
	})

	test("the same const name in two files is unreadable in both", () => {
		const { codes, hidden } = scan([
			fixture("one.ts", 'const c = "code_one"\nconst a = { code: c }'),
			fixture("two.ts", 'const c = "code_two"\nconst b = { code: c }'),
		])
		expect(hidden.sort()).toEqual(["one.ts: c", "two.ts: c"])
		expect(codes).not.toContain("code_one")
		expect(codes).not.toContain("code_two")
		// Two declarations that happen to state one value are still ambiguous: either file could change.
		const same = ["same-one.ts", "same-two.ts"].map((file) =>
			fixture(file, 'const d = "held"\nconst x = { code: d }'),
		)
		expect(scan(same).hidden.sort()).toEqual(["same-one.ts: d", "same-two.ts: d"])
	})

	test("a spread in a const map is unreadable, not the property it states", () => {
		const source = fixture(
			"spread.ts",
			'const BASE = { kept: "base_code" }\nconst CODES = { ...BASE, fresh: "stated_code" }\nconst answer = { code: CODES.fresh }',
		)
		const { codes, hidden } = scan([source])
		expect(hidden).toEqual(["spread.ts: CODES.fresh"])
		expect(codes).not.toContain("stated_code")
		expect(codes).not.toContain("base_code")
	})

	test("a plain module-level const is still read", () => {
		const { codes, hidden } = scan([
			fixture("plain.ts", 'const CODE = "plain_code"\nconst answer = { code: CODE }'),
		])
		expect(codes).toEqual(["plain_code"])
		expect(hidden).toEqual([])
	})
})
