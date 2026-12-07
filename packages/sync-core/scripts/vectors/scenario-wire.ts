import { clockAt, deviceOf, NOW_MS } from "./scenario-helpers"
import { type ChangeSpec, sealChange, type WireChange } from "./scenario-seal"

/** The change builders of one scenario. Each encryption takes a label of its own, named by the scenario. */
export function builderFor(scenarioId: string): {
	readonly change: (spec: ChangeSpec) => WireChange
	readonly honest: (
		seq: number,
		by: string,
		head: string,
		extra?: Partial<ChangeSpec>,
	) => WireChange
} {
	const change = (spec: ChangeSpec): WireChange => sealChange(scenarioId, spec)
	const honest = (
		seq: number,
		by: string,
		head: string,
		extra: Partial<ChangeSpec> = {},
	): WireChange =>
		change({
			by,
			seq,
			head,
			id: "t3",
			fields: {
				amount: [700, clockAt(NOW_MS - 30_000, deviceOf(by))],
				memo: ["coffee", clockAt(NOW_MS - 30_000, deviceOf(by))],
			},
			...extra,
		})
	return { change, honest }
}
