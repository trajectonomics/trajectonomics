/**
 * The relays a world can run. `sqlite` is the self-hosted Bun relay in none-auth mode, `sqlite-platform`
 * the same relay checking platform tokens, and `durable` the hosted Worker under `wrangler dev`.
 */
export type RelayKind = "sqlite" | "sqlite-platform" | "durable"

/** Whatever the kind needs to restore from: its backup directory, holding the backup file or tree. */
export type Backup = { readonly dir: string }

/** A whole-database restore, or (hosted relay only) one space's storage restored from the backup. */
export type RestoreScope =
	| { readonly kind: "all" }
	| { readonly kind: "space"; readonly spaceId: string }

/** One relay as a process: its address, its storage, and the backup and restore a journey drives. */
export type Relay = {
	readonly kind: RelayKind
	readonly url: string
	/** Every byte the relay stores, for the privacy search. */
	readonly storageDir: string
	logs(): string
	/** The backup files the privacy search must also read. */
	backupFiles(): string[]
	stop(): Promise<void>
	/** Same port, same storage. */
	restart(): Promise<void>
	takeBackup(): Promise<Backup>
	/** Stopped or running on entry; running on return. */
	restore(backup: Backup, scope: RestoreScope): Promise<void>
	/** Whether `restore` can put back one space without the rest (`false` for the self-hosted relay). */
	readonly restoresOneSpace: boolean
	/** Secrets the relay holds, which the world registers as privacy needles. Absent when it holds none. */
	secrets?(): readonly { readonly label: string; readonly text: string }[]
}
