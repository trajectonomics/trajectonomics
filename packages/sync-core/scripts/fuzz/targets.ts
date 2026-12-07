import type { Target } from "./target"
import { ENVELOPES_TARGET } from "./targets-envelopes"
import { KEY_TARGETS } from "./targets-keys"
import { LOG_TARGETS } from "./targets-log"
import { MISC_TARGETS } from "./targets-misc"
import { SIGNED_TARGETS } from "./targets-signed"
import { WIRE_TARGETS } from "./targets-wire"

/** Every vector operation that a parser or verifier accepts an untrusted input on. */
export const TARGETS: Target[] = [
	...WIRE_TARGETS,
	ENVELOPES_TARGET,
	...LOG_TARGETS,
	...SIGNED_TARGETS,
	...KEY_TARGETS,
	...MISC_TARGETS,
]
