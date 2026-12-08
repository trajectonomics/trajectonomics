import {
	type Identity,
	makeAccountRootKey,
	makeIdentity,
	type Random,
} from "@trajectonomics/sync-core"
import { type Api, apiAt, expectStatus } from "../bun/test-api"
import type { TestIssuer } from "../bun/test-jwks"
import type { Member, Owner } from "../bun/test-membership"
import { bundleFor } from "../bun/test-sync"
import { counterRandom } from "../core/test-people"

/** One account on a running relay: its client, its device, and its randomness. */
export type Person = {
	readonly account: string
	readonly identity: Identity
	readonly random: Random
	readonly api: Api
	/** The signed bundle the account PUT, so a test can PUT the same bytes again. */
	readonly bundle: ReturnType<typeof bundleFor>
}

/** Makes an account on the relay at `base`: its device, its account root key, and its signed bundle, PUT to `/v1/me/keys`. */
export async function personAt(base: string, issuer: TestIssuer, account: string): Promise<Person> {
	const random = counterRandom(`${account} draws`)
	const identity = makeIdentity(counterRandom(`${account} device`))
	const ark = makeAccountRootKey(counterRandom(`${account} ark`))
	const api = apiAt(base, await issuer.sign(account))
	const bundle = bundleFor(identity, account, ark, random)
	expectStatus(await api.call("PUT", "/v1/me/keys", bundle), 200, `${account} PUT keys`)
	return { account, identity, random, api, bundle }
}

export const asOwner = (p: Person): Owner => ({ account: p.account, identity: p.identity })
export const asMember = (p: Person): Member => ({ account: p.account, identity: p.identity })

/** Whether the account's `/v1/me` lists the space. */
export async function listed(api: Api, spaceId: string): Promise<boolean> {
	const answer = await api.call<{ spaces: { space_id: string }[] }>("GET", "/v1/me")
	expectStatus(answer, 200, "GET /v1/me")
	return answer.body.spaces.some((entry) => entry.space_id === spaceId)
}

/** Polls until `check` holds: an outbox delivery reaches the account objects within a few alarms. */
export async function eventually(check: () => Promise<boolean>, what: string): Promise<void> {
	const deadline = Date.now() + 20_000
	while (Date.now() < deadline) {
		if (await check()) return
		await Bun.sleep(250)
	}
	throw new Error(`timed out waiting for: ${what}`)
}
