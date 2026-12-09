import { join } from "node:path"
import type { Backup, Relay, RestoreScope } from "./relay"
import { RelayChild } from "./relay-child"
import type { RelayAuth, RelaySettings } from "./relay-env"
import { makeTempDir } from "./temp"

/** A self-hosted relay as a process: its address, its logs, and the backup and restore commands (`apps/relay/AGENTS.md`). */
export type BunRelay = Relay & { readonly port: number }

export type BunRelayOptions =
	| {
			readonly dataDir: string
			readonly auth: "none"
			readonly token: string
			readonly port?: number
	  }
	| {
			readonly dataDir: string
			readonly auth: "platform"
			readonly issuer: string
			readonly audience: string
			readonly port?: number
	  }

/** Starts `bun apps/relay/src/bun/cli.ts serve` on `dataDir` and resolves once it prints its address. */
export async function startBunRelay(options: BunRelayOptions): Promise<BunRelay> {
	const auth: RelayAuth =
		options.auth === "platform"
			? { mode: "platform", issuer: options.issuer, audience: options.audience }
			: { mode: "none", token: options.token }
	const settings: RelaySettings = { dataDir: options.dataDir, auth, port: options.port ?? 0 }
	const child = new RelayChild(settings)
	const backups: string[] = []
	await child.start()
	const relay: BunRelay = {
		kind: options.auth === "platform" ? "sqlite-platform" : "sqlite",
		url: child.url,
		port: child.port,
		storageDir: options.dataDir,
		logs: () => child.logs.text(),
		stop: () => child.stop(),
		restart: async () => {
			await child.stop()
			await child.start()
		},
		takeBackup: async () => {
			const dir = makeTempDir("relay-backup")
			const file = join(dir, "relay.backup")
			await child.cli(["backup", file])
			backups.push(file)
			return { dir }
		},
		restore: (backup, scope) => restoreBun(child, backup, scope),
		backupFiles: () => [...backups],
		restoresOneSpace: false,
	}
	return relay
}

/** Stops the relay, puts a backup back and starts it again. A space scope has no whole-database form. */
async function restoreBun(child: RelayChild, backup: Backup, scope: RestoreScope): Promise<void> {
	if (scope.kind === "space") {
		throw new Error("the self-hosted relay restores only whole databases, not one space")
	}
	await child.stop()
	try {
		await child.cli(["restore", join(backup.dir, "relay.backup")])
	} finally {
		await child.start()
	}
}
