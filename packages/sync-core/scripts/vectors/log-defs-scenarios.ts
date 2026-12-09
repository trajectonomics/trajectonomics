import type { LogDefs } from "../../src/vector-inputs"
import { add, buildLog, keyChange, remove, setRole, tailOf } from "./log-builder"
import { ANA, ANA_AL, ANA_BO } from "./log-defs-chains"

const ANA_BO_CAM = buildLog([add("ana", "cam", "writer", "all", 1)], ANA_BO)

/** The named logs the hostile-relay scenarios start from or are served. Each shares its prefix with the chain logs. */
export const SCENARIO_DEFS: LogDefs = {
	"scenario-add-unsigned": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [{ ...add("ana", "mal", "writer", "all", 1), signer: "relay" }]),
	},
	"scenario-ana-bo-cam": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [add("ana", "cam", "writer", "all", 1)]),
	},
	"scenario-writer-swaps-key": {
		from: "scenario-ana-bo-cam",
		entries: tailOf(ANA_BO_CAM, [keyChange("bo", "cam", "cam-evil", 1)]),
	},
	"scenario-bo-removed": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [remove("ana", "bo", 2)]),
	},
	"scenario-bo-rekeyed": {
		from: "ana-bo",
		entries: tailOf(ANA_BO, [keyChange("ana", "bo", "bo2", 1)]),
	},
	"scenario-mcp-reader": {
		from: "ana",
		entries: tailOf(ANA, [add("ana", "mcp", "reader", "all", 1)]),
	},
	"scenario-dee-reader": { from: "cause", take: 5 },
	"scenario-dee-writer": { from: "cause", take: 6 },
	"scenario-al-demoted": {
		from: "ana-al",
		// The demotion takes a right away, so it starts epoch 2 (log-plan's planSetRole).
		entries: tailOf(ANA_AL, [setRole("ana", "al", "writer", 2)]),
	},
}
