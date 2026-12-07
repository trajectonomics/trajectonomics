import type { VectorFile } from "./helpers"
import { logAppendCases } from "./wire-log-cases"
import { miscWireCases } from "./wire-misc-cases"
import { pushCases } from "./wire-push-cases"
import { pushSizeCases } from "./wire-push-size-cases"

/** The wire file: each limit of ADR 0002 decision 5 at its edge, and the field checks of each message. */
export async function wireFile(): Promise<VectorFile> {
	return {
		note: 'The /v1 wire messages (ADR 0002, decision 5). Binary fields are unpadded base64url; a length is checked before decoding. Limits: a ciphertext is 41 to 65536 bytes, a push holds 500 changes or 4194304 bytes, a pull page 1000, a log append 2048 envelopes, and each sealed value is 113 bytes. {"repeat": x, "count": n} is a string x repeated, or n copies of an object x, spliced into a list. Each case returns valid, or the first code and field refused.',
		cases: [
			...(await pushCases()),
			...(await pushSizeCases()),
			...(await miscWireCases()),
			...(await logAppendCases()),
		],
	}
}
