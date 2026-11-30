import { expect, test } from "bun:test"
import { render } from "svelte/server"
import { demoSnapshotJson } from "../../../scripts/demo-snapshot"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { type Snapshot, snapshot } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import NewPlanForm from "../plans/NewPlanForm.svelte"

const DEMO: Snapshot = snapshot.parse(await demoSnapshotJson())

test.skipIf(ONE_PLAN_MVP)("the new plan form links to the guided steps under the base path", () => {
	setTestUrl("http://127.0.0.1/plans/?demo=1")
	const body = render(NewPlanForm, {
		props: {
			stored: [],
			names: [],
			asOf: DEMO.params.asOf,
			copyOf: "",
			onDone: () => undefined,
		},
	}).body
	expect(body).toContain('href="/plans/new/?demo=1"')
	expect(body).toContain("Set up step by step")
})
