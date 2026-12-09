import { describe, expect, test } from "bun:test"
import { LABELS } from "./index"

describe("labels", () => {
	test("every label is the exact text of ADR 0003, decision 3, and ADR 0012", () => {
		expect(LABELS).toEqual({
			arkPassword: "trajectonomics sync v1 ark password",
			arkRecovery: "trajectonomics sync v1 ark recovery",
			arkEmergency: "trajectonomics sync v1 ark emergency",
			identity: "trajectonomics sync v1 identity",
			envelope: "trajectonomics sync v1 envelope",
			record: "trajectonomics sync v1 record",
			change: "trajectonomics sync v1 change",
			log: "trajectonomics sync v1 log",
			bundle: "trajectonomics sync v1 bundle",
			keyCommit: "trajectonomics sync v1 key commit",
			inviteId: "trajectonomics sync v1 invite id",
			inviteMac: "trajectonomics sync v1 invite mac",
			inviteCard: "trajectonomics sync v1 invite card",
			kitAuth: "trajectonomics sync v1 kit auth",
			keyChangeRequest: "trajectonomics sync v1 key change request",
			spaceDelete: "trajectonomics sync v1 space delete",
		})
	})

	test("no two labels are equal, so no purpose can replay as another", () => {
		const values = Object.values(LABELS)
		expect(new Set(values).size).toBe(values.length)
	})
})
