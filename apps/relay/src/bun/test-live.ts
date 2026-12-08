import {
	type Identity,
	makeAccountRootKey,
	makeIdentity,
	type Random,
} from "@trajectonomics/sync-core"
import { counterRandom } from "../core/test-people"
import { type Relay, startRelay } from "./server"
import { type Api, apiAt } from "./test-api"
import { startTestIssuer, type TestIssuer } from "./test-jwks"
import type { Owner } from "./test-membership"
import { AUDIENCE, platformConfig } from "./test-platform"
import { bundleFor, createSpace, type Space } from "./test-sync"
import { makeTempDir } from "./test-temp"

export const LONG = 30_000

/** A platform relay with Ana's space: the owner's keys, a genesis, and her device. */
export type World = {
	readonly issuer: TestIssuer
	readonly relay: Relay
	readonly ana: Api
	readonly random: Random
	readonly owner: Owner
	readonly identityAna: Identity
	readonly space: Space
	readonly path: string
	readonly close: () => Promise<void>
	token(sub: string): Promise<string>
}

export async function startWorld(): Promise<World> {
	const issuer = await startTestIssuer()
	const relay = await startRelay(platformConfig(issuer.issuer, makeTempDir()))
	const random = counterRandom("live draws")
	const identityAna = makeIdentity(counterRandom("live ana device"))
	const ark = makeAccountRootKey(counterRandom("live ana ark"))
	const token = (sub: string) => issuer.sign(sub, { audience: AUDIENCE })
	try {
		const ana = apiAt(relay.url, await token("acc-ana"))
		await ana.call("PUT", "/v1/me/keys", bundleFor(identityAna, "acc-ana", ark, random))
		const space = await createSpace(ana, "acc-ana", identityAna, random)
		return {
			issuer,
			relay,
			ana,
			random,
			owner: { account: "acc-ana", identity: identityAna },
			identityAna,
			space,
			path: `/v1/spaces/${space.id}/live`,
			close: async () => {
				await relay.stop()
				issuer.stop()
			},
			token,
		}
	} catch (error) {
		await relay.stop()
		issuer.stop()
		throw error
	}
}

export const liveUrl = (world: World) => `${world.relay.url.replace("http", "ws")}${world.path}`
