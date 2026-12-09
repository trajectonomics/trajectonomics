import type { DefStep } from "./scenario-definition"
import { clockAt, deviceOf, NOW_MS, txnFields } from "./scenario-helpers"
import type { builderFor } from "./scenario-wire"

const DAY_MS = 86_400_000

/** A delete: the change sets `deleted` at a clock of its own. */
export const deleteFields = (by: string) => ({
	deleted: [true, clockAt(NOW_MS - 30_000, deviceOf(by))],
})

/**
 * The open state `t2-relay-restored-from-backup` leaves before the relay is restored, one of each kind a new
 * generation drops: a clock-ahead change (quarantined), a change at an epoch the device has no keys for
 * (waiting) and two deletes from one author over five records (held), then a page with more to come (the open
 * sync).
 */
export function openStateSteps(restored: ReturnType<typeof builderFor>, head: string): DefStep[] {
	return [
		{
			relay: "pull",
			response: {
				changes: [
					restored.change({
						by: "bo",
						seq: 5,
						head,
						id: "t9",
						fields: txnFields(900, "later", NOW_MS + 2 * DAY_MS, "bo"),
					}),
					restored.honest(6, "bo", head, { id: "t6" }),
					restored.change({
						by: "bo",
						seq: 7,
						head,
						id: "t8",
						epoch: 2,
						fields: txnFields(800, "epoch two", NOW_MS - 30_000, "bo"),
					}),
					restored.change({ by: "ana", seq: 8, head, id: "t4", fields: deleteFields("ana2") }),
					restored.change({ by: "ana", seq: 9, head, id: "t5", fields: deleteFields("ana2") }),
				],
				cursor: 9,
				more: false,
			},
		},
		{
			relay: "pull",
			response: {
				changes: [restored.honest(10, "bo", head, { id: "t10" })],
				cursor: 10,
				more: true,
			},
		},
	]
}
