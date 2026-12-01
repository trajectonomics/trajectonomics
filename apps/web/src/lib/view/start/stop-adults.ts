/**
 * The Stop and Your life timelines' adults (design PR 12 §3.2): the holder and partner, with the CLI's life ends and
 * each one's earned work. Pure.
 */
import type { Snapshot } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import { earnsFromWork } from "./stop"
import { lifeEndsOf } from "./stop-read"
import type { TimelineAdult } from "./stop-timeline"
import { projectedAges, scenePeople } from "./you-scene"

/** The timeline's adults: the holder and partner, with the CLI's life ends and each one's earned work. */
export function adultsOf(body: SetupBody, snapshot: Snapshot): TimelineAdult[] {
	const ends = lifeEndsOf(snapshot)
	return scenePeople(body.people, body.people, snapshot.params.asOf, projectedAges(snapshot))
		.filter((person) => person.role !== "dependent")
		.flatMap((person) => {
			const source = body.people.find((one) => one.id === person.id)
			return source === undefined
				? []
				: [
						{
							person,
							born: source.born,
							lifeExpectancy: source.lifeExpectancy,
							lifeEnd: ends.get(source.id) ?? null,
							earns: earnsFromWork(body, source.id),
						},
					]
		})
}
