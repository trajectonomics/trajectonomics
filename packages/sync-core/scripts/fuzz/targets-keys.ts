import { refusedByError, type Target } from "./target"
import { PASSWORD_TARGETS } from "./targets-password"

const recoveryUnwrap: Target = {
	name: "recovery-unwrap",
	op: "recovery-unwrap",
	spec: {
		json: ["wrap"],
		leaves: { "wrap.sealed": "hex sealed", "wrap.kind": "text" },
		bound: ["wrap.sealed"],
	},
	candidates: (v) =>
		v.cases("recovery-wrap.json", "recovery-wrap").map((c) => ({
			name: c.name,
			input: { wrap: c.outputs["wrap"], recoveryKey: c.inputs["recoveryKey"] },
		})),
	refused: refusedByError,
}

const emergencyUnwrap: Target = {
	name: "emergency-unwrap",
	op: "emergency-unwrap",
	spec: {
		json: ["wrap"],
		leaves: { "wrap.sealed": "hex sealed", "wrap.kitId": "text", "wrap.kind": "text" },
		bound: ["wrap.sealed", "wrap.kitId"],
	},
	candidates: (v) =>
		v.cases("recovery-wrap.json", "emergency-wrap").map((c) => ({
			name: c.name,
			input: { wrap: c.outputs["wrap"], kitKey: c.inputs["kitKey"] },
		})),
	refused: refusedByError,
}

const recoveryKeyDecode: Target = {
	name: "recovery-key-decode",
	op: "recovery-key-decode",
	spec: { params: ["text"], leaves: { text: "text" }, free: [""] },
	candidates: (v) =>
		v
			.cases("recovery-key.json", "recovery-key-decode")
			.map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
}

const jcs: Target = {
	name: "jcs",
	op: "jcs",
	spec: { json: ["value"], retype: ["value"], leaves: {}, free: [""] },
	candidates: (v) => v.cases("jcs.json", "jcs").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
}

export const KEY_TARGETS: Target[] = [
	...PASSWORD_TARGETS,
	recoveryUnwrap,
	emergencyUnwrap,
	recoveryKeyDecode,
	jcs,
]
