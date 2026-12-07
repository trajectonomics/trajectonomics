import type { VectorFile } from "./helpers"
import { miscWireCases } from "./wire-misc-cases"
import { pushCases } from "./wire-push-cases"
import { pushSizeCases } from "./wire-push-size-cases"

/** The wire file: each limit of ADR 0002 decision 5 at its edge, and the field checks of each message. */
export async function wireFile(): Promise<VectorFile> {
	return {
		note: 'The /v1 wire messages (ADR 0002, decision 5). Binary fields are unpadded base64url, and a non-canonical spelling of the same bytes is refused. Limits: one ciphertext at most 65536 bytes, one push at most 500 changes and 4194304 bytes of ciphertext in total, one pull page at most 1000 changes. A ciphertext written as {"fill": n} stands for n bytes where byte i is (7i + 3) mod 256, so the largest pushes stay small on disk. The validators check shape and size only: signatures are for the relay and the devices. Each case returns valid, or the first code and field refused.',
		cases: [...(await pushCases()), ...(await pushSizeCases()), ...(await miscWireCases())],
	}
}
