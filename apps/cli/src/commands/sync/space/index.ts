import type { Group } from "../../../command"
import { defineGroup } from "../../../command"
import { create } from "./create"
import { summaries } from "./summaries"

export const space: Group = defineGroup({
	name: "space",
	summary: "Make a space that this account shares: a household, or a summary",
	children: [create, summaries],
})
