import { exportJWK, generateKeyPair, SignJWT } from "jose"

/**
 * A local platform issuer for platform mode and the hosted relay: one Ed25519 key served at `/jwks`,
 * and tokens signed with it. Copied from `apps/relay/src/bun/test-jwks.ts` (no cross-package imports).
 * The default life is the relay's maximum (`apps/relay/src/web/token.ts` refuses a longer one).
 */
export type Issuer = {
	readonly issuer: string
	sign(sub: string, options?: SignOptions): Promise<string>
	stop(): void
}

export type SignOptions = {
	readonly audience?: string
	readonly lifeSeconds?: number
}

/** Starts an issuer at `http://127.0.0.1:<port>`; `issuer` is its `iss`. */
export async function startIssuer(): Promise<Issuer> {
	const pair = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true })
	const kid = "sync-e2e-1"
	const jwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" }
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			if (new URL(request.url).pathname !== "/jwks")
				return new Response("not found", { status: 404 })
			return Response.json({ keys: [jwk] })
		},
	})
	const issuer = `http://127.0.0.1:${server.port}`
	return {
		issuer,
		async sign(sub, options = {}) {
			const nowSeconds = Math.floor(Date.now() / 1000)
			return new SignJWT({})
				.setProtectedHeader({ alg: "EdDSA", kid })
				.setSubject(sub)
				.setIssuer(issuer)
				.setAudience(options.audience ?? "https://sync.test")
				.setIssuedAt(nowSeconds)
				.setExpirationTime(nowSeconds + (options.lifeSeconds ?? 3600))
				.sign(pair.privateKey)
		},
		stop: () => server.stop(true),
	}
}
