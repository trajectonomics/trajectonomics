import type { CliSetup } from "./cli"
import { proxyHaystacks } from "./haystacks"
import { filesUnder, type Haystack, type Needle } from "./privacy"

/** Skips the data needles: memos and amounts, which the CLI's own ledger holds by design. Secrets still fail. */
const skipData = (needle: Needle): boolean => needle.kind === "data"

/**
 * Everything a CLI device can hold bytes in, for the privacy search. The ledger database and its
 * daily copies hold the synced data in plain form, so they skip the data needles only: the password,
 * the token and a recovery key must still be absent there. `sync/keys.json` stores the relay token
 * by design (cli ADR-0095 §2), so it skips only that needle. Every other file under `TRAJ_HOME`, and
 * everything under the device's `HOME`, must hold no needle at all. Stdout may carry the device's own
 * data back to the journey, so it skips data needles; stderr must carry nothing. The proxy exchanges
 * are searched whole, as for a phone.
 */
export function cliHaystacks(setup: CliSetup, token: string): Haystack[] {
	/** The needle `keys.json` may hold: the relay token itself, matched by its kind and its exact text. */
	const tokenSkip = (needle: Needle): boolean => needle.kind === "secret" && needle.text === token
	const prefix = `cli ${setup.name} trajhome `
	const trajFiles = filesUnder(setup.cli.trajHome, prefix).map((file) => {
		const rel = file.label.slice(prefix.length)
		if (rel === "sync/keys.json") return { ...file, skips: tokenSkip }
		if (isLedgerFile(rel)) return { ...file, skips: skipData }
		return file
	})
	return [
		...trajFiles,
		...filesUnder(setup.cli.home, `cli ${setup.name} home `),
		{
			label: `cli ${setup.name} stdout`,
			bytes: Buffer.from(setup.cli.stdout()),
			skips: skipData,
		},
		{ label: `cli ${setup.name} stderr`, bytes: Buffer.from(setup.cli.stderr()) },
		...proxyHaystacks(setup.name, setup.proxy),
	]
}

/** The ledger database, its WAL sidecars, and the daily copies under `sync/copies/`. */
function isLedgerFile(rel: string): boolean {
	return rel === "traj.db" || rel.startsWith("traj.db-") || rel.startsWith("sync/copies/")
}
