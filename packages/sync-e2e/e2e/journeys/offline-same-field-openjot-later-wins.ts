import { expect } from "bun:test"
import type { Journey } from "./journey"
import { cliProjection, expectConverged, phoneProjection } from "./projection"
import { expectNoProblem, later, setNote } from "./steps"
import { cliSetMemo, convergeStart } from "./steps-converge"
import { settleCli } from "./steps-settle"

/**
 * Both apps offline edit the same field, and the later edit is the phone's: the CLI sets the memo,
 * then the phone sets the note later. The phone comes back and syncs first; the CLI's older edit
 * arrives last and must still lose, field by field, so both sides hold the phone's note.
 */
export const offlineSameFieldOpenjotLaterWins: Journey = {
	name: "offline-same-field-openjot-later-wins",
	async run(world) {
		const { a, c, id } = await convergeStart(world)
		const earlier = world.memo("CLI memo, the earlier edit")
		const laterNote = world.memo("Phone note, the later edit")
		a.proxy.setOffline(true)
		c.proxy.setOffline(true)
		await cliSetMemo(c, id, earlier)
		await later()
		await setNote(a, id, laterNote)
		a.proxy.setOffline(false)
		expectNoProblem(await a.phone.sync(), "A")
		c.proxy.setOffline(false)
		await c.cli.json(["sync", "push"])
		await settleCli(a, c)
		expect(phoneProjection(a, [id])[id]?.memo).toBe(laterNote)
		expect((await cliProjection(c, [id]))[id]?.memo).toBe(laterNote)
		await expectConverged(a, c, [id])
	},
}
