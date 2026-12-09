import { authorFile } from "./author-file"
import { basicCases } from "./cases-basic"
import { mainCases } from "./cases-main"
import { mergeFile } from "./cases-merge"
import { negativeFile } from "./cases-negative"
import { recoveryCases } from "./cases-recovery"
import { signatureFiles } from "./cases-signatures"
import { causeFile } from "./cause-file"
import { changeFile } from "./change-file"
import { currenciesFile } from "./currencies-file"
import { deletionFile } from "./deletion-file"
import { linedJson } from "./format"
import { holdFile } from "./hold-file"
import { inviteFile } from "./invite-file"
import { jsonFile } from "./json-file"
import { kitFile } from "./kit-file"
import { ledgerFile } from "./ledger-file"
import { LOG_DEFS } from "./log-defs"
import { logFile } from "./log-file"
import { rotationFile } from "./rotation-file"
import { scenarioFiles } from "./scenario-file"
import { shareFile } from "./share-file"
import { validityFile } from "./validity-file"
import { wireFile } from "./wire-file"

export type { VectorCase, VectorFile } from "./helpers"
export { runCase } from "./ops"

/** The files whose cases are written one per line, so the membership log, cause and wire vectors stay small. */
const LINED = new Set([
	"cause.json",
	"deletion.json",
	"log.json",
	"log-fixtures.json",
	"validity.json",
	"wire.json",
	"ledger.json",
	"merge.json",
	"author.json",
])

async function buildFiles(): Promise<Record<string, object>> {
	const basic = await basicCases()
	const recovery = await recoveryCases()
	const main = await mainCases()
	return {
		...basic.files,
		...recovery.files,
		...main.files,
		...(await signatureFiles()),
		"negative.json": await negativeFile(basic, recovery, main),
		"merge.json": await mergeFile(),
		"ledger.json": await ledgerFile(),
		"hold.json": await holdFile(),
		"json.json": await jsonFile(),
		"currencies.json": currenciesFile(),
		"log-fixtures.json": {
			note: "The named membership logs (ADR 0004): a prefix (from, take) plus its own entries. An entry is signed, null, or {log, at} with an optional patch, deep-merged. Cases name a log with {log: name}.",
			logs: LOG_DEFS,
		},
		"log.json": await logFile(),
		"validity.json": await validityFile(),
		"cause.json": await causeFile(),
		"wire.json": await wireFile(),
		"change.json": await changeFile(),
		"deletion.json": await deletionFile(),
		"invite.json": await inviteFile(),
		"author.json": await authorFile(),
		"kit.json": await kitFile(),
		"rotation.json": await rotationFile(),
		"share-records.json": await shareFile(),
		...(await scenarioFiles()),
	}
}

/** The committed vector files, as the text the generator writes. */
export async function buildVectorFiles(): Promise<Record<string, string>> {
	const files = await buildFiles()
	const out: Record<string, string> = {}
	for (const [name, file] of Object.entries(files)) {
		const text = LINED.has(name) ? linedJson(file) : JSON.stringify(file, null, 2)
		out[name] = `${text}\n`
	}
	return out
}
