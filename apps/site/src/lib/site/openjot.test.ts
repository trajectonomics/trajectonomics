import { describe, expect, it } from "bun:test"
import { openJotGuidesUrl } from "./openjot"

describe("the OpenJot guides link", () => {
	it("names the blog's OpenJot hub in each Language", () => {
		expect({ en: openJotGuidesUrl("en"), th: openJotGuidesUrl("th") }).toEqual({
			en: "/blog/openjot/",
			th: "/th/blog/openjot/",
		})
	})
})
