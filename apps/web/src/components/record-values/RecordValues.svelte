<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import { valueSheetSession } from "../../client/record-values.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { editsShown } from "../../lib/edit/shown"
import { valueSheet } from "../../lib/view/record-values/sheet"
import ImportHistory from "../import-values/ImportHistory.svelte"
import ValueSheet from "./ValueSheet.svelte"

interface Props {
	snapshot: Snapshot
	/** A page that offers only today's values leaves out the balance-history wizard. */
	importShown?: boolean
}

let { snapshot, importShown = true }: Props = $props()
const sheet = $derived(valueSheet(snapshot))
const shown = $derived(editsShown(editSession.token, currentSearch()))
// The sheet's open flag lives for the tab, and two pages offer it: leaving a page closes it, so the next one
// never opens with the modal already up. What was typed stays.
$effect(() => () => {
	valueSheetSession.open = false
})
</script>

<!-- The buttons that open the sheet and the import wizard. The sheet is the Dashboard's first write to the ledger, so it shows only where an Edit does. -->
{#if shown && sheet}
	<div class="flex flex-wrap justify-end gap-2">
		<button
			type="button"
			onclick={() => valueSheetSession.show(sheet.asOf)}
			class="rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			Record today's values
		</button>
		{#if importShown}<ImportHistory {sheet} />{/if}
	</div>
	<ValueSheet {sheet} />
{/if}
