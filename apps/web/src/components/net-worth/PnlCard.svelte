<script lang="ts">
import type { Read } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { PnlView } from "../../lib/view/overview/pnl"
import CardDetails from "../overview/CardDetails.svelte"
import Card from "../ui/Card.svelte"
import ReadView from "../ui/ReadView.svelte"
import PnlCardBody from "./PnlCardBody.svelte"

interface Props {
	/** The Read of the figures. Absent while loading or at a future month. */
	pnl?: Read<PnlView> | undefined
	/** The card's heading. Check in keeps the year-to-date words. */
	title?: string
	/** The month's read has not landed yet. */
	loading?: boolean
	/** A note in place of figures, such as a future month. */
	note?: string | null | undefined
	/** A failed read may be asked for again. */
	onRetry?: (() => void) | null | undefined
}

let {
	pnl,
	title = "Profit and loss, year to date",
	loading = false,
	note = null,
	onRetry = null,
}: Props = $props()
/** The CLI's note, which explains a total it does not state; it belongs in Details, never on the face. */
const cliNote = $derived(pnl?.ok ? pnl.data.note : null)
</script>

{#snippet pnlDetails()}<CardDetails notes={cliNote ? [cliNote] : []} />{/snippet}

<!-- Profit and loss for the month: the CLI's figures, or the state of this month's read. -->
<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051). -->
<Card
	quiet
	{title}
	href={ONE_PLAN_MVP ? undefined : "/ledger/"}
	argv={pnl?.argv}
	details={cliNote ? pnlDetails : undefined}
>
	{#if loading}
		<p role="status" data-pnl-loading class="text-sm text-muted-foreground">
			Reading the profit and loss…
		</p>
	{:else if note !== null}
		<p data-pnl-note class="text-sm text-muted-foreground">{note}</p>
	{:else if pnl !== undefined}
		<ReadView read={pnl} label="Profit and loss">
			{#snippet children(view)}
				<PnlCardBody {view} />
			{/snippet}
		</ReadView>
		{#if !pnl.ok && onRetry !== null}
			<button
				type="button"
				data-pnl-retry
				onclick={onRetry}
				class="mt-3 rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				Try again
			</button>
		{/if}
	{/if}
</Card>
