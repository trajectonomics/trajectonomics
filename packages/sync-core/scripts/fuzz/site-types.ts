import type { Encoding } from "./codec"
import type { Seg } from "./paths"
import type { Kind } from "./spec"

/** Json: under a json root. Param: a top-level param, same-type leaves only. None: trusted. */
export type Mode = "json" | "param" | "none"

/** A node the mutator may pick. `absent` marks an optional cause key the input does not hold. */
export type Site = {
	readonly segs: readonly Seg[]
	readonly mode: Mode
	readonly kind: Kind | undefined
	readonly encoding: Encoding | undefined
	readonly structural: boolean
	readonly retype: boolean
	readonly absent: boolean
	readonly ordered: boolean
}
