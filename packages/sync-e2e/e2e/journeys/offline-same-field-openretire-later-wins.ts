import { expect } from "bun:test"
import type { Journey } from "./journey"
import { cliProjection, expectConverged, phoneProjection } from "./projection"
import { later, setNote } from "./steps"
import { cliSetMemo, convergeStart } from "./steps-converge"
import { settleCli } from "./steps-settle"

/**
 * Both apps offline edit the same field, and the later edit is the CLI's: the phone sets the note,
 * then the CLI sets the memo later. The CLI comes back and pushes first; the phone's older edit
 * arrives last and must still lose, field by field, so both sides hold the CLI's memo.
 */
export const offlineSameFieldOpenretireLaterWins: Journey = {
	name: "offline-same-field-openretire-later-wins",
	async run(world) {
		const { a, c, id } = await convergeStart(world)
		const earlier = world.memo("Phone note, the earlier edit")
		const laterMemo = world.memo("CLI memo, the later edit")
		a.proxy.setOffline(true)
		c.proxy.setOffline(true)
		await setNote(a, id, earlier)
		await later()
		await cliSetMemo(c, id, laterMemo)
		c.proxy.setOffline(false)
		await c.cli.json(["sync", "push"])
		a.proxy.setOffline(false)
		await settleCli(a, c)
		expect(phoneProjection(a, [id])[id]?.memo).toBe(laterMemo)
		expect((await cliProjection(c, [id]))[id]?.memo).toBe(laterMemo)
		await expectConverged(a, c, [id])
	},
}
