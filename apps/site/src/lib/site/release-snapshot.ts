import type { ReleaseSnapshot } from "./release"
import raw from "./release.json" with { type: "json" }

/** The committed snapshot `bun run release:update` writes: the release facts the drift report reads. */
export const RELEASE_SNAPSHOT: ReleaseSnapshot = Object.freeze({
	version: raw.version,
	releasedOn: raw.releasedOn,
	asOf: raw.asOf,
})
