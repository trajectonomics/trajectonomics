import { type Envelope, type LogEntry, type Role, toHex } from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import { type Account, makeAccount } from "./identities"
import { buildSpaceLog, type Member } from "./initial-log"
import { type Keyring, keyringOf } from "./keys"
import { bytesFrom, chance, int, pick, stream } from "./random"

export type DeviceSpec = { readonly index: number; readonly id: string; readonly account: number }

export type SpaceSpec = {
	readonly index: number
	readonly spaceId: string
	readonly owner: number
	readonly members: readonly Member[]
	readonly log: readonly LogEntry[]
	/** The envelopes each entry of `log` carries, in the same order: the relay is set up with these bytes. */
	readonly envelopes: readonly (readonly Envelope[])[]
}

/** Everything a run is born with: accounts, devices, spaces and their genesis logs (ADR 0004). */
export type World = {
	readonly seed: number
	readonly accounts: readonly Account[]
	readonly devices: readonly DeviceSpec[]
	readonly spaces: readonly SpaceSpec[]
	readonly keyring: Keyring
}

const WRITER_ROLES: readonly Role[] = ["admin", "writer", "reader"]

/**
 * Draws a run's world from the setup stream: 1 to 3 accounts, 3 to 5 devices (every account has one),
 * and 1 or 2 spaces. Space 0's owner is account 0 and every other account joins it. Space 1 is owned by
 * account 1 when it exists, and each other account joins it with probability 2/3.
 */
export function buildWorld(seed: number): World {
	const rng = stream(seed, SALT.setup)
	const keyring = keyringOf(seed)
	const accounts = Array.from({ length: 1 + int(rng, 3) }, (_, index) => makeAccount(index, rng))
	const deviceCount = 3 + int(rng, 3)
	const devices = Array.from({ length: deviceCount }, (_, index) => ({
		index,
		id: toHex(bytesFrom(rng, 8)),
		account: index < accounts.length ? index : int(rng, accounts.length),
	}))
	const spaceCount = 1 + int(rng, 2)
	const spaces = Array.from({ length: spaceCount }, (_, index) =>
		makeSpace({ seed, index, rng, accounts, keyring }),
	)
	return { seed, accounts, devices, spaces, keyring }
}

function makeSpace(input: {
	readonly seed: number
	readonly index: number
	readonly rng: () => number
	readonly accounts: readonly Account[]
	readonly keyring: Keyring
}): SpaceSpec {
	const { seed, index, rng, accounts, keyring } = input
	const owner = index === 0 || accounts.length === 1 ? 0 : 1
	const others = accounts
		.filter((account) => account.index !== owner)
		.filter(() => index === 0 || chance(rng, 2 / 3))
		.map((account): Member => ({ account: account.index, role: pick(rng, WRITER_ROLES) }))
	const members: Member[] = [{ account: owner, role: "owner" }, ...others]
	const built = buildSpaceLog({ seed, space: index, members, accounts, keyring })
	const spaceId = toHex(keyring.spaceId(index))
	return { index, spaceId, owner, members, log: built.log, envelopes: built.envelopes }
}

/** The role an account holds in a space at genesis, or `undefined` if it does not belong there. */
export function startingRole(space: SpaceSpec, account: number): Role | undefined {
	return space.members.find((member) => member.account === account)?.role
}
