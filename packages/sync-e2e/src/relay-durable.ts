import { cpSync, existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { randomHex } from "./random"
import type { Backup, Relay, RestoreScope } from "./relay"
import { spaceIdsOf } from "./relay-api"
import { DurableChild } from "./relay-durable-child"
import { markRestored, replaceAllStorage, replaceSpaceObject } from "./relay-durable-restore"
import { makeTempDir } from "./temp"

export type DurableRelayOptions = {
	readonly storageDir: string
	readonly issuer: string
	readonly audience: string
	/** The world's platform token, for learning the account's spaces after a whole restore. */
	readonly token: string
	/** The account the token names. */
	readonly account: string
}

/**
 * The hosted relay under `wrangler dev` (`apps/relay/wrangler.jsonc`), in platform mode with the test
 * hook on. `wrangler dev` has no point-in-time recovery, so a backup is a copy of its persisted state
 * taken while it is stopped, and a restore puts the files back and marks the objects restored.
 */
export async function startDurableRelay(options: DurableRelayOptions): Promise<Relay> {
	const adminToken = randomHex(16)
	const child = new DurableChild({
		storageDir: options.storageDir,
		issuer: options.issuer,
		audience: options.audience,
		adminToken,
	})
	const backupDirs: string[] = []
	await child.start()
	return {
		kind: "durable",
		url: child.url,
		storageDir: options.storageDir,
		logs: () => child.logs.text(),
		backupFiles: () => backupDirs.flatMap((dir) => filesUnder(dir)),
		stop: () => child.stop(),
		restart: async () => {
			await child.stop()
			await child.start()
		},
		takeBackup: async () => {
			await child.stop()
			try {
				const parent = makeTempDir("relay-backup")
				const dir = join(parent, "copy")
				cpSync(options.storageDir, dir, { recursive: true })
				backupDirs.push(dir)
				return { dir }
			} finally {
				await child.start()
			}
		},
		restore: (backup, scope) => restoreDurable(child, options, adminToken, backup, scope),
		restoresOneSpace: true,
		secrets: () => [{ label: "admin token", text: adminToken }],
	}
}

/** Stops the relay, puts the backup's files back, restarts, and marks what was restored. */
async function restoreDurable(
	child: DurableChild,
	options: DurableRelayOptions,
	adminToken: string,
	backup: Backup,
	scope: RestoreScope,
): Promise<void> {
	await child.stop()
	try {
		if (scope.kind === "space") replaceSpaceObject(options.storageDir, backup.dir)
		else replaceAllStorage(options.storageDir, backup.dir)
	} finally {
		await child.start()
	}
	if (scope.kind === "space") {
		await markRestored(child.url, adminToken, "space", scope.spaceId)
		return
	}
	const spaceIds = await spaceIdsOf(child.url, options.token)
	await markRestored(child.url, adminToken, "account", options.account)
	for (const spaceId of spaceIds) {
		await markRestored(child.url, adminToken, "space", spaceId)
	}
}

/** Every file under `dir`, at any depth. A missing directory reads as no files. */
function filesUnder(dir: string): string[] {
	if (!existsSync(dir)) return []
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		return entry.isDirectory() ? filesUnder(path) : [path]
	})
}
