import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { HaveScene } from "../../lib/view/start/have-scene"
import HavePictureSheet from "./HavePictureSheet.svelte"
import SpendPictureSheet from "./SpendPictureSheet.svelte"

const EMPTY_HAVE: HaveScene = { groups: [], overflow: [], netWorth: null, summary: [] }

/** The `h2` Drawer names itself by, which holds the sheet's title. */
function titleOf(body: string): string | undefined {
	return /<h2[^>]*>([^<]*)<\/h2>/.exec(body)?.[1]
}

describe("the steps' picture sheets", () => {
	// The sheet shows money, so its title says money rather than naming the household on every step.
	test("title the Have & owe sheet with what it shows", () => {
		const body = render(HavePictureSheet, { props: { scene: EMPTY_HAVE, people: [] } }).body
		expect(titleOf(body)).toBe("What you have and owe")
	})

	test("leave another step's sheet title as it was", () => {
		const body = render(SpendPictureSheet, {
			props: {
				scene: {
					adults: [],
					lines: new Map(),
					dependents: [],
					spending: null,
					balance: null,
					summary: [],
				},
			},
		}).body
		expect(titleOf(body)).toBe("Your plan's people")
	})
})
