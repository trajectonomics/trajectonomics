import type { Snapshot } from "../lib/contract"
import { SNAPSHOT_PATH, snapshotUrl } from "../lib/view/snapshot-url"
import { LOADING, type SnapshotState } from "../lib/view/state"
import { snapshotLoader } from "./browser"
import { dropStaleRetryBase } from "./setup-retry.svelte.js"

/** The Snapshot state as a reactive value. The loader in `browser.ts` is the only reader of the file. */
class SnapshotStore {
	state = $state<SnapshotState>(LOADING)
}

const store = new SnapshotStore()
snapshotLoader.subscribe(() => {
	const next = snapshotLoader.current()
	store.state = next
	if (next.status === "ready") dropStaleRetryBase(next.snapshot)
})

/** The Snapshot this page shows: loading, missing, invalid or ready. */
export function currentSnapshot(): SnapshotState {
	return store.state
}

/** Shows the Snapshot a query string names. Each file is read once; a second call for the same one does nothing. */
export function loadSnapshot(search: string): void {
	void snapshotLoader.load(snapshotUrl(search))
}

/** Shows the Snapshot an Edit answered with: the one the server re-read after the write. */
export function replaceSnapshot(snapshot: Snapshot): void {
	snapshotLoader.replace({ status: "ready", url: SNAPSHOT_PATH, snapshot })
	dropStaleRetryBase(snapshot)
}
