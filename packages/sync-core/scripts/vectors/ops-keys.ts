import {
	blindId,
	canonicalize,
	type JsonValue,
	LABELS,
	type LabelName,
	type PasswordWrap,
	recordKey,
	toHex,
	unwrapArkWithPassword,
	utf8,
} from "../../src/index"
import { deriveArgon2Key } from "../../src/password"
import { openPasswordWrap, wrapArkWithPasswordUnchecked } from "../../src/password-wrap"
import { asJson, bytesOf, type Handler, paramsOf, str, streamOf } from "./helpers"

/** Labels, JCS, blind ids, record keys and the password wrap. */
export const KEY_OPS: Record<string, Handler> = {
	label: (inputs) => {
		const text = LABELS[str(inputs, "name") as LabelName]
		return { text, hex: toHex(utf8(text)) }
	},
	jcs: (inputs) => ({ canonical: canonicalize(inputs["value"] as JsonValue) }),
	"blind-id": (inputs) => ({
		blindIdHex: toHex(blindId(bytesOf(inputs, "indexKey"), str(inputs, "type"), str(inputs, "id"))),
	}),
	"record-key": (inputs) => ({ recordKeyHex: toHex(recordKey(bytesOf(inputs, "spaceKey"))) }),
	"password-kdf": async (inputs) => ({
		keyHex: toHex(
			await deriveArgon2Key({
				password: str(inputs, "password"),
				salt: bytesOf(inputs, "salt"),
				params: paramsOf(inputs),
			}),
		),
	}),
	"password-wrap": async (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const wrap = await wrapArkWithPasswordUnchecked({
			ark: bytesOf(inputs, "ark"),
			password: str(inputs, "password"),
			accountId: str(inputs, "accountId"),
			params: paramsOf(inputs),
			random: stream.random,
		})
		stream.assertUsed()
		return { wrap: asJson(wrap) }
	},
	"password-open": async (inputs) => ({
		arkHex: toHex(
			await openPasswordWrap({
				wrap: inputs["wrap"] as PasswordWrap,
				password: str(inputs, "password"),
				accountId: str(inputs, "accountId"),
				params: paramsOf(inputs),
			}),
		),
	}),
	"password-unwrap": async (inputs) => ({
		arkHex: toHex(
			await unwrapArkWithPassword({
				wrap: inputs["wrap"] as PasswordWrap,
				password: str(inputs, "password"),
				accountId: str(inputs, "accountId"),
			}),
		),
	}),
}
