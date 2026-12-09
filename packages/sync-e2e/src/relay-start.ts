import type { Issuer } from "./issuer"
import type { Relay, RelayKind } from "./relay"
import { startBunRelay } from "./relay-bun"
import { startDurableRelay } from "./relay-durable"
import { makeTempDir } from "./temp"

/** The audience platform tokens are signed and checked for (`apps/relay/src/bun/test-platform.ts`). */
export const AUDIENCE = "https://sync.test"

export type RelayStart = {
	readonly token: string
	readonly issuer: Issuer | undefined
	readonly account: string
}

/** Starts the relay the kind names. Platform kinds trust the world's issuer; `sqlite` checks its token. */
export function startRelayOf(kind: RelayKind, start: RelayStart): Promise<Relay> {
	switch (kind) {
		case "sqlite":
			return startBunRelay({ dataDir: makeTempDir("relay"), auth: "none", token: start.token })
		case "sqlite-platform":
			return startBunRelay({
				dataDir: makeTempDir("relay"),
				auth: "platform",
				issuer: requiredIssuer(start.issuer).issuer,
				audience: AUDIENCE,
			})
		case "durable":
			return startDurableRelay({
				storageDir: makeTempDir("relay"),
				issuer: requiredIssuer(start.issuer).issuer,
				audience: AUDIENCE,
				token: start.token,
				account: start.account,
			})
	}
}

function requiredIssuer(issuer: Issuer | undefined): Issuer {
	if (issuer === undefined) throw new Error("a platform relay kind needs an issuer")
	return issuer
}
