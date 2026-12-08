import type { LogDefs } from "../../src/vector-inputs"
import {
	add,
	buildLog,
	genesis,
	keyChange,
	leave,
	remove,
	rotate,
	type Step,
	setRole,
	tailOf,
	transfer,
} from "./log-builder"

/** The valid log: a writer demoted, a reader removed, a leave, a rotate, a key change and a transfer. */
export const VALID_STEPS: Step[] = [
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	setRole("ana", "bo", "reader", 2),
	remove("ana", "cam", 3),
	leave("bo", 3),
	add("ana", "dee", "admin", "all", 3),
	rotate("dee", 4),
	keyChange("ana", "ana", "ana2", 4),
	transfer("ana", "dee", 4, "ana2"),
]

/** The cause log: each kind of entry a re-sign may name, a demotion of an admin at the end, and a key change of a reader. */
export const CAUSE_STEPS: Step[] = [
	genesis("ana"),
	add("ana", "al", "admin", "all", 1),
	add("ana", "bo", "writer", "all", 1),
	add("ana", "cam", "reader", "all", 1),
	add("ana", "dee", "reader", "all", 1),
	setRole("ana", "dee", "writer", 1),
	setRole("al", "bo", "reader", 2),
	remove("ana", "cam", 3),
	add("al", "zed", "writer", "all", 3),
	leave("zed", 3),
	rotate("al", 4),
	keyChange("al", "dee", "dee2", 4),
	rotate("ana", 5),
	keyChange("al", "bo", "bo2", 5),
	setRole("ana", "al", "writer", 6),
]

/** Two members leave before one rotate, with another add between the leaves. */
export const LEAVES_STEPS: Step[] = [
	genesis("ana"),
	add("ana", "bo", "writer", "all", 1),
	leave("bo", 1),
	add("ana", "cam", "writer", "all", 1),
	leave("cam", 1),
	rotate("ana", 2),
]

export const VALID = buildLog(VALID_STEPS)
export const CAUSE = buildLog(CAUSE_STEPS)
export const LEAVES = buildLog(LEAVES_STEPS)

/** The prefixes the invalid logs extend, each the same entries as the named log it cuts from. */
export const ANA = VALID.slice(0, 1)
export const ANA_BO = VALID.slice(0, 2)
export const ANA_AL = CAUSE.slice(0, 2)
export const ANA_AL_BO = CAUSE.slice(0, 3)
const EVE_STEPS: Step[] = [add("ana", "eve", "emergency", "all", 1)]
export const ANA_AL_EVE = buildLog(EVE_STEPS, ANA_AL)

const BEA_STEPS: Step[] = [add("ana", "bea", "admin", "all", 1)]
export const ANA_AL_BEA = buildLog(BEA_STEPS, ANA_AL)

/** The named logs the valid cases, the remembered-head cases and the invalid cases start from. Each shares its prefix. */
export const CHAIN_DEFS: LogDefs = {
	valid: { entries: VALID },
	"valid-5": { from: "valid", take: 5 },
	"valid-8": { from: "valid", take: 8 },
	ana: { from: "valid", take: 1 },
	"ana-bo": { from: "valid", take: 2 },
	cause: { from: "ana", entries: tailOf(ANA, CAUSE_STEPS.slice(1)) },
	"cause-14": { from: "cause", take: 14 },
	"ana-al": { from: "cause", take: 2 },
	"ana-al-bo": { from: "cause", take: 3 },
	"ana-al-bea": { from: "ana-al", entries: tailOf(ANA_AL, BEA_STEPS) },
	"ana-al-eve": { from: "ana-al", entries: tailOf(ANA_AL, EVE_STEPS) },
	leaves: { from: "ana-bo", entries: tailOf(ANA_BO, LEAVES_STEPS.slice(2)) },
	fresh: { entries: buildLog([genesis("zoe")]) },
}
