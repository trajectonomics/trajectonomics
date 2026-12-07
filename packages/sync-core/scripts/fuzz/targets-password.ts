import { SUITE_1_ARGON2 } from "../../src/index"
import { type Candidate, refusedByError, type Target } from "./target"

const WRAP_LEAVES = {
	"wrap.salt": "hex16",
	"wrap.sealed": "hex sealed",
	"wrap.argon2.m": "int",
	"wrap.argon2.t": "int",
	"wrap.argon2.p": "int",
	"wrap.kind": "text",
}

/** The password wrap's own parameters, for an input that opens a wrap at suite 1 (ADR 0003, decision 2). */
function atSuite1(inputs: Record<string, unknown>): boolean {
	const argon2 = (inputs["wrap"] as { argon2: Record<string, unknown> }).argon2
	return (
		argon2["m"] === SUITE_1_ARGON2.m &&
		argon2["t"] === SUITE_1_ARGON2.t &&
		argon2["p"] === SUITE_1_ARGON2.p
	)
}

const passwordOpen: Target = {
	name: "password-open",
	op: "password-open",
	spec: {
		json: ["wrap"],
		params: ["m", "t", "p"],
		leaves: { ...WRAP_LEAVES, m: "int", t: "int", p: "int" },
		bound: ["wrap.sealed", "wrap.salt", "m", "t", "p"],
	},
	candidates: (v) =>
		v.cases("password.json", "password-open").map((c) => ({ name: c.name, input: c.inputs })),
	refused: refusedByError,
	argon2: true,
}

const passwordUnwrap: Target = {
	name: "password-unwrap",
	op: "password-unwrap",
	spec: {
		json: ["wrap"],
		leaves: WRAP_LEAVES,
		bound: ["wrap.sealed", "wrap.salt"],
	},
	candidates: (v) => {
		const open = v
			.cases("password.json", "password-open")
			.filter((c) => atSuite1(c.inputs))
			.map((c) => ({
				name: c.name,
				input: {
					wrap: c.inputs["wrap"],
					password: c.inputs["password"],
					accountId: c.inputs["accountId"],
				},
			}))
		const bundle = v.cases("bundle.json", "bundle").map(
			(c): Candidate => ({
				name: `bundle ${c.name}`,
				input: {
					wrap: (c.outputs["signed"] as { wraps: unknown[] }).wraps[0],
					password: c.inputs["password"],
					accountId: c.inputs["accountId"],
				},
			}),
		)
		return [...open, ...bundle]
	},
	refused: refusedByError,
	argon2: true,
}

export const PASSWORD_TARGETS: Target[] = [passwordOpen, passwordUnwrap]
