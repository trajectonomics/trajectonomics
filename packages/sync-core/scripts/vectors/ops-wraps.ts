import {
	decodeRecoveryKey,
	type EmergencyWrap,
	encodeRecoveryKey,
	type RecoveryWrap,
	toHex,
	unwrapArkWithEmergencyKit,
	unwrapArkWithRecoveryKey,
	wrapArkWithEmergencyKit,
	wrapArkWithRecoveryKey,
} from "../../src/index"
import { asJson, bytesOf, type Handler, str, streamOf } from "./helpers"

/** Recovery keys, the recovery and emergency wraps, and the signed key bundle. */
export const WRAP_OPS: Record<string, Handler> = {
	"recovery-key-encode": (inputs) => ({ text: encodeRecoveryKey(bytesOf(inputs, "keyHex")) }),
	"recovery-key-decode": (inputs) => ({ keyHex: toHex(decodeRecoveryKey(str(inputs, "text"))) }),
	"recovery-wrap": (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const wrap = wrapArkWithRecoveryKey({
			ark: bytesOf(inputs, "ark"),
			recoveryKey: bytesOf(inputs, "recoveryKey"),
			random: stream.random,
		})
		stream.assertUsed()
		return { wrap: asJson(wrap) }
	},
	"recovery-unwrap": (inputs) => ({
		arkHex: toHex(
			unwrapArkWithRecoveryKey({
				wrap: inputs["wrap"] as RecoveryWrap,
				recoveryKey: bytesOf(inputs, "recoveryKey"),
			}),
		),
	}),
	"emergency-wrap": (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const wrap = wrapArkWithEmergencyKit({
			ark: bytesOf(inputs, "ark"),
			kitKey: bytesOf(inputs, "kitKey"),
			kitId: str(inputs, "kitId"),
			random: stream.random,
		})
		stream.assertUsed()
		return { wrap: asJson(wrap) }
	},
	"emergency-unwrap": (inputs) => ({
		arkHex: toHex(
			unwrapArkWithEmergencyKit({
				wrap: inputs["wrap"] as EmergencyWrap,
				kitKey: bytesOf(inputs, "kitKey"),
			}),
		),
	}),
}
