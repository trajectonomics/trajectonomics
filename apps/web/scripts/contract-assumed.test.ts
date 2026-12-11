// `assumed` against the real traj: the contract reads what a plan written from the template lists (cli ADR-0084),
// and every kind's shape follows what `traj schema "scenario show"` publishes (web AGENTS rule 5).
import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { ASSUMED_KINDS, type AssumedKind, assumedItem, scenarioShow } from "../src/lib/contract"
import { copyDemoLedger } from "./demo-ledger.test-support"
import { runTraj } from "./run-traj"
import { makeScratch, removeScratch } from "./scratch"
import { spawnCapture } from "./spawn"
import { unionWordsAt, wordsAt } from "./vocabulary"

/** The workspace's own openretire binary, built by `turbo run build --filter=@trajectonomics/cli`. */
const BINARY = fileURLToPath(new URL("../../cli/dist/traj", import.meta.url))
/** A fresh ledger takes over a minute to build on a slower runner. */
const SLOW_MS = 180_000

/** Where the `assumed` items are in `openretire schema "scenario show" --json`. */
const ITEMS = "output.properties.scenario.properties.assumed.items"

/** The web shape of one `assumedItem` option, and the kind its literal states. */
function webShape(option: (typeof assumedItem.options)[number]): {
	kind: AssumedKind
	keys: string[]
	status: readonly string[] | undefined
} {
	const shape = option.shape as unknown as Record<
		string,
		{ value?: string; options?: readonly string[] }
	>
	const kind = shape["kind"]?.value
	if (kind === undefined || !(ASSUMED_KINDS as readonly string[]).includes(kind))
		throw new Error(`the contract has an assumed kind traj does not list: ${kind ?? "none"}`)
	return {
		kind: kind as AssumedKind,
		keys: Object.keys(option.shape),
		status: shape["status"]?.options,
	}
}

/** Every kind's web shape, by its kind. */
const WEB_SHAPES = new Map(
	assumedItem.options.map((option) => {
		const { kind, keys, status } = webShape(option)
		return [kind, { keys, status }] as const
	}),
)

/** The node at a dotted path of a parsed schema, or undefined when the path is gone or not an object. */
function nodeAt(schema: unknown, path: string): unknown {
	let node: unknown = schema
	for (const key of path.split(".")) {
		if (typeof node !== "object" || node === null) return undefined
		node = (node as Record<string, unknown>)[key]
	}
	return node
}

/** One `oneOf` branch of the assumed items, as the schema publishes it. */
interface AssumedBranch {
	readonly properties: Record<string, { readonly type?: unknown }>
	readonly required: readonly string[]
	readonly additionalProperties?: unknown
}

/** The branch at `index` of the assumed items' `oneOf`, or a throw naming it. */
function branchAt(schema: unknown, index: number): AssumedBranch {
	const branch = nodeAt(schema, `${ITEMS}.oneOf.${index}`) as AssumedBranch | undefined
	if (branch === undefined || typeof branch !== "object" || branch === null)
		throw new Error(`openretire schema "scenario show" has no assumed branch ${index}`)
	return branch
}

/** The `value` and `hint` types a kind states, and a tax figure's `status` words, against its web shape. */
function expectBranchExtras(schema: unknown, index: number, kind: AssumedKind): void {
	const branch = branchAt(schema, index)
	const web = WEB_SHAPES.get(kind)
	if (web === undefined) throw new Error(`the contract has no assumed kind ${kind}`)
	if (kind === "unlabelled-income" || kind === "unstated-allowance") {
		expect(branch.properties["value"]?.type, kind).toBe("null")
		expect(branch.properties["hint"]?.type, kind).toBe("string")
	}
	if (kind === "tax-figure") {
		expect(branch.properties["hint"]?.type, kind).toBe("null")
		if (web.status === undefined)
			throw new Error("the contract's tax-figure states no status words")
		expect(wordsAt(schema, `${ITEMS}.oneOf.${index}.properties.status.enum`), kind).toEqual([
			...web.status,
		])
	}
}

/** One schema branch's shape against its web shape: the same fields, all required, and no others. */
function expectBranchShape(schema: unknown, index: number, kind: AssumedKind): void {
	const branch = branchAt(schema, index)
	const web = WEB_SHAPES.get(kind)
	if (web === undefined) throw new Error(`the contract has no assumed kind ${kind}`)
	expect(Object.keys(branch.properties), kind).toEqual(web.keys)
	expect(wordsAt(schema, `${ITEMS}.oneOf.${index}.required`), kind).toEqual(web.keys)
	expect(branch.additionalProperties, kind).toBe(false)
	expectBranchExtras(schema, index, kind)
}

describe("what a plan assumes, against the real traj", () => {
	test(
		"a plan written from the template lists the values openretire wrote as template-default",
		async () => {
			const scratch = await makeScratch("traj-web-assumed-")
			try {
				const home = join(scratch, "traj-home")
				await copyDemoLedger({ binary: BINARY, home, scratch })
				const env = { ...process.env, TRAJ_HOME: home, DO_NOT_TRACK: "1" }
				const write = ["scenario", "apply", "fresh", "--template", "--as-of", "2026-10-31"]
				const made = await spawnCapture([BINARY, ...write, "--json"], { env })
				expect(made.code).toBe(0)
				const shown = await runTraj(
					{ binary: BINARY, env },
					["scenario", "show", "fresh", "--decimal", "--json"],
					scenarioShow,
				)
				if (!shown.ok) throw new Error(shown.error.message)
				const listed = shown.data.scenario.assumed ?? []
				expect(listed.map((item) => [item.kind, item.path])).toContainEqual([
					"template-default",
					"economy.inflation",
				])
				for (const item of listed) {
					const web = WEB_SHAPES.get(item.kind)
					if (web === undefined) throw new Error(`the contract has no assumed kind ${item.kind}`)
					expect(Object.keys(item), item.path).toEqual(web.keys)
				}
			} finally {
				await removeScratch(scratch)
			}
		},
		SLOW_MS,
	)

	test('every assumed kind\'s shape follows openretire schema "scenario show" --json', async () => {
		const scratch = await makeScratch("traj-web-assumed-schema-")
		try {
			const captured = await spawnCapture([BINARY, "schema", "scenario show", "--json"], {
				env: { ...process.env, DO_NOT_TRACK: "1", TRAJ_HOME: scratch },
			})
			expect(captured.code).toBe(0)
			const schema: unknown = JSON.parse(captured.stdout)
			expect(unionWordsAt(schema, `${ITEMS}.oneOf`)).toEqual([...ASSUMED_KINDS])
			for (const [index, kind] of ASSUMED_KINDS.entries()) expectBranchShape(schema, index, kind)
		} finally {
			await removeScratch(scratch)
		}
	}, 60_000)
})
