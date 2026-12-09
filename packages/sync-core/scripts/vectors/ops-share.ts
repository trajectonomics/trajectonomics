import { validateShareRecord } from "../../src/index"
import { asJson, type Handler, str } from "./helpers"

/** A sharing record's values, checked for its type and id (ADR 0010, decision 6). */
export const SHARE_OPS: Record<string, Handler> = {
	"share-record": (inputs) =>
		asJson(validateShareRecord(str(inputs, "type"), str(inputs, "id"), asJson(inputs["values"]))),
}
