<script lang="ts">
import type { Snapshot } from "../../lib/contract"
import { chooseScenario } from "../../lib/view/plan"
import EmptyState from "../ui/EmptyState.svelte"
import WithdrawalsPlan from "./WithdrawalsPlan.svelte"

interface Props {
	snapshot: Snapshot
	/** The plan the address bar asks for. */
	scenario: string
	/** The viewing month the page shows, `YYYY-MM` (web ADR 0033). */
	month: string
	terms: string
	onTerms: (value: string) => void
}

let { snapshot, scenario, month, terms, onTerms }: Props = $props()
const name = $derived(chooseScenario(snapshot.params.scenarios, scenario))
</script>

{#if name === null}
	<EmptyState title="No plan to read" />
{:else}
	<WithdrawalsPlan {snapshot} {name} {month} {terms} {onTerms} />
{/if}
