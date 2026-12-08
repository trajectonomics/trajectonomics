import { beforeAll, describe, expect, it } from "bun:test"
import { mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { toHex } from "@trajectonomics/sync-core"
import { isAppError } from "../../errors"
import { makeTempDir } from "../../temp-dir"
import { cryptoRandom } from "../random"
import { envelopesToWire } from "../relay/encode"
import { type AccountKeys, createAccountKeys } from "./account-keys"
import { type KeysFile, keysDirectory, keysPath } from "./keys-file"
import { readKeys, writeKeys } from "./keys-io"
import { newPersonalSpace, type PersonalSpace } from "./space"

const ACCOUNT = "keys-file-account"
const PASSWORD = "Ocelot-Harbor-Quill-9162"

describe("keys file", () => {
	let keys: AccountKeys
	let space: PersonalSpace

	beforeAll(async () => {
		const made = await createAccountKeys({
			password: PASSWORD,
			accountId: ACCOUNT,
			random: cryptoRandom,
		})
		if (isAppError(made)) throw new Error("the keys did not make")
		keys = made
		space = await newPersonalSpace({
			accountId: ACCOUNT,
			identity: made.identity,
			random: cryptoRandom,
		})
	}, 30_000)

	/** A keys file as `init` will write it, built from this account's real keys and space. */
	function fileOf(): KeysFile {
		return {
			format: 1,
			relay: "https://sync.example.com",
			token: null,
			accountId: ACCOUNT,
			spaceId: space.spaceId,
			deviceId: toHex(cryptoRandom(8)),
			ark: toHex(keys.ark),
			x25519Private: toHex(keys.identity.x25519Private),
			ed25519Seed: toHex(keys.identity.ed25519Seed),
			bundle: keys.bundle,
			genesis: space.genesis,
			genesisEnvelopes: envelopesToWire(space.envelopes),
			pendingRecoveryKey: keys.recoveryKey,
			keyStore: "file",
		}
	}

	it("writes the file at mode 0600 in a directory of mode 0700, and reads back what it wrote", () => {
		const home = makeTempDir("traj-keys-")
		const written = fileOf()
		expect(writeKeys(home, written)).toBeUndefined()
		expect(statSync(keysDirectory(home)).mode & 0o777).toBe(0o700)
		expect(statSync(keysPath(home)).mode & 0o777).toBe(0o600)
		expect(readdirSync(keysDirectory(home)).filter((name) => name.endsWith(".tmp"))).toEqual([])
		expect(readKeys(home)).toEqual(written)
	})

	it("replaces an existing file in one rename, and leaves no temporary file behind", () => {
		const home = makeTempDir("traj-keys-")
		expect(writeKeys(home, fileOf())).toBeUndefined()
		const replacement = { ...fileOf(), pendingRecoveryKey: null }
		expect(writeKeys(home, replacement)).toBeUndefined()
		expect(readKeys(home)).toEqual(replacement)
		expect(readdirSync(keysDirectory(home))).toEqual(["keys.json"])
	})

	it("tightens a sync directory that already exists with a looser mode to 0700", () => {
		const home = makeTempDir("traj-keys-")
		mkdirSync(keysDirectory(home), { recursive: true, mode: 0o755 })
		expect(writeKeys(home, fileOf())).toBeUndefined()
		expect(statSync(keysDirectory(home)).mode & 0o777).toBe(0o700)
	})

	it("reads a home with no keys file as null, not as a failure", () => {
		expect(readKeys(makeTempDir("traj-keys-"))).toBeNull()
	})

	it.each([
		["not JSON", (_file: KeysFile) => "{not json"],
		["an empty object", (_file: KeysFile) => "{}"],
		["an unknown field", (file: KeysFile) => JSON.stringify({ ...file, extra: 1 })],
		["another format", (file: KeysFile) => JSON.stringify({ ...file, format: 2 })],
		[
			"a bundle for another account",
			(file: KeysFile) => JSON.stringify({ ...file, accountId: "someone-else" }),
		],
		[
			"a relay that is not a canonical origin",
			(file: KeysFile) => JSON.stringify({ ...file, relay: "http://sync.example.com" }),
		],
	])("refuses a keys file that is %s as sync_keys_corrupt, without throwing", (_label, text) => {
		const home = makeTempDir("traj-keys-")
		mkdirSync(keysDirectory(home), { recursive: true })
		writeFileSync(keysPath(home), text(fileOf()))
		const outcome = readKeys(home)
		expect(isAppError(outcome) && outcome.body.code).toBe("sync_keys_corrupt")
	})
})
