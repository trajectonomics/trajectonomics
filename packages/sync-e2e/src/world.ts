import { existsSync } from "node:fs"
import { finishWorld, type PhoneSetup, type WorldState } from "./finish"
import { Phone } from "./phone"
import { amountNeedles, type Needle } from "./privacy"
import { startProxy } from "./proxy"
import { randomHex, randomPassphrase, randomTag } from "./random"
import { type BunRelay, type BunRelayOptions, startBunRelay } from "./relay-bun"
import { startSink } from "./sink"
import { makeTempDir, removeTempDirs } from "./temp"

/**
 * The relays a world can run. `sqlite` is the self-hosted relay. The Durable Object relay is a
 * later kind: it joins this union and `startRelayOf`, and nothing else changes.
 */
export type RelayKind = "sqlite"

export type WorldOptions = { readonly relayKind: RelayKind; readonly phoneBin: string }

/** One journey's world: a fresh relay, a sink, the phones it makes, and the secrets its search looks for. */
export type World = {
	/** The relay's bearer token. Registered as a needle. */
	readonly token: string
	/** The sync password. Registered as a needle. */
	readonly password: string
	/** The relay this world runs, for a journey that backs it up, stops it, restores it or restarts it. */
	readonly relay: BunRelay
	/** A new phone directory behind its own recording proxy. */
	phone(name: string): PhoneSetup
	/** A memo with a random tag and a space, registered as a needle. */
	memo(text: string): string
	/** An amount in minor units, registered in its three textual forms. Returns the amount. */
	amount(minorUnits: number): number
	/** A secret the journey holds, such as a recovery key, registered as a needle. */
	secret(label: string, text: string): void
	/** Settles the relay, runs the privacy search and the control, and cleans up. */
	finish(): Promise<void>
}

/** Starts one journey's world. The relay, the sink and the scratch are all removed by `finish`. */
export async function createWorld(options: WorldOptions): Promise<World> {
	if (!existsSync(options.phoneBin)) throw new Error(`sync-phone is not at ${options.phoneBin}`)
	const token = randomHex(32)
	const password = randomPassphrase(6)
	const sink = startSink()
	try {
		const relay = await startRelayOf(options.relayKind, { dataDir: makeTempDir("relay"), token })
		const state: WorldState = {
			relay,
			sink,
			phones: [],
			needles: [
				{ label: "relay token", text: token },
				{ label: "sync password", text: password },
			],
			memos: [],
			keep: process.env["SYNC_E2E_KEEP"] === "1",
		}
		return worldOf(state, options.phoneBin, token, password)
	} catch (error) {
		sink.stop()
		removeTempDirs()
		throw error
	}
}

function startRelayOf(kind: RelayKind, options: BunRelayOptions): Promise<BunRelay> {
	switch (kind) {
		case "sqlite":
			return startBunRelay(options)
	}
}

function worldOf(state: WorldState, phoneBin: string, token: string, password: string): World {
	let memoCount = 0
	let amountCount = 0
	return {
		token,
		password,
		relay: state.relay,
		phone: (name) => {
			const dir = makeTempDir(`phone-${name}`)
			const proxy = startProxy(state.relay.url)
			const setup: PhoneSetup = {
				name,
				phone: new Phone(dir, phoneBin, state.sink.url),
				proxy,
				relayUrl: proxy.url,
			}
			state.phones.push(setup)
			return setup
		},
		memo: (text) => {
			memoCount += 1
			const value = `${text} ${randomTag(12)}`
			const needle: Needle = { label: `memo #${memoCount}`, text: value }
			state.needles.push(needle)
			state.memos.push(needle)
			return value
		},
		amount: (minorUnits) => {
			amountCount += 1
			state.needles.push(...amountNeedles(minorUnits, `amount #${amountCount}`))
			return minorUnits
		},
		secret: (label, text) => {
			state.needles.push({ label: `secret: ${label}`, text })
		},
		finish: () => finishWorld(state),
	}
}
