import { describe, expect, it } from "bun:test"
import { RELEASE_SNAPSHOT } from "./release-snapshot"

describe("the committed Release snapshot", () => {
	it("records a bare semver, its release date and the date it was read", () => {
		expect(RELEASE_SNAPSHOT.version).toMatch(/^\d+\.\d+\.\d+$/)
		expect(RELEASE_SNAPSHOT.releasedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		expect(RELEASE_SNAPSHOT.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	})

	it("is the only place a release fact enters the Site, so no page holds a copy", () => {
		expect(Object.keys(RELEASE_SNAPSHOT).sort()).toEqual(["asOf", "releasedOn", "version"])
	})
})
