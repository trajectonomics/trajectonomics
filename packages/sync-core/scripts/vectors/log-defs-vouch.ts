import type { LogDefs } from "../../src/vector-inputs"
import { add, buildLog, keyChange, leave, rotate, setRole, tailOf, transfer } from "./log-builder"
import { ANA, ANA_BO } from "./log-defs-chains"
import { accountOf, publicKeysOf } from "./log-people"

/** Who vouched for keys (ADR 0004, decision 2): bo, an admin, sets cam's keys, and the owner must confirm them. */
const ADMIN = buildLog([add("ana", "bo", "admin", "all", 1)], ANA)
const CAM = buildLog([add("ana", "cam", "writer", "all", 1)], ADMIN)
const SET_BY_ADMIN = buildLog([keyChange("bo", "cam", "cam-bo", 1)], CAM)
const CONFIRMED = buildLog([keyChange("ana", "cam", "cam-bo", 1)], SET_BY_ADMIN)
const BO_ADDS_CAM = buildLog([add("bo", "cam", "writer", "all", 1)], ADMIN)

/** The owner's promotion and transfer need keys the owner vouched for, and a re-added member is no leaver. */
export const VOUCH_DEFS: LogDefs = {
	"vouch-admin": { from: "ana", entries: tailOf(ANA, [add("ana", "bo", "admin", "all", 1)]) },
	"vouch-cam": {
		from: "vouch-admin",
		entries: tailOf(ADMIN, [add("ana", "cam", "writer", "all", 1)]),
	},
	"vouch-set-by-admin": {
		from: "vouch-cam",
		entries: tailOf(CAM, [keyChange("bo", "cam", "cam-bo", 1)]),
	},
	"vouch-attack-transfer": {
		from: "vouch-set-by-admin",
		entries: tailOf(SET_BY_ADMIN, [transfer("ana", "cam", 1)]),
	},
	"vouch-attack-promote": {
		from: "vouch-set-by-admin",
		entries: tailOf(SET_BY_ADMIN, [setRole("ana", "cam", "admin", 1)]),
	},
	"vouch-attack-emergency": {
		from: "vouch-set-by-admin",
		entries: tailOf(SET_BY_ADMIN, [setRole("ana", "cam", "emergency", 2)]),
	},
	"vouch-confirmed": {
		from: "vouch-set-by-admin",
		entries: tailOf(SET_BY_ADMIN, [keyChange("ana", "cam", "cam-bo", 1)]),
	},
	"vouch-confirmed-transfer": {
		from: "vouch-confirmed",
		entries: tailOf(CONFIRMED, [transfer("ana", "cam", 1)]),
	},
	"vouch-confirmed-promote": {
		from: "vouch-confirmed",
		entries: tailOf(CONFIRMED, [setRole("ana", "cam", "admin", 1)]),
	},
	"vouch-confirmed-emergency": {
		from: "vouch-confirmed",
		entries: tailOf(CONFIRMED, [setRole("ana", "cam", "emergency", 2)]),
	},
	"vouch-bo-adds-cam": {
		from: "vouch-admin",
		entries: tailOf(ADMIN, [add("bo", "cam", "writer", "all", 1)]),
	},
	"vouch-bo-adds-cam-promoted": {
		from: "vouch-bo-adds-cam",
		entries: tailOf(BO_ADDS_CAM, [setRole("ana", "cam", "admin", 1)]),
	},
	"vouch-same-keys": {
		from: "vouch-cam",
		entries: tailOf(CAM, [keyChange("bo", "cam", "cam", 1)]),
	},
	"vouch-x25519-only": {
		from: "vouch-cam",
		entries: tailOf(CAM, [
			{
				by: "bo",
				kind: "key-change",
				body: {
					account_id: accountOf("cam"),
					public_keys: { ...publicKeysOf("cam"), x25519: publicKeysOf("cam-x").x25519 },
				},
				epoch: 1,
			},
		]),
	},
	rejoin: {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [
			leave("bo", 1),
			add("ana", "bo", "writer", "all", 1),
			rotate("ana", 2),
		]),
	},
}
