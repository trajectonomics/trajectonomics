import { SyncError, validateShareRecord } from "../../src/index"
import { asJson, type Handler, text } from "./helpers"

/** A sharing record's values, checked for its type and id (ADR 0010, decision 6). */
export const SHARE_OPS: Record<string, Handler> = {
	"share-record": (inputs) => {
		const type = text(inputs, "type")
		const id = text(inputs, "id")
		if (inputs["values"] === undefined)
			throw new SyncError("invalid-input", 'input "values" must be present')
		return asJson(validateShareRecord(type, id, asJson(inputs["values"])))
	},
}
