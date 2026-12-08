import { describe, expect, it } from "bun:test"
import { DATA_AUDIENCE, OAUTH_RESOURCES, RELAY_AUDIENCE, USER_DELEGATED_SCOPES } from "./resources"

describe("OAUTH_RESOURCES", () => {
	it("allows data:ingest only on the data audience", () => {
		const data = OAUTH_RESOURCES.find((resource) => resource.identifier === DATA_AUDIENCE)
		const relay = OAUTH_RESOURCES.find((resource) => resource.identifier === RELAY_AUDIENCE)
		expect(data?.allowedScopes).toContain("data:ingest")
		expect(relay?.allowedScopes).not.toContain("data:ingest")
	})

	it("allows sync:canary only on the relay audience", () => {
		const relay = OAUTH_RESOURCES.find((resource) => resource.identifier === RELAY_AUDIENCE)
		expect(relay?.allowedScopes).toContain("sync:canary")
		for (const resource of OAUTH_RESOURCES.filter((entry) => entry.identifier !== RELAY_AUDIENCE)) {
			expect(resource.allowedScopes).not.toContain("sync:canary")
		}
	})

	it("never lists sync:canary among the scopes a person can delegate", () => {
		expect([...USER_DELEGATED_SCOPES].sort()).toEqual([
			"email",
			"offline_access",
			"openid",
			"profile",
		])
		expect(USER_DELEGATED_SCOPES).not.toContain("sync:canary")
	})

	it("uses the data site's real home as the data audience", () => {
		expect(DATA_AUDIENCE).toBe("https://trajectonomics.com/data")
	})

	it("names the relay as https://sync.trajectonomics.com, as root ADR 0002 decision 7 does", () => {
		expect(RELAY_AUDIENCE).toBe("https://sync.trajectonomics.com")
	})

	it("keeps an email off the account audience", () => {
		const account = OAUTH_RESOURCES.find(
			(resource) => resource.identifier === "https://platform.trajectonomics.com/account",
		)
		expect(account?.name).toBe("Trajectonomics account")
		expect(account?.allowedScopes).toEqual(["openid", "profile", "offline_access"])
		expect(account?.allowedScopes).not.toContain("email")
	})
})
