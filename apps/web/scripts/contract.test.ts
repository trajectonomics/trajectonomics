import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import {
	accountList,
	baselineRates,
	type ImportResult,
	importResult,
	type ProjectionRun,
	projectionRun,
	type Read,
	snapshot,
} from "../src/lib/contract"
import { type PlannedRead, readsOf } from "../src/lib/snapshot"
import { type DemoRun, runDemo } from "./demo-run"
import { demoSnapshotJson } from "./demo-snapshot"
import { runPlanned } from "./run-planned"
import { runTraj } from "./run-traj"
import { makeScratch, removeScratch } from "./scratch"
import { spawnCapture } from "./spawn"
import { wordsAt } from "./vocabulary"

/** The workspace's own openretire binary, built by `turbo run build --filter=@trajectonomics/cli`. */
const BINARY = fileURLToPath(new URL("../../cli/dist/traj", import.meta.url))
/**
 * A fresh ledger, built and read against the real CLI, takes about 75 s on an idle 4-core machine with
 * the Demo's chance read and Milestones (#264 tracks the slowdown), so the limit leaves room for a
 * slower runner.
 */
const SLOW_MS = 180_000

/** The extra read the contract test makes against the same scratch ledger, before it is removed. */
const REPORTING_ARGV = [
	"projection",
	"run",
	"--scenario=base",
	"--as-of",
	"2026-10-31",
	"--horizon",
	"2053-12-31",
	"--carry-in",
	"-",
	"--breakdown-years",
	"--breakdown-months",
	"all",
	"--year-start",
	"4",
	"--json",
]
const REPORTING_READ: PlannedRead = { argv: REPORTING_ARGV, carryInFor: ["base"] }

/** The extra reads: one Reporting read, and one dry-run `tx import` whose answer the contract parses. */
type DemoExtra = { reporting: Read<ProjectionRun>; imported: Read<ImportResult> }

/** One demo run shared by the tests that need it, so the ledger is built once. */
let demo: Promise<DemoRun<DemoExtra>> | null = null
function demoRun(): Promise<DemoRun<DemoExtra>> {
	demo ??= runDemo(BINARY, async ({ binary, env, records }) => {
		const reporting = await runPlanned({ binary, env }, REPORTING_READ, projectionRun, records)
		const accounts = await runTraj({ binary, env }, ["account", "list", "--json"], accountList)
		if (!accounts.ok) throw new Error(`the accounts read failed: ${accounts.error.message}`)
		const idOf = (name: string): string => {
			const found = accounts.data.accounts.find((account) => account.name === name)
			if (found === undefined) throw new Error(`no account ${name}`)
			return found.id
		}
		const salary = idOf("Salary")
		const csv = `${[
			"date,from,to,amount,memo,external_ref,project",
			`2026-10-31,${salary},${idOf("Bank")},100.00,Recorded in Check in,dashboard:actuals:2026-10:${salary},`,
		].join("\n")}\n`
		const imported = await runTraj(
			{ binary, env },
			["tx", "import", "-", "--dry-run", "--json"],
			importResult,
			csv,
		)
		return { reporting, imported }
	})
	return demo
}

describe("the Snapshot against the real traj", () => {
	test("the workspace openretire binary is built", () => {
		expect(existsSync(BINARY)).toBe(true)
	})

	test(
		"every read of a fresh demo ledger is ok but a refused tax-notes dry run, and the whole document parses",
		async () => {
			const run = await demoRun()
			if (!run.ok) throw new Error(`the demo did not run: ${run.message}`)
			const failed = readsOf(run.snapshot).filter((read) => !read.ok)
			// `base` gained an income Flow without a tax label after its Levy was written, so the CLI refuses
			// `--from-stored`; the read keeps the refusal, and the tax page shows no note for it.
			const notes = failed.filter((read) => read.argv[0] === "scenario" && read.argv[1] === "tax")
			expect(notes).toHaveLength(1)
			if (notes[0]?.ok === false) expect(notes[0].error.code).toBe("invalid_input")
			expect(failed.filter((read) => !notes.includes(read))).toEqual([])
			expect(snapshot.safeParse(run.snapshot).success).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"the baseline rates read parses with its contract and states rows from the demo ledger",
		async () => {
			const run = await demoRun()
			if (!run.ok) throw new Error(`the demo did not run: ${run.message}`)
			const rates = run.snapshot.reads.rates
			expect(rates?.ok).toBe(true)
			if (rates?.ok) {
				expect(baselineRates.parse(rates.data)).toEqual(rates.data)
				expect(rates.data.rows.length).toBeGreaterThan(0)
			}
		},
		SLOW_MS,
	)

	test(
		"the Thai Levy fills taxYears, so the projection and the fi read carry tax",
		async () => {
			const run = await demoRun()
			if (!run.ok) throw new Error(`the demo did not run: ${run.message}`)
			const base = run.snapshot.reads.projections["base"]
			expect(base?.ok).toBe(true)
			if (base?.ok) expect(base.data.taxYears.length).toBeGreaterThan(0)
		},
		SLOW_MS,
	)

	test(
		"each plan's monthly read states a net worth row for each month after the As-of (web ADR 0033)",
		async () => {
			const run = await demoRun()
			if (!run.ok) throw new Error(`the demo did not run: ${run.message}`)
			for (const name of ["base", "retire-early"]) {
				const read = run.snapshot.reads.monthly[name]
				expect(read?.ok, name).toBe(true)
				if (read?.ok !== true) continue
				const monthly = read.data.tables.find((table) => table.name === "monthly")
				if (monthly?.name !== "monthly") throw new Error(`${name} states no monthly table`)
				expect(monthly.rows.length, name).toBeGreaterThan(0)
				expect(monthly.rows[0]?.date, name).toBe("2026-10-31")
			}
		},
		SLOW_MS,
	)

	test("the generated Demo snapshot parses with the Snapshot schema", async () => {
		const demo = await demoSnapshotJson()
		expect(snapshot.safeParse(demo).success).toBe(true)
	})

	test(
		"a real --breakdown-years --breakdown-months all --year-start 4 answer parses with the contract",
		async () => {
			const run = await demoRun()
			if (!run.ok || run.extra === undefined) throw new Error("the demo made no extra read")
			const read = run.extra.reporting
			expect(read?.argv).toEqual(REPORTING_ARGV)
			if (read?.ok !== true) {
				throw new Error(
					`the Reporting read failed: ${read?.ok === false ? read.error.message : "no read"}`,
				)
			}
			expect(read.data.yearStart).toBe(4)
			const names = read.data.tables.map((table) => table.name)
			expect(names).toContain("cashflowMonths")
			expect(names).toContain("cashflowMonthTotals")
			const months = read.data.tables.find((table) => table.name === "cashflowMonths")
			expect(months?.name === "cashflowMonths" && months.rows.length).toBeGreaterThan(12)
		},
		SLOW_MS,
	)

	test(
		"a real tx import --dry-run answer parses with the importResult contract",
		async () => {
			const run = await demoRun()
			if (!run.ok || run.extra === undefined) throw new Error("the demo made no extra read")
			const read = run.extra.imported
			if (!read.ok) throw new Error(`the import failed: ${read.error.message}`)
			expect(importResult.parse(read.data)).toEqual(read.data)
			expect(read.data.dryRun).toBe(true)
			expect(read.data.file).toBe("-")
			expect(read.data.counts).toEqual({ added: 1, duplicate: 0, rejected: 0 })
			expect(read.data.rows[0]?.line).toBe(2)
			expect(read.data.rows[0]?.status).toBe("added")
			expect(read.data.rows[0]?.transaction.id).toBeNull()
		},
		SLOW_MS,
	)

	test("the importResult contract follows openretire schema tx import --json", async () => {
		const scratch = await makeScratch("traj-web-import-schema-")
		try {
			const captured = await spawnCapture([BINARY, "schema", "tx", "import", "--json"], {
				env: { ...process.env, DO_NOT_TRACK: "1", TRAJ_HOME: scratch },
			})
			expect(captured.code).toBe(0)
			const schema: unknown = JSON.parse(captured.stdout)
			const result = "output.anyOf.1"
			expect(wordsAt(schema, `${result}.required`)).toEqual(["dryRun", "file", "rows", "counts"])
			expect(wordsAt(schema, `${result}.properties.rows.items.properties.status.enum`)).toEqual(
				importResult.shape.rows.element.shape.status.options,
			)
			expect(wordsAt(schema, `${result}.properties.counts.required`)).toEqual([
				"added",
				"duplicate",
				"rejected",
			])
		} finally {
			await removeScratch(scratch)
		}
	}, 60_000)
})
