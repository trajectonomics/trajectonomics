import type { World } from "../../src/world"

/** One journey: the name its test runs under, and what it does to a fresh world. Its assertions throw. */
export type Journey = {
	readonly name: string
	run(world: World): Promise<void>
}
