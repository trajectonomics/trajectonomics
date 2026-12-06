import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test"
import { startAnalytics } from "./client"
import { MEASURED_HOSTNAME, PAGEVIEW_EVENT, POSTHOG_CAPTURE_URL } from "./posthog"

/** The fields the measurement listener reads off the document it is given. */
function fakeDocument(): Document {
	return Object.assign(new EventTarget(), {
		documentElement: { lang: "en", dataset: {} },
		referrer: "",
		title: "Trajectonomics",
	}) as unknown as Document
}

/** A production host with no visitor id and no opt-out, so every event is measured. */
function fakeWindow(): Window {
	return {
		navigator: { doNotTrack: null, globalPrivacyControl: undefined },
		location: { hostname: MEASURED_HOSTNAME, href: `https://${MEASURED_HOSTNAME}/en/` },
	} as unknown as Window
}

describe("startAnalytics", () => {
	const posts: { readonly url: string; readonly body: Blob }[] = []
	const beacon = mock((url: string, body: Blob) => {
		posts.push({ url, body })
		return true
	})
	let original: PropertyDescriptor | undefined

	beforeEach(() => {
		original = Object.getOwnPropertyDescriptor(globalThis.navigator, "sendBeacon")
		Object.defineProperty(globalThis.navigator, "sendBeacon", {
			configurable: true,
			value: beacon,
		})
		posts.length = 0
		beacon.mockClear()
	})

	afterEach(() => {
		if (original === undefined) {
			delete (globalThis.navigator as { sendBeacon?: unknown }).sendBeacon
		} else {
			Object.defineProperty(globalThis.navigator, "sendBeacon", original)
		}
	})

	it("posts one pageview and nothing else, because the page no longer copies a prompt", async () => {
		const doc = fakeDocument()
		startAnalytics(fakeWindow(), doc)
		expect(posts).toHaveLength(1)

		doc.dispatchEvent(
			new CustomEvent("traj:site-command-copied", { detail: { command: "install" } }),
		)
		expect(posts).toHaveLength(1)

		const pageview = posts[0]
		if (pageview === undefined) throw new Error("the pageview was not posted")
		expect(pageview.url).toBe(POSTHOG_CAPTURE_URL)
		const body = JSON.parse(await pageview.body.text())
		expect(body.event).toBe(PAGEVIEW_EVENT)
		expect(body.properties.language).toBe("en")
	})
})
