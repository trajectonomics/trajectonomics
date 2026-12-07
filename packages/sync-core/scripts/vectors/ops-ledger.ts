import type { AccountIndex, JsonObject, Leg } from "../../src/index"
import { shapeOf, validateAccount, validateTransaction } from "../../src/index"
import type { Handler, Inputs } from "./helpers"

const accountsOf = (inputs: Inputs): AccountIndex | undefined =>
	inputs["accounts"] === undefined ? undefined : (inputs["accounts"] as AccountIndex)

/** The shared ledger's rules: transaction and account validation, and the shape of a transaction. */
export const LEDGER_OPS: Record<string, Handler> = {
	"ledger-transaction": (inputs) =>
		validateTransaction(
			inputs["values"] as JsonObject,
			accountsOf(inputs),
		) as unknown as JsonObject,
	"ledger-account": (inputs) =>
		validateAccount(inputs["values"] as JsonObject) as unknown as JsonObject,
	"ledger-shape": (inputs) => ({
		shape: shapeOf(inputs["legs"] as Leg[], accountsOf(inputs) ?? {}),
	}),
}
