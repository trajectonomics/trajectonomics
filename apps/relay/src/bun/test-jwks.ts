import { exportJWK, generateKeyPair, type JWK, SignJWT } from "jose"

/** A local issuer: an Ed25519 key set served at `/jwks` on a free port, and tokens it signs. */
export type TestIssuer = {
	readonly issuer: string
	/** How many `/jwks` requests the issuer has answered. */
	fetches(): number
	/** Replaces the served key with a new one: tokens under the old key then have an unknown `kid`. */
	rotate(): Promise<void>
	/** A token under the current key, valid from `nowMs` for ten minutes. */
	sign(sub: string, options?: SignOptions): Promise<string>
	stop(): void
}

export type SignOptions = {
	readonly nowMs?: number
	readonly audience?: string
	readonly issuer?: string
	readonly lifeSeconds?: number
	readonly kid?: string
}

type Key = {
	readonly privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]
	readonly jwk: JWK
	readonly kid: string
}

async function newKey(index: number): Promise<Key> {
	const pair = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true })
	const kid = `test-${index}`
	const jwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" }
	return { privateKey: pair.privateKey, jwk, kid }
}

/** Starts an issuer at `http://127.0.0.1:<port>`, with `issuer` as its `iss` unless a token says otherwise. */
export async function startTestIssuer(): Promise<TestIssuer> {
	let key = await newKey(0)
	let count = 0
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			if (new URL(request.url).pathname !== "/jwks")
				return new Response("not found", { status: 404 })
			count += 1
			return Response.json({ keys: [key.jwk] })
		},
	})
	const issuer = `http://127.0.0.1:${server.port}`
	return {
		issuer,
		fetches: () => count,
		async rotate() {
			key = await newKey(count + 1)
		},
		async sign(sub, options = {}) {
			const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000)
			const life = options.lifeSeconds ?? 600
			return new SignJWT({})
				.setProtectedHeader({ alg: "EdDSA", kid: options.kid ?? key.kid })
				.setSubject(sub)
				.setIssuer(options.issuer ?? issuer)
				.setAudience(options.audience ?? "https://sync.test")
				.setIssuedAt(nowSeconds)
				.setExpirationTime(nowSeconds + life)
				.sign(key.privateKey)
		},
		stop: () => server.stop(true),
	}
}
