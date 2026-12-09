import { RelayChild } from "./relay-child"

/** A self-hosted relay as a process: its address, its logs, and the backup and restore commands (`apps/relay/AGENTS.md`). */
export type BunRelay = {
	readonly url: string
	readonly port: number
	/** The data directory: the relay's ciphertext, its state and its lock. */
	readonly storageDir: string
	logs(): string
	/** Stops the process; a second stop is a no-op. */
	stop(): Promise<void>
	/** Stops the process if it runs, then starts it on the same port and data directory. */
	restart(): Promise<void>
	/** Writes a consistent copy of the data directory while the relay runs. */
	backup(file: string): Promise<void>
	/** Puts a backup back. The relay must be stopped. */
	restore(file: string): Promise<void>
	/** The backup files this relay has written, so the privacy search reads them too. */
	backupFiles(): string[]
}

export type BunRelayOptions = {
	readonly dataDir: string
	readonly token: string
	readonly port?: number
}

/** Starts `bun apps/relay/src/bun/cli.ts serve` on `dataDir` and resolves once it prints its address. */
export async function startBunRelay(options: BunRelayOptions): Promise<BunRelay> {
	const child = new RelayChild({
		dataDir: options.dataDir,
		token: options.token,
		port: options.port ?? 0,
	})
	const backups: string[] = []
	await child.start()
	return {
		url: child.url,
		port: child.port,
		storageDir: options.dataDir,
		logs: () => child.logs.text(),
		stop: () => child.stop(),
		restart: async () => {
			await child.stop()
			await child.start()
		},
		backup: async (file) => {
			await child.cli(["backup", file])
			backups.push(file)
		},
		restore: async (file) => {
			if (child.running) throw new Error("restore needs the relay stopped; stop it first")
			await child.cli(["restore", file])
		},
		backupFiles: () => [...backups],
	}
}
