import type { JsonValue } from "../../src/index"
import type { Definition } from "./scenario-definition"
import {
	baseStart,
	C_OLD,
	clockAt,
	deviceOf,
	headAt,
	NOW_MS,
	pullOf,
	txnFields,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T10 row: a writer stamps a clock far ahead, in an ordinary field and in one named `__proto__`. */
export function clockScenarios(): Definition[] {
	const ahead = builderFor("t10-clock-ahead")
	const head = headAt("ana-bo", 1)
	// fromEntries keeps `__proto__` an own key, where an object literal would set the prototype.
	const protoFields = Object.fromEntries<JsonValue>([
		["__proto__", [1, clockAt(NOW_MS + 86_400_001, deviceOf("bo"))]],
		["memo", ["proto", clockAt(NOW_MS - 30_000, deviceOf("bo"))]],
	])
	return [
		{
			id: "t10-clock-ahead",
			threat: "T10",
			description:
				"A writer stamps a field with a clock more than 24 hours ahead of the device, so nobody could edit it again. The device refuses that change and keeps it quarantined, and accepts a clock exactly 24 hours ahead. A field named __proto__ is checked the same way.",
			start: baseStart(),
			steps: [
				pullOf([
					ahead.change({
						by: "bo",
						seq: 5,
						head,
						id: "t1",
						fields: {
							amount: [1500, clockAt(NOW_MS + 86_400_001, deviceOf("bo"))],
							memo: ["rice", C_OLD],
						},
					}),
					ahead.change({
						by: "bo",
						seq: 6,
						head,
						id: "t3",
						fields: txnFields(700, "coffee", NOW_MS + 86_400_000, "bo"),
					}),
					ahead.change({ by: "bo", seq: 7, head, id: "t4", fields: protoFields }),
				]),
			],
			verdicts: [
				[
					{ verdict: "refused", seq: 5, problem: "clock-ahead" },
					{ verdict: "applied", seq: 6 },
					{ verdict: "refused", seq: 7, problem: "clock-ahead" },
				],
			],
			keeps: ["t1", "t2"],
		},
	]
}
