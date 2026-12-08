import { configFrom, type ServerConfig } from "./config"

/** The audience the platform tests' tokens carry. */
export const AUDIENCE = "https://sync.test"

/** A platform-mode configuration over `dir`, which trusts the issuer at `issuer`. */
export function platformConfig(issuer: string, dir: string): ServerConfig {
	const result = configFrom({
		RELAY_AUTH: "platform",
		RELAY_DATA: dir,
		RELAY_PORT: "0",
		RELAY_ISSUER: issuer,
		RELAY_AUDIENCE: AUDIENCE,
	})
	if (!result.ok) throw new Error(result.errors.join("; "))
	return result.config
}
