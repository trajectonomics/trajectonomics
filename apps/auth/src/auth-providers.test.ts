import { describe, expect, it } from "bun:test"
import { buildLineProvider, LINE_TH_PROVIDER_ID } from "./auth-providers"

describe("buildLineProvider", () => {
	it("builds the Thai channel when both secrets are present", () => {
		expect(
			buildLineProvider({
				clientId: "synthetic-line-id",
				clientSecret: "synthetic-line-secret",
			}),
		).toEqual({
			providerId: LINE_TH_PROVIDER_ID,
			clientId: "synthetic-line-id",
			clientSecret: "synthetic-line-secret",
		})
	})

	it("builds nothing when either secret is missing, blank or only spaces", () => {
		for (const input of [
			{ clientId: undefined, clientSecret: "synthetic-line-secret" },
			{ clientId: "synthetic-line-id", clientSecret: undefined },
			{ clientId: "", clientSecret: "synthetic-line-secret" },
			{ clientId: "synthetic-line-id", clientSecret: "   " },
			{ clientId: "  ", clientSecret: "" },
		]) {
			expect(buildLineProvider(input)).toBeUndefined()
		}
	})
})
