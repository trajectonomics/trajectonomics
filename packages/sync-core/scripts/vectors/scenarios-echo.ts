import type { Definition } from "./scenario-definition"
import {
	baseStart,
	C_OLD,
	clockAt,
	deviceOf,
	headAt,
	NOW_MS,
	pullOf,
	txn,
} from "./scenario-helpers"
import { builderFor } from "./scenario-wire"

/** The T9 row: a device's own writes come back unchanged, and echoes that change nothing never hold their author. */
export function echoScenarios(): Definition[] {
	const echo = builderFor("t9-own-echo-not-held")
	const head = headAt("ana-bo", 1)
	const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => txn(`t${n}`, n * 100, `m${n}`, C_OLD))
	const edited = clockAt(NOW_MS - 30_000, deviceOf("ana"))
	return [
		{
			id: "t9-own-echo-not-held",
			threat: "T9",
			description:
				"A device holds ten records its own account wrote. One pull returns three of them back unchanged, which merge to no change, and one real edit to a fourth. Four changes from one author would pass the 20% hold threshold, but the three echoes do not count, so the one edit is under it and all four apply.",
			start: baseStart({ records: ten }),
			steps: [
				pullOf([
					echo.change({
						by: "ana",
						seq: 5,
						head,
						id: "t1",
						fields: { amount: [100, C_OLD], memo: ["m1", C_OLD] },
					}),
					echo.change({
						by: "ana",
						seq: 6,
						head,
						id: "t2",
						fields: { amount: [200, C_OLD], memo: ["m2", C_OLD] },
					}),
					echo.change({
						by: "ana",
						seq: 7,
						head,
						id: "t3",
						fields: { amount: [300, C_OLD], memo: ["m3", C_OLD] },
					}),
					echo.change({
						by: "ana",
						seq: 8,
						head,
						id: "t4",
						fields: { amount: [450, edited], memo: ["m4", C_OLD] },
					}),
				]),
			],
			verdicts: [
				[
					{ verdict: "applied", seq: 5 },
					{ verdict: "applied", seq: 6 },
					{ verdict: "applied", seq: 7 },
					{ verdict: "applied", seq: 8 },
				],
			],
			keeps: ["t1", "t2", "t3", "t5", "t6", "t7", "t8", "t9", "t10"],
		},
	]
}
