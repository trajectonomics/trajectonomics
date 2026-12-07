import { invalidLogCases } from "./cases-log-invalid"
import { validLogCases } from "./cases-log-valid"
import type { VectorFile } from "./helpers"

/** The membership log file: the valid log's state after each entry, then one invalid case per problem code. */
export async function logFile(): Promise<VectorFile> {
	return {
		note: "The membership log (ADR 0004, decisions 2 and 3). Each entry is signed by its author's Ed25519 key over the log label and the JCS of the entry without its signature, and chains to the one before by prev_hash (the SHA-256 of that entry's JCS and signature bytes). Bytes are lowercase hex. A log-trace gives the state after each prefix of the entries; a log-replay gives the state a valid log leaves, or the first entry that breaks it, at its n, with a stable problem code. Every key here derives from a fixed label, so each signature is reproducible.",
		cases: [...(await validLogCases()), ...(await invalidLogCases())],
	}
}
