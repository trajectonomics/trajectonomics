import type { PhoneSetup } from "../../src/finish"
import type { Exchange } from "../../src/proxy"
import { accountGenerationOf, changeCountOf, spaceIdsOf } from "../../src/relay-api"
import type { World } from "../../src/world"

/** The space reply header a restore renews (`apps/relay/src/core/handle.ts` stamps it): `Sync-Generation`. */
const GENERATION_HEADER = "sync-generation:"

/** The world's one space, read from the relay itself under the world's token. */
export async function theSpaceId(world: World): Promise<string> {
	const [spaceId] = await spaceIdsOf(world.relay.url, world.token)
	if (spaceId === undefined) throw new Error("the relay lists no space for the world's token")
	return spaceId
}

/**
 * How many changes the relay itself holds for the space, read directly (never through a phone's proxy):
 * the swap check. Run just before a restore and again right after it, before any phone syncs, so the
 * second count can only be lower if the restored relay really forgot what was written after the backup.
 */
export async function relayChangeCount(world: World, spaceId: string): Promise<number> {
	return changeCountOf(world.relay.url, world.token, spaceId)
}

/** Fails unless the restored relay holds fewer changes than it held before the restore. */
export function expectFewerChanges(before: number, after: number): void {
	if (after >= before) {
		throw new Error(
			`the restored relay holds ${after} changes, not fewer than the ${before} it held before the restore`,
		)
	}
}

/** The account generation `GET /v1/me` reports, read from the relay itself. */
export async function accountGeneration(world: World): Promise<string | null> {
	return accountGenerationOf(world.relay.url, world.token)
}

/** Fails unless the account generation moved: a whole restore renews the account too. */
export function expectNewAccountGeneration(before: string | null, after: string | null): void {
	if (before === after) {
		throw new Error(
			`the account generation did not move across the whole restore: ${before} -> ${after}`,
		)
	}
}

/** Fails unless the account generation is unchanged: a one-space restore renews no account. */
export function expectSameAccountGeneration(before: string | null, after: string | null): void {
	if (before !== after) {
		throw new Error(
			`the account generation moved across a one-space restore: ${before} -> ${after}`,
		)
	}
}

/** Every `Sync-Generation` a phone's proxy has seen on a space reply so far. */
export function generationsSeen(setup: PhoneSetup): Set<string> {
	return new Set(
		setup.proxy.records().flatMap((exchange) => {
			const generation = generationOf(exchange)
			return generation === undefined ? [] : [generation]
		}),
	)
}

/**
 * Fails unless the phone's last space reply carries a generation it never saw before the restore. That is
 * the only signal that reaches a phone on its next sync (`Sync-Generation`, stamped by the relay): a
 * restore that changed nothing leaves the generation where it was, and this fails.
 */
export function expectNewGeneration(setup: PhoneSetup, before: ReadonlySet<string>): void {
	if (before.size === 0) {
		throw new Error(
			`${setup.name}'s proxy saw no generation before the restore, so the check proves nothing`,
		)
	}
	const last = [...setup.proxy.records()].reverse().find((exchange) => isSpaceReply(exchange))
	if (last === undefined)
		throw new Error(`${setup.name}'s proxy recorded no space reply after the restore`)
	const after = generationOf(last)
	if (after === undefined) {
		throw new Error(`${setup.name}'s last space reply carried no Sync-Generation header`)
	}
	if (before.has(after)) {
		throw new Error(
			`${setup.name} still sees generation ${after}, which it saw before the restore: the restore did not reach it`,
		)
	}
}

/** Whether this exchange is a reply on a space path, the only replies the relay stamps with a generation. */
function isSpaceReply(exchange: Exchange): boolean {
	return exchange.path.startsWith("/v1/spaces/")
}

/** The `Sync-Generation` a reply carries, from its recorded head, or `undefined` when it carries none. */
function generationOf(exchange: Exchange): string | undefined {
	if (!isSpaceReply(exchange)) return undefined
	const head = new TextDecoder().decode(exchange.responseHead)
	for (const line of head.split("\n")) {
		if (line.toLowerCase().startsWith(GENERATION_HEADER)) {
			return line.slice(GENERATION_HEADER.length).trim()
		}
	}
	return undefined
}
