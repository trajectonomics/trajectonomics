import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { snapshotLoader } from "../client/browser"
import { editSession } from "../client/edit.svelte"
import { WRITTEN_REREAD_FAILED_MESSAGE } from "../lib/edit/failure"
import { LOADING } from "../lib/view/state"
import Layout from "./+layout.svelte"

const page = createRawSnippet(() => ({ render: () => "<p>the step</p>" }))

beforeEach(() => {
	editSession.savedUnread = false
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/start/you/")
})

afterAll(() => {
	editSession.savedUnread = false
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

describe("the full-page first run", () => {
	test("says a Welcome write landed but could not be read again", () => {
		editSession.savedUnread = true
		const { body } = render(Layout, { props: { children: page } })
		expect(body).toContain(WRITTEN_REREAD_FAILED_MESSAGE)
		expect(body).toContain("<p>the step</p>")
		expect(body).not.toContain('id="page-menu"')
	})

	test("draws no notice when nothing is unread", () => {
		const { body } = render(Layout, { props: { children: page } })
		expect(body).not.toContain(WRITTEN_REREAD_FAILED_MESSAGE)
		expect(body).toContain("<p>the step</p>")
	})
})
