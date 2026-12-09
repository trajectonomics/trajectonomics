import type { Target } from "./target"
import { DELETION_TARGETS } from "./targets-deletion"
import { ENVELOPES_TARGET } from "./targets-envelopes"
import { INVITE_TARGETS } from "./targets-invite"
import { KEY_TARGETS } from "./targets-keys"
import { KIT_TARGETS } from "./targets-kit"
import { LOG_TARGETS } from "./targets-log"
import { MISC_TARGETS } from "./targets-misc"
import { SIGNED_TARGETS } from "./targets-signed"
import { WIRE_TARGETS } from "./targets-wire"

/** Every vector operation that a parser or verifier accepts on an untrusted input. */
export const TARGETS: Target[] = [
	...WIRE_TARGETS,
	...DELETION_TARGETS,
	ENVELOPES_TARGET,
	...LOG_TARGETS,
	...SIGNED_TARGETS,
	...KEY_TARGETS,
	...KIT_TARGETS,
	...MISC_TARGETS,
	...INVITE_TARGETS,
]
