import type { JsonValue } from "../../src/index"
import { type Incoming, shouldHold } from "../../src/index"
import type { Handler, Inputs } from "./helpers"

/** A run of `count` identical changes, so a vector of 501 deletes stays one line. */
type Run = {
	readonly author: string
	readonly kind: Incoming["kind"]
	readonly count: number
	readonly cause?: JsonValue
}

function expand(runs: Run[]): Incoming[] {
	return runs.flatMap((run) =>
		Array.from({ length: run.count }, () => ({
			author: run.author,
			kind: run.kind,
			...(run.cause === undefined ? {} : { cause: run.cause as number | "restore" }),
		})),
	)
}

/** The mass-change hold (ADR 0002, decision 4), over runs of changes. */
export const HOLD_OPS: Record<string, Handler> = {
	"should-hold": (inputs: Inputs) => ({
		authors: shouldHold({
			heldRecordCount: inputs["heldRecordCount"] as number,
			firstPull: inputs["firstPull"] as boolean,
			incoming: expand(inputs["runs"] as Run[]),
		}),
	}),
}
