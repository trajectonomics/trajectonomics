import type { LogDefs } from "../../src/vector-inputs"
import { CHAIN_DEFS } from "./log-defs-chains"
import { INVALID_DEFS } from "./log-defs-invalid"
import { SCENARIO_DEFS } from "./log-defs-scenarios"
import { VOUCH_DEFS } from "./log-defs-vouch"

/** Every named membership log the vectors use. Each is defined once, and a case refers to it by name. */
export const LOG_DEFS: LogDefs = {
	...CHAIN_DEFS,
	...INVALID_DEFS,
	...VOUCH_DEFS,
	...SCENARIO_DEFS,
}
