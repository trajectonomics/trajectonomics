<script lang="ts">
import type { PnlLine } from "../../lib/view/ledger/pnl"
import type { IconName } from "../../lib/view/routes"
import DataTable from "../ui/DataTable.svelte"
import EmptyState from "../ui/EmptyState.svelte"
import Money from "../ui/Money.svelte"
import type { Column } from "../ui/table-types"

interface Props {
	caption: string
	/** The caption's icon: income and expense each draw their own. */
	icon: IconName
	lines: readonly PnlLine[]
	empty: string
}

let { caption, icon, lines, empty }: Props = $props()

const columns: Column<PnlLine>[] = [
	{ key: "account", header: "Account", cell: accountCell },
	{ key: "amount", header: "Amount", numeric: true, cell: amountCell },
]
</script>

{#snippet accountCell(line: PnlLine)}{line.account}{/snippet}
{#snippet amountCell(line: PnlLine)}<Money amount={line.amount} currency={line.currency} />{/snippet}

{#if lines.length === 0}
	<EmptyState title={empty} />
{:else}
	<DataTable {caption} {icon} rows={lines} rowKey={(line) => line.key} {columns} />
{/if}
