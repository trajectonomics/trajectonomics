import { describe, expect, test } from "bun:test"
import { createRemoteJWKSet, jwtVerify } from "jose"
import { startIssuer } from "./issuer"

describe("the local issuer", () => {
	test("a token it signs verifies against its served JWKS", async () => {
		const issuer = await startIssuer()
		try {
			const token = await issuer.sign("acct-issuer1", { audience: "https://sync.test" })
			const jwks = createRemoteJWKSet(new URL("/jwks", issuer.issuer))
			const { payload } = await jwtVerify(token, jwks, {
				issuer: issuer.issuer,
				audience: "https://sync.test",
				algorithms: ["EdDSA"],
			})
			expect(payload.sub).toBe("acct-issuer1")
			expect(payload.iss).toBe(issuer.issuer)
			expect(payload.aud).toBe("https://sync.test")
		} finally {
			issuer.stop()
		}
	})
})
