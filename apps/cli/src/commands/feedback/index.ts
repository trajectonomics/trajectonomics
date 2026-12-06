import type { Group } from "../../command"
import { defineGroup } from "../../command"
import { deleteCommand } from "./delete"
import { list } from "./list"
import { preview } from "./preview"
import { send } from "./send"

export const feedback: Group = defineGroup({
	name: "feedback",
	summary: "Send feedback to the OpenRetire team, and manage what was sent",
	children: [deleteCommand, list, preview, send],
})
