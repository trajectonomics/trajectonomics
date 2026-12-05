import { describe, expect, test } from "bun:test"
import { type Source, scan } from "./server-codes"

/**
 * One source holding every way a source writes a code, and every way the scan reads one: a literal through `as const`,
 * `satisfies` and a template, a const, a const map by property and by key, a ternary over lines, a `??`, a named union,
 * and a multi-line `code:` union. The calls with a named code, a call's argument and the shorthand are unreadable.
 */
const FIXTURE: Source = {
	file: "fixture.ts",
	text: `
const NEW_CODE = "fixture_constant"
const Fresh = "fixture_named"
const CODES = { fresh: "fixture_mapped" }
const codes = { fresh: "fixture_lower" }
const held: { busy?: boolean; code?: string } = {}
const b = true
const zzCode: string = zzPick()
const one = { exitCode: 1, code: "fixture_as" as const }
const two = { exitCode: 1, code: "fixture_satisfies" satisfies string }
const three = { code: \`fixture_template\` }
const four = { code: zzPick("fixture_argument") }
const five = { code: CODES["fresh"] }
const six = { code: Fresh }
const seven = { code: codes.fresh }
const eight = {
	code: held?.busy
		? "fixture_wrapped_when"
		: "fixture_wrapped_otherwise",
}
const nine = { code: held.code ?? "fixture_coalesced" }
const ten = { code: NEW_CODE }
const eleven = { exitCode: 1, code }
const twelve = refused(400, NEW_CODE, "A refusal.")
const thirteen = refused(400, zzCode, "A refusal.")
const fourteen = refused(400, b ? "fixture_refused_when" : "fixture_refused_otherwise", "A refusal.")
const fifteen = fail(zzCode)
const sixteen = fail("fixture_failed")
const seventeen = refused(codeOf(400), "fixture_status_call", "A refusal.")
const eighteen = helper.refused(400, "fixture_property", "A refusal.")
const nineteen = this.fail("fixture_this")
type FreshCode = | "fixture_named_union"
type Named = { code: FreshCode }
type Multi = {
	code:
		| "fixture_type_when"
		| "fixture_type_otherwise"
}
`,
}

describe("a source of every form of code", () => {
	test("reads a code in every way a source writes one, and reports the expressions it cannot read", () => {
		const { codes, hidden } = scan([FIXTURE])
		for (const code of [
			"fixture_constant",
			"fixture_named",
			"fixture_mapped",
			"fixture_lower",
			"fixture_as",
			"fixture_satisfies",
			"fixture_template",
			"fixture_wrapped_when",
			"fixture_wrapped_otherwise",
			"fixture_coalesced",
			"fixture_refused_when",
			"fixture_refused_otherwise",
			"fixture_failed",
			"fixture_status_call",
			"fixture_property",
			"fixture_this",
			"fixture_type_when",
			"fixture_type_otherwise",
			"fixture_named_union",
		]) {
			expect(codes).toContain(code)
		}
		expect(hidden.sort()).toEqual(
			[
				'fixture.ts: zzPick("fixture_argument")',
				'fixture.ts: held.code ?? "fixture_coalesced"',
				"fixture.ts: code",
				"fixture.ts: zzCode",
				"fixture.ts: zzCode",
			].sort(),
		)
	})
})
