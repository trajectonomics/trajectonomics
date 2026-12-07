import { causeInvalidCases } from "./cause-cases-invalid"
import { causeValidCases } from "./cause-cases-valid"
import type { VectorFile } from "./helpers"

/** The cause file: the four kinds of log entry a re-sign may name, restores, and the refusals. */
export async function causeFile(): Promise<VectorFile> {
	return {
		note: "checkCause (ADR 0002, decision 4): a push's cause skips the mass-change hold only when it names a log entry the pusher wrote, of kind remove, a demoting set-role, a rotate after a leave, or key-change, concerning the record's previous author; or a restore by an owner or admin at the head. Entries: 0 genesis; 1 admin al; 2 writer bo; 3 reader cam; 4 reader dee; 5 dee promoted to writer (no epoch); 6 bo demoted to reader by al (epoch 2); 7 cam removed (epoch 3); 8 writer zed added by al; 9 zed leaves; 10 al's rotate (epoch 4); 11 al changes bo's keys; 12 owner's rotate (epoch 5).",
		cases: [...(await causeValidCases()), ...(await causeInvalidCases())],
	}
}
