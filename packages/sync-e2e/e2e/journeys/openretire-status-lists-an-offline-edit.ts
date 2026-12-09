import { expect } from "bun:test"
import type { Journey } from "./journey"
import { cliSetMemo, convergeStart, expectCliUnpushed } from "./steps-converge"

/**
 * While offline, after the CLI's memo edit and a failed push, `sync status` lists the edit as
 * unpushed. Not in `index.ts` until #1563 is fixed.
 */
export const openretireStatusListsAnOfflineEdit: Journey = {
	name: "openretire-status-lists-an-offline-edit",
	async run(world) {
		const { c, id } = await convergeStart(world)
		const memo = world.memo("Status memo from the CLI")
		c.proxy.setOffline(true)
		await cliSetMemo(c, id, memo)
		const refused = await c.cli.fail(["sync", "push"])
		expect(refused.exit).toBe(3)
		expect(refused.error).toMatchObject({
			code: "sync_relay_refused",
			details: { status: 503 },
		})
		await expectCliUnpushed(c, id)
	},
}
