import { existsSync } from "node:fs"
import type { CliSetup } from "./cli"
import { finishWorld, type PhoneSetup, type WorldState } from "./finish"
import { type Issuer, startIssuer } from "./issuer"
import { amountNeedles, type Needle } from "./privacy"
import { randomHex, randomPassphrase, randomTag } from "./random"
import type { Relay, RelayKind } from "./relay"
import { AUDIENCE, startRelayOf } from "./relay-start"
import { startSink } from "./sink"
import { removeTempDirs } from "./temp"
import { cliDevice, phoneDevice } from "./world-devices"

export type { RelayKind }

export type WorldOptions = {
	readonly relayKind: RelayKind
	readonly phoneBin: string
	/** The `openretire` binary. Absent until a journey calls `cli()`, which then throws. */
	readonly cliBin?: string
}

/** One journey's world: a fresh relay, a sink, the phones and CLIs it makes, and the secrets its search looks for. */
export type World = {
	/** The relay's bearer token. Registered as a secret needle. */
	readonly token: string
	/** The account the token names, in platform mode. */
	readonly account: string
	/** The sync password. Registered as a secret needle. */
	readonly password: string
	/** The relay this world runs, for a journey that backs it up, stops it, restores it or restarts it. */
	readonly relay: Relay
	/** A new phone directory behind its own recording proxy. */
	phone(name: string): PhoneSetup
	/** A new `openretire` CLI behind its own recording proxy, with its own scratch HOME and TRAJ_HOME. */
	cli(name: string): CliSetup
	/** A memo with a random tag and a space, registered as a data needle. */
	memo(text: string): string
	/** An amount in minor units, registered in its three textual forms. Returns the amount. */
	amount(minorUnits: number): number
	/** A secret the journey holds, such as a recovery key, registered as a secret needle. */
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
			clis: [],
			needles: [
				{ label: "relay token", text: token, kind: "secret" },
				{ label: "sync password", text: password, kind: "secret" },
				...(relay.secrets?.().map((secret) => ({ ...secret, kind: "secret" as const })) ?? []),
			],
			memos: [],
			keep: process.env["SYNC_E2E_KEEP"] === "1",
		}
		return worldOf(state, options, token, account, password)
	} catch (error) {
		issuer?.stop()
		sink.stop()
		removeTempDirs()
		throw error
	}
}

function worldOf(
	state: WorldState,
	options: WorldOptions,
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
		phone: (name) => phoneDevice(state, name, options.phoneBin),
		cli: (name) => cliDevice(state, name, options.cliBin),
		memo: (text) => {
			memoCount += 1
			const needle: Needle = {
				label: `memo #${memoCount}`,
				text: `${text} ${randomTag(12)}`,
				kind: "data",
			}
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
			state.needles.push({ label: `secret: ${label}`, text, kind: "secret" })
		},
		finish: () => finishWorld(state),
	}
}
