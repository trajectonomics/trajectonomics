import { readJson } from "../../src/index"
import { asJson, type Handler, str } from "./helpers"

/** The one JSON reading rule (ADR 0011, decision 1): a text in, the value it reads as out, or its refusal. */
export const JSON_OPS: Record<string, Handler> = {
	"json-read": (inputs) => asJson({ value: readJson(str(inputs, "text")) }),
}
