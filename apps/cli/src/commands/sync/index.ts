import type { Group } from "../../command"
import { defineGroup } from "../../command"
import { approve } from "./approve"
import { init } from "./init"
import { join } from "./join"
import { pull } from "./pull"
import { push } from "./push"
import { status } from "./status"

export const sync: Group = defineGroup({
	name: "sync",
	summary: "Keep this ledger in step with your other devices, through a sync relay",
	children: [approve, init, join, pull, push, status],
})
