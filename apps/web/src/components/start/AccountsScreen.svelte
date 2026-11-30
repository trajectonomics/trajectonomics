<script lang="ts">
import { tick } from "svelte"
import { editSession } from "../../client/edit.svelte.js"
import { startEditable, startSession } from "../../client/start.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { storedNames } from "../../lib/view/plans/rows"
import { accountsView } from "../../lib/view/start/accounts"
import { forwardOf } from "../../lib/view/start/forward"
import { type TileId, tileOf } from "../../lib/view/start/tiles"
import { addedTo, START_WORDS as W } from "../../lib/view/start/words"
import AccountForm from "../start/AccountForm.svelte"
import AddedAccounts from "../start/AddedAccounts.svelte"
import ForwardLinks from "../start/ForwardLinks.svelte"
import NetWorthFigure from "../start/NetWorthFigure.svelte"
import StartSteps from "../start/StartSteps.svelte"
import TileGroups from "../start/TileGroups.svelte"
import ReadView from "../ui/ReadView.svelte"

interface Props {
	/** The Snapshot the screen reads: the open accounts and the CLI's net worth. */
	snapshot: Snapshot
}

let { snapshot }: Props = $props()
const view = $derived(accountsView(snapshot))
const forward = $derived(forwardOf(storedNames(snapshot).length, view.rows.length > 0))
const chosen = $derived(startSession.tile === null ? null : tileOf(startSession.tile))
const canSave = $derived(startEditable() && !editSession.busy && !editSession.savedUnread)
let root: HTMLDivElement | undefined = $state()

/** The element the given selector names inside this screen, for focus after an answer. */
function focusOn(selector: string): void {
	void tick().then(() => root?.querySelector<HTMLElement>(selector)?.focus())
}

/** Sends the open draft, then moves focus to the first bad field or to the tile Add made its account under. */
async function submit(): Promise<void> {
	const used = startSession.tile
	const outcome = await startSession.add(snapshot.params.asOf, view.names)
	if (outcome === "invalid") focusOn('[aria-invalid="true"]')
	else if (outcome === "added" && used !== null && !editSession.savedUnread)
		focusOn(`#start-tile-${used}`)
}

/** Closes the form and hands focus back to the tile it was opened from. */
function close(): void {
	const used = startSession.tile
	startSession.close()
	if (used !== null) focusOn(`#start-tile-${used}`)
}

// Leaving the screen forgets the draft, but not the visit's `accountsSeen`.
$effect(() => () => startSession.reset())
</script>

<div bind:this={root} class="max-w-2xl space-y-5">
	<StartSteps current="accounts" />
	{#if view.total !== null}
		<NetWorthFigure total={view.total} />
	{:else if view.netWorthFailure !== null}
		<ReadView read={view.netWorthFailure} label={W.netWorth}>
			{#snippet children()}{/snippet}
		</ReadView>
	{/if}
	{#if view.rows.length > 0}<AddedAccounts rows={view.rows} />{/if}
	<p role="status" class="text-sm text-muted-foreground"
		>{startSession.added === null ? "" : addedTo(startSession.added)}</p
	>
	<hr class="border-border" />
	<p class="text-sm">{W.accountsIntro}</p>
	{#if view.accountsFailure !== null}
		<ReadView read={view.accountsFailure} label="Accounts">
			{#snippet children()}{/snippet}
		</ReadView>
	{:else}
		<TileGroups chosen={startSession.tile} onChoose={(id: TileId) => startSession.choose(id, view.names)} />
		{#if chosen !== null}
			<AccountForm
				tile={chosen}
				name={startSession.name}
				value={startSession.value}
				problems={startSession.problems}
				refusal={startSession.refusal}
				busy={editSession.busy}
				{canSave}
				editable={startEditable()}
				onName={(value) => startSession.setName(value)}
				onValue={(value) => startSession.setValue(value)}
				onSubmit={submit}
				onClose={close}
			/>
		{/if}
	{/if}
	<ForwardLinks {forward} formOpen={chosen !== null} />
</div>
