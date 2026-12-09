import { existsSync } from "node:fs"
import { finishWorld, type PhoneSetup, type WorldState } from "./finish"
import { type Issuer, startIssuer } from "./issuer"
import { Phone } from "./phone"
import { amountNeedles, type Needle } from "./privacy"
import { startProxy } from "./proxy"
import { randomHex, randomPassphrase, randomTag } from "./random"
import type { Relay, RelayKind } from "./relay"
import { AUDIENCE, startRelayOf } from "./relay-start"
import { startSink } from "./sink"
import { makeTempDir, removeTempDirs } from "./temp"

export type { RelayKind }

export type WorldOptions = { readonly relayKind: RelayKind; readonly phoneBin: string }

/** One journey's world: a fresh relay, a sink, the phones it makes, and the secrets its search looks for. */
export type World = {
	/** The relay's bearer token. Registered as a needle. */
	readonly token: string
	/** The account the token names, in platform mode. */
	readonly account: string
	/** The sync password. Registered as a needle. */
	readonly password: string
	/** The relay this world runs, for a journey that backs it up, stops it, restores it or restarts it. */
	readonly relay: Relay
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
	const account = `acct-${randomTag(12)}`
	const password = randomPassphrase(6)
	const sink = startSink()
	let issuer: Issuer | undefined
	try {
		issuer = options.relayKind === "sqlite" ? undefined : await startIssuer()
		const token =
			issuer === undefined ? randomHex(32) : await issuer.sign(account, { audience: AUDIENCE })
		const relay = await startRelayOf(options.relayKind, { token, issuer, account })
		const state: WorldState = {
			relay,
			issuer,
			sink,
			phones: [],
			needles: [
				{ label: "relay token", text: token },
				{ label: "sync password", text: password },
				...(relay.secrets?.() ?? []),
			],
			memos: [],
			keep: process.env["SYNC_E2E_KEEP"] === "1",
		}
		return worldOf(state, options.phoneBin, token, account, password)
	} catch (error) {
		issuer?.stop()
		sink.stop()
		removeTempDirs()
		throw error
	}
}

function worldOf(
	state: WorldState,
	phoneBin: string,
	token: string,
	account: string,
	password: string,
): World {
	let memoCount = 0
	let amountCount = 0
	return {
		token,
		account,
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
			const needle: Needle = { label: `memo #${memoCount}`, text: `${text} ${randomTag(12)}` }
			state.needles.push(needle)
			state.memos.push(needle)
			return needle.text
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
