import { randomUUID } from "node:crypto"
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { errorCodeOf } from "../../error-code"
import { type AppError, fail, isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { fileFailure, notADirectory } from "../../store/io-errors"
import { directoryStep } from "../../store/io-steps"
import { KEYS_FILE, type KeysFile, keysDirectory, keysFileSchema, keysPath } from "./keys-file"

function corrupt(path: string): AppError {
	return fail("sync_keys_corrupt", {
		message: `The sync keys file is not one this CLI wrote: ${path}`,
		hint: `Move it aside. Sync then needs this account's keys again: join from another device, or with the recovery key if the sync password is lost. ${PROGRAM_NAME} does not delete it.`,
		details: { path },
	})
}

/**
 * This device's keys, or null when sync has never been turned on here. A file this CLI did not write
 * (unreadable JSON, a field the schema does not allow, a value out of range) is the typed failure
 * `sync_keys_corrupt`, never a throw.
 */
export function readKeys(home: string): KeysFile | AppError | null {
	const path = keysPath(home)
	if (!existsSync(path)) return null
	let raw: string
	try {
		raw = readFileSync(path, "utf8")
	} catch (error) {
		if (errorCodeOf(error) === "ENOTDIR") return notADirectory(path)
		const failure = fileFailure(path, error)
		if (failure !== undefined) return failure
		throw error
	}
	let json: unknown
	try {
		json = JSON.parse(raw)
	} catch {
		return corrupt(path)
	}
	const parsed = keysFileSchema.safeParse(json)
	return parsed.success ? parsed.data : corrupt(path)
}

/**
 * Writes the keys file atomically: a temporary file beside it, then a rename over the old one. The directory
 * is made with mode 0700 and the file is written with mode 0600, so only the owner reads either. A filesystem
 * failure comes back as the typed failure the rest of the CLI uses.
 */
export function writeKeys(home: string, keys: KeysFile): AppError | undefined {
	const directory = keysDirectory(home)
	const path = keysPath(home)
	const temporary = join(directory, `.${KEYS_FILE}.${randomUUID()}.tmp`)
	const text = `${JSON.stringify(keys, null, "\t")}\n`
	const written = directoryStep(directory, () => {
		mkdirSync(directory, { recursive: true, mode: 0o700 })
		chmodSync(directory, 0o700)
		writeFileSync(temporary, text, { mode: 0o600 })
		renameSync(temporary, path)
	})
	if (written === undefined) return undefined
	if (isAppError(written)) {
		try {
			unlinkSync(temporary)
		} catch {
			// The temporary file is already gone or was never written: nothing to clean up.
		}
	}
	return written
}
