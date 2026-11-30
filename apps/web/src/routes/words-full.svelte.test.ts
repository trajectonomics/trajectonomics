import { beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { demoSnapshotText } from "../../scripts/demo-snapshot"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { replaceSnapshot } from "../client/snapshot.svelte"
import { type Snapshot, snapshot as snapshotSchema } from "../lib/contract"
import { ONE_PLAN_MVP } from "../lib/view/mvp"
import { pagesOfRoutes, pageText, type RoutePage } from "./words.test-support"

const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))
const PAGES: readonly RoutePage[] = await pagesOfRoutes()

beforeEach(() => replaceSnapshot(DEMO))

test.skipIf(ONE_PLAN_MVP)(
	"the Demo's six pages say the new words, and a card is one link with no Open text",
	() => {
		const words: Readonly<Record<string, readonly string[]>> = {
			"/": [
				"You could stop working in",
				"markets tested",
				"in today's money",
				"Tax for",
				"Due",
				"Chance of success",
			],
			"/projection/": ["Future money", "Today's money", "Stop working", "Year by year"],
			"/chance/": ["chance", "Lasts to"],
			"/tax/": ["Tax for", "Due"],
			"/fi/": ["Future money"],
			"/estate/": ["Future money", "Today's money"],
		}
		for (const [path, expected] of Object.entries(words)) {
			const page = PAGES.find((one) => one.path === path)
			if (page === undefined) throw new Error(`no page renders ${path}`)
			setTestUrl(`http://127.0.0.1${path}?demo=1&scenario=base&index=0`)
			const text = pageText(render(page.page).body)
			for (const word of expected) expect(text, `${path}: ${word}`).toContain(word)
		}
		const overview = PAGES.find((one) => one.path === "/")
		if (overview === undefined) throw new Error("no page renders /")
		setTestUrl("http://127.0.0.1/?demo=1&scenario=base")
		expect(render(overview.page).body).not.toContain(">Open<")
	},
)
