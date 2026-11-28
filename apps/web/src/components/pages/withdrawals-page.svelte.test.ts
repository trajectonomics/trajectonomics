import { afterAll, beforeEach, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import Route from "../../routes/optimize/withdrawals/+page.svelte"

// The Snapshot store and the address are shared by every test file in the process, so they are put back.
afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => replaceSnapshot(DEMO))

/** The route's page at one `?at=` month, as the address bar hands it to the page. */
function page(at: string): string {
	setTestUrl(`http://127.0.0.1/optimize/withdrawals/?demo=1&scenario=base&at=${at}`)
	return render(Route, {}).body
}

test("the route hands ?at= to the page, whose last Rule year is then marked", () => {
	const body = page("2053-12")
	expect(body).toContain("From Jun 2053, 4.35% of your savings.")
	expect(body).toContain("1 Jun 2053")
	expect(body.match(/aria-current="date"/g), "one marked row").toHaveLength(1)
	expect(body, "not the As-of month's Rule year").not.toContain("From Jun 2050")
})
