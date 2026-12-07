import { basicCases } from "./cases-basic"
import { mainCases } from "./cases-main"
import { mergeFile } from "./cases-merge"
import { negativeFile } from "./cases-negative"
import { recoveryCases } from "./cases-recovery"
import { signatureFiles } from "./cases-signatures"
import { currenciesFile } from "./currencies-file"
import { holdFile } from "./hold-file"
import { ledgerFile } from "./ledger-file"

export type { VectorCase, VectorFile } from "./helpers"
export { runCase } from "./ops"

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
		"currencies.json": currenciesFile(),
	}
}

/** The committed vector files, as the text the generator writes. */
export async function buildVectorFiles(): Promise<Record<string, string>> {
	const files = await buildFiles()
	const out: Record<string, string> = {}
	for (const [name, file] of Object.entries(files)) {
		out[name] = `${JSON.stringify(file, null, 2)}\n`
	}
	return out
}
