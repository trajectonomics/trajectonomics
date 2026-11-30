<script lang="ts">
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { GroupKey } from "../../lib/view/tax-settings/groups"
import type { NotStated } from "../../lib/view/tax-settings/not-stated"
import Icon from "../ui/Icon.svelte"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	items: readonly NotStated[]
	/** Opens the drawer on the group that holds the item; absent when the page changes nothing. */
	onEdit?: ((group: GroupKey) => void) | undefined
	disabled: boolean
	/** True after a holder swap: a flat class waits for `--from-stored`, and only a contribution Flow links out. */
	locked?: boolean
}

let { items, onEdit, disabled, locked = false }: Props = $props()
const button =
	"rounded-md border border-border bg-card px-3 py-1.5 text-left text-sm text-foreground outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
</script>

<!-- What the plan does not state: each deduction class `traj` reports as not stated, opening the same drawer as its group's card. -->
{#if items.length > 0}
	<section aria-labelledby="tax-not-stated" class="space-y-3">
		<h3 id="tax-not-stated" class="flex items-center gap-1.5 text-sm font-semibold">
			<Icon name="target" class="size-4 text-accent" />Not in your plan yet
		</h3>
		<p class="text-sm text-muted-foreground">The tax figures leave these out until you state them.</p>
		<ul class="flex flex-wrap gap-2">
			{#each items as item (item.class)}
				<li>
					{#if item.place === "flows"}
						<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051). -->
						{#if ONE_PLAN_MVP}
							<span class="inline-block rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground">{item.label} (a contribution Flow)</span>
						{:else}
							<SiteLink href="/optimize/allowances/" class="inline-block rounded-md border border-border px-3 py-1.5 text-sm underline">{item.label} (a contribution Flow)</SiteLink>
						{/if}
					{:else if onEdit && item.place !== null}
						{@const group = item.place}
						<button type="button" disabled={disabled || locked} onclick={() => onEdit(group)} class={button}>{item.label}</button>
					{:else}
						<span class="inline-block rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground">{item.label}</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
