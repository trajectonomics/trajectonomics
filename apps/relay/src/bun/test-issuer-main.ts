import { exportJWK, generateKeyPair, SignJWT } from "jose"

/**
 * A platform issuer for the sync tests and for hand runs (ADR-0095 §1). It serves its key set at `/jwks`, and signs a token for
 * any subject at `/mint?sub=<account>&audience=<audience>`, so a sign-in can be made from another process. It listens on
 * 127.0.0.1, on `ISSUER_PORT` (0 picks a free port), and prints `test issuer listening on <origin>` once it does.
 */

/** The audience a token names when the request names none: the default `RELAY_AUDIENCE` of a test relay. */
const DEFAULT_AUDIENCE = "https://sync.test"

/** How long a minted token stays valid: ten minutes, more than any test run needs. */
const LIFE_SECONDS = 600

const pair = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true })
const kid = "test-main"
const jwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" }

/** This issuer's own origin, which its tokens name as `iss`: set once the server listens. */
let origin = ""

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: Number(process.env["ISSUER_PORT"] ?? 0),
	async fetch(request): Promise<Response> {
		const url = new URL(request.url)
		if (url.pathname === "/jwks") return Response.json({ keys: [jwk] })
		if (url.pathname === "/mint") return mint(url, origin)
		return new Response("not found", { status: 404 })
	},
})

origin = server.url.origin
console.log(`test issuer listening on ${origin}`)

/** A token for the subject the request names, under this issuer's key. */
async function mint(url: URL, issuer: string): Promise<Response> {
	const sub = url.searchParams.get("sub")
	if (sub === null || sub === "") return new Response("missing sub", { status: 400 })
	const audience = url.searchParams.get("audience") ?? DEFAULT_AUDIENCE
	const now = Math.floor(Date.now() / 1000)
	const token = await new SignJWT({})
		.setProtectedHeader({ alg: "EdDSA", kid })
		.setSubject(sub)
		.setIssuer(issuer)
		.setAudience(audience)
		.setIssuedAt(now)
		.setExpirationTime(now + LIFE_SECONDS)
		.sign(pair.privateKey)
	return new Response(token)
}
