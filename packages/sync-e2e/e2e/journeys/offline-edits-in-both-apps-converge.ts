import { expect } from "bun:test"
import type { Journey } from "./journey"
import { expectConverged, phoneProjection } from "./projection"
import { expectNoProblem, later, nineDigits, setAmount } from "./steps"
import { cliSetMemo, convergeStart, expectCliUnpushed } from "./steps-converge"
import { settleCli } from "./steps-settle"

/**
 * Offline edits to different fields converge: with both apps offline, the phone changes the amount
 * and the CLI changes only the memo. The phone comes back first, the CLI pushes, and both sides
 * hold the new amount and the new memo.
 */
export const offlineEditsInBothAppsConverge: Journey = {
	name: "offline-edits-in-both-apps-converge",
	async run(world) {
		const { a, c, id, amount } = await convergeStart(world)
		let changed = nineDigits()
		while (changed === amount) changed = nineDigits()
		world.amount(changed)
		const memo = world.memo("Converge memo from the CLI")
		a.proxy.setOffline(true)
		c.proxy.setOffline(true)
		await setAmount(a, id, changed)
		const offline = await a.phone.sync()
		expect(offline.state).toBe("problem")
		expect(offline.problem).toBe("relay-unreachable")
		await later()
		await cliSetMemo(c, id, memo)
		const refused = await c.cli.fail(["sync", "push"])
		expect(refused.exit).toBe(3)
		expect(refused.error).toMatchObject({
			code: "sync_relay_refused",
			details: { status: 503 },
		})
		await expectCliUnpushed(c, id)
		a.proxy.setOffline(false)
		expectNoProblem(await a.phone.sync(), "A")
		c.proxy.setOffline(false)
		await c.cli.json(["sync", "push"])
		await settleCli(a, c)
		const phone = phoneProjection(a, [id])
		expect(phone[id]?.memo).toBe(memo)
		expect(phone[id]?.legs).toEqual([
			{ account: "bank_test", amountMinor: -changed },
			{ account: "cat_test", amountMinor: changed },
		])
		await expectConverged(a, c, [id])
	},
}
