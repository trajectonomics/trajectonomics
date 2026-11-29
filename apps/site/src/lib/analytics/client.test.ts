import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test"
import { PROMPT_COPIED_SIGNAL, startAnalytics } from "./client"
import { PROMPT_COPIED_EVENT } from "./copy"
import { MEASURED_HOSTNAME, POSTHOG_CAPTURE_URL } from "./posthog"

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

	it("posts one copied capture when the signal reaches the document", async () => {
		const doc = fakeDocument()
		startAnalytics(fakeWindow(), doc)
		expect(posts).toHaveLength(1)

		doc.dispatchEvent(new CustomEvent(PROMPT_COPIED_SIGNAL, { detail: { command: "install" } }))
		expect(posts).toHaveLength(2)

		const copied = posts[1]
		if (copied === undefined) throw new Error("the copied event was not posted")
		expect(copied.url).toBe(POSTHOG_CAPTURE_URL)
		const body = JSON.parse(await copied.body.text())
		expect(body.event).toBe(PROMPT_COPIED_EVENT)
		expect(body.properties.command).toBe("install")
		expect(body.properties.language).toBe("en")
	})
})
