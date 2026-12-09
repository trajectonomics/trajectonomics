import type { Group } from "../../command"
import { defineGroup } from "../../command"
import { accept } from "./accept"
import { admit } from "./admit"
import { approve } from "./approve"
import { decline } from "./decline"
import { init } from "./init"
import { invite } from "./invite"
import { join } from "./join"
import { joinSpace } from "./join-space"
import { leave } from "./leave"
import { members } from "./members"
import { pull } from "./pull"
import { push } from "./push"
import { remove } from "./remove"
import { requests } from "./requests"
import { setRole } from "./set-role"
import { shared } from "./shared"
import { space } from "./space"
import { spaces } from "./spaces"
import { status } from "./status"

export const sync: Group = defineGroup({
	name: "sync",
	summary: "Keep this ledger in step with your other devices, through a sync relay",
	children: [
		accept,
		admit,
		approve,
		decline,
		init,
		invite,
		join,
		joinSpace,
		leave,
		members,
		pull,
		push,
		remove,
		requests,
		setRole,
		shared,
		space,
		spaces,
		status,
	],
})
