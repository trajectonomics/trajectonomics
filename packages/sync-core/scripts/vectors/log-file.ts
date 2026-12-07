import { invalidLogCases } from "./cases-log-invalid"
import { rememberedLogCases } from "./cases-log-remembered"
import { validLogCases } from "./cases-log-valid"
import { vouchLogCases } from "./cases-log-vouch"
import type { VectorFile } from "./helpers"

/** The membership log file: the valid log's trace, replays against a remembered head, and one invalid case per rule. */
export async function logFile(): Promise<VectorFile> {
	return {
		note: "The membership log (ADR 0004, decisions 2 and 3). Entries are signed over the log label and their JCS, and chain by prev_hash. A case's entries are {log: name} from log-fixtures.json. A state is a summary: head, epoch, owner, members and rotationPending.",
		cases: [
			...(await validLogCases()),
			...(await rememberedLogCases()),
			...(await invalidLogCases()),
			...(await vouchLogCases()),
		],
	}
}
