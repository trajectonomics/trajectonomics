import type { LogDefs } from "../../src/vector-inputs"
import { add, genesis, keyChange, leave, remove, setRole, tailOf, transfer } from "./log-builder"
import { ANA, ANA_AL, ANA_AL_BEA, ANA_AL_BO, ANA_AL_EVE, ANA_BO } from "./log-defs-chains"

const FF_HASH = "ff".repeat(32)
const bo = add("ana", "bo", "writer", "all", 1)

/** The invalid logs: each is a named prefix, plus the one or two entries that break a rule. Patched entries fail before their signature is read. */
export const INVALID_DEFS: LogDefs = {
	"bad-prev-hash": {
		from: "ana",
		entries: [{ log: "valid", at: 1, patch: { prev_hash: FF_HASH } }],
	},
	"skipped-n": { from: "ana-bo", entries: [{ log: "valid", at: 2, patch: { n: 3 } }] },
	"wrong-signer": { from: "ana", entries: tailOf(ANA, [{ ...bo, signer: "cam" }]) },
	"writer-adds": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [add("bo", "cam", "reader", "all", 1)]),
	},
	"wrong-epoch": { from: "ana-bo", entries: tailOf(ANA_BO, [remove("ana", "bo", 1)]) },
	"missing-key-commit": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [{ ...remove("ana", "bo", 2), commit: false, envelopes: true }]),
	},
	"admin-removes-admin": {
		from: "ana-al-bea",
		entries: tailOf(ANA_AL_BEA, [remove("al", "bea", 2)]),
	},
	"owner-leaves": { from: "ana-bo", entries: tailOf(ANA_BO, [leave("ana", 1)]) },
	"emergency-by-admin": {
		from: "ana-al",
		entries: tailOf(ANA_AL, [add("al", "eve", "emergency", "all", 1)]),
	},
	"no-genesis": { entries: [{ log: "valid", at: 1 }] },
	"second-genesis": { from: "ana", entries: tailOf(ANA, [genesis("ana")]) },
	"unknown-author": {
		from: "ana",
		entries: tailOf(ANA, [add("relay", "relay", "writer", "all", 1)]),
	},
	"owner-granted": { from: "ana", entries: tailOf(ANA, [add("ana", "bo", "owner", "all", 1)]) },
	"key-change-attack": {
		from: "ana",
		entries: tailOf(ANA, [
			add("ana", "bo", "admin", "all", 1),
			keyChange("bo", "ana", "ana-evil", 1),
			{ ...remove("ana", "bo", 2), signer: "ana-evil" },
		]),
	},
	"admin-key-changes-admin": {
		from: "ana-al-bea",
		entries: tailOf(ANA_AL_BEA, [keyChange("al", "bea", "bea2", 1)]),
	},
	"remove-emergency-by-admin": {
		from: "ana-al-eve",
		entries: tailOf(ANA_AL_EVE, [remove("al", "eve", 2)]),
	},
	"set-role-emergency-by-admin": {
		from: "ana-al-eve",
		entries: tailOf(ANA_AL_EVE, [setRole("al", "eve", "writer", 2)]),
	},
	"set-role-admin-by-admin": {
		from: "ana-al-bo",
		entries: tailOf(ANA_AL_BO, [setRole("al", "bo", "admin", 1)]),
	},
	"transfer-to-emergency": {
		from: "ana-al-eve",
		entries: tailOf(ANA_AL_EVE, [transfer("ana", "eve", 1)]),
	},
	"field-of-wrong-type": { from: "ana", entries: [{ log: "valid", at: 1, patch: { n: "1" } }] },
	"fraction-in-body": {
		from: "ana",
		entries: [{ log: "valid", at: 1, patch: { body: { ratio: 1.5 } } }],
	},
	"extra-field": { from: "ana", entries: [{ log: "valid", at: 1, patch: { note: "extra" } }] },
	"entry-not-object": { from: "ana", entries: [null] },
}
