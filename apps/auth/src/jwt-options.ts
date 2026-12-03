/**
 * The JWT plugin's options in one place: the plugin that signs and the account API that verifies
 * must agree on the key pair and the issuer, or every token the platform issues fails its own
 * verifier (ADR 0008 §2).
 */
import type { JwtOptions } from "better-auth/plugins/jwt"
import { ACCESS_TOKEN_TTL_SECONDS } from "./core/resources"

/** The one signing key pair every token in this app is signed with. */
export const JWT_KEY_PAIR_CONFIG = { alg: "EdDSA", crv: "Ed25519" } as const

/** How long a signing key lives before rotation; the plugin's grace period keeps old tokens verifiable. */
const JWT_KEY_ROTATION_SECONDS = 2_592_000

/**
 * The jwt plugin options. The plugin leaves `audience` unset so the OAuth provider's per-resource
 * `aud` claim wins; a verifier passes the one audience it accepts.
 */
export function jwtPluginOptions(input: { baseURL: string; audience?: string }): JwtOptions {
	return {
		jwks: { keyPairConfig: JWT_KEY_PAIR_CONFIG, rotationInterval: JWT_KEY_ROTATION_SECONDS },
		jwt: {
			issuer: input.baseURL,
			expirationTime: `${ACCESS_TOKEN_TTL_SECONDS}s`,
			...(input.audience === undefined ? {} : { audience: input.audience }),
		},
		disableSettingJwtHeader: true,
	}
}
