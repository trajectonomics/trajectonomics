import type { RelayKind } from "../../src/relay"
import type { World } from "../../src/world"

/** One journey: the name its test runs under, and what it does to a fresh world. Its assertions throw. */
export type Journey = {
	readonly name: string
	/** The relay kinds it runs on. Absent means every kind. */
	readonly relays?: readonly RelayKind[]
	run(world: World): Promise<void>
}
