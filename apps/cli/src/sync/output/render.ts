/** The init result without its recovery key: the blocks print the key on its own line (ADR-0095 §2). */
export function withoutRecoveryKey(data: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(Object.entries(data).filter(([key]) => key !== "recoveryKey"))
}

/** Human blocks for `sync init`: the recovery key, shown once, and where the account key is kept. */
export function initBlocks(data: Record<string, unknown>): string[] {
	const key = data["recoveryKey"]
	const shown =
		typeof key === "string" ? [`${key}\nWrite this recovery key down now: it is shown once.`] : []
	return [...shown, "The account key is kept in sync/keys.json, protected only by the file's mode."]
}

/** Human blocks for `sync pull`: one line naming the devices whose comparison disagreed (ADR-0095 §9). */
export function disagreeBlocks(data: Record<string, unknown>): string[] {
	const devices = data["disagree"]
	if (!Array.isArray(devices) || devices.length === 0) return []
	return [`devices-disagree: ${devices.map(String).join(", ")}`]
}

/** The line a run prints once for each space whose deletion it accepted, naming that space. */
export function deletedSpaceLine(spaceId: string): string {
	return `The owner deleted synced space ${spaceId}, so sync for it has stopped. Nothing more is sent to or pulled from the relay.`
}

/** Human blocks for `sync pull` and `sync push`: one line per space deleted this run, and no line on later runs. */
export function deletedBlocks(data: Record<string, unknown>): string[] {
	const spaces = data["deleted_spaces"]
	if (!Array.isArray(spaces) || spaces.length === 0) return []
	return spaces.map((spaceId) => deletedSpaceLine(String(spaceId)))
}
