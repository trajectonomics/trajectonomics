import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

// Loads the built dist/ through both published conditions, in node, from this package's own
// node_modules, and checks that every public export is present and that one known answer holds.
const EXPECTED = [
	"ARK_BYTES",
	"LABELS",
	"MINOR_DIGITS",
	"SUITE_1",
	"WIRE_LIMITS",
	"blindId",
	"canonicalize",
	"checkCause",
	"checkChange",
	"compareClocks",
	"currentKeyOf",
	"decodeRecoveryKey",
	"decryptRecord",
	"encodeRecoveryKey",
	"encryptRecord",
	"entryHash",
	"envelopeInfo",
	"envelopesHash",
	"formatClock",
	"hpkeOpen",
	"hpkeSeal",
	"keyCommit",
	"makeIdentity",
	"mergeRecords",
	"openEnvelope",
	"parseClock",
	"receive",
	"replayLog",
	"sealEnvelope",
	"setField",
	"shapeOf",
	"shouldHold",
	"signEntry",
	"tick",
	"validateAccount",
	"validateLogAppend",
	"validatePull",
	"validatePush",
	"validateTransaction",
	"verifyEntry",
	"verifyKeyBundle",
	"wrapArkWithPassword",
]

const script = `
const assert = require("node:assert")
const expected = ${JSON.stringify(EXPECTED)}
const cjs = require("./dist/index.cjs")
const check = (name, api) => {
	for (const key of expected) assert.ok(key in api, name + " is missing " + key)
	assert.strictEqual(api.canonicalize({ b: 1, a: [true, null] }), '{"a":[true,null],"b":1}', name + " JCS")
	assert.strictEqual(api.SUITE_1, 1, name + " suite byte")
}
check("require", cjs)
import("./dist/index.mjs").then((esm) => {
	check("import", esm)
	console.log("dist ok: " + expected.length + " exports through require and import")
}, (error) => {
	console.error(error)
	process.exit(1)
})
`

function main(): void {
	for (const file of ["dist/index.cjs", "dist/index.mjs", "dist/index.d.cts", "dist/index.d.mts"]) {
		if (!existsSync(join(process.cwd(), file))) {
			throw new Error(`${file} is missing - run \`bun run build\` first`)
		}
	}
	const result = spawnSync("node", ["--input-type=commonjs", "-e", script], {
		cwd: process.cwd(),
		encoding: "utf8",
	})
	if (result.error || result.status !== 0) {
		throw new Error(`dist check failed\n${result.stdout}\n${result.stderr}`)
	}
	process.stdout.write(result.stdout)
}

try {
	main()
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error))
	process.exitCode = 1
}
