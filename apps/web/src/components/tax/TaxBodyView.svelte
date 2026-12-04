<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import type { PersonNames } from "../../lib/view/item-names"
import {
	addLevyCommand,
	assumptionLines,
	currentCarryIn,
	returnOf,
	returnsOf,
	taxBodyOf,
	taxStatusWords,
	taxYearFor,
} from "../../lib/view/tax"
import { returnLabel } from "../../lib/view/tax-settings/return-name"
import { monthOf } from "../../lib/view/viewing-date/month"
import Badge from "../ui/Badge.svelte"
import EmptyState from "../ui/EmptyState.svelte"
import SiteLink from "../ui/SiteLink.svelte"
import CarryInTable from "./CarryInTable.svelte"
import TaxNotes from "./TaxNotes.svelte"
import TaxReturnBody from "./TaxReturnBody.svelte"
import TaxReturnSwitch from "./TaxReturnSwitch.svelte"

interface Props {
	name: string
	run: ProjectionRun
	/** The household's people, so a Return is named by the role the CLI states ("You", "Your partner"), never by id. */
	people: PersonNames
	claimsHolder: string | null
	/** The Filer of the Return on screen; empty opens on the first Return, the holder's (cli ADR-0075). */
	chosen: string
	onReturn: (value: string) => unknown
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
}

let { name, run, people, claimsHolder, chosen, onReturn, month }: Props = $props()
const asOf = $derived(run.asOf)
const asOfMonth = $derived(monthOf(asOf))
const body = $derived(taxBodyOf(run.taxYears, run.tax, month, asOfMonth, asOf))
const returns = $derived(returnsOf(run.taxYears))
/** Two or more Filers mean the plan files separately: one Return each, and a switch between them. */
const separate = $derived(returns.length > 1)
const picked = $derived(separate ? returnOf(returns, chosen) : null)
const shown = $derived(
	picked === null ? body : taxBodyOf(picked.years, run.tax, month, asOfMonth, asOf),
)
const filers = $derived(returns.map((one) => one.filer))
const options = $derived(
	returns.map((one) => ({
		value: one.filer,
		label: returnLabel(one.filer, people, claimsHolder, filers).text,
	})),
)
const years = $derived(picked?.years ?? run.taxYears)
/** The year the viewing month picks, and its Carry-in record only when that year holds the As-of. */
const carry = $derived(
	currentCarryIn(
		run.carryIn ?? [],
		taxYearFor(month, years, asOf),
		shown.kind === "levies" && shown.current?.current === true,
	),
)
const assumptions = $derived(assumptionLines(years))
</script>

<!-- One plan's projection as the Tax page shows it: the tax year in view, then the notes and its Carry-in. -->
<div class="space-y-8">
	<div class="flex flex-wrap items-center gap-2">
		<Badge>{taxStatusWords(run.tax)}</Badge>
		<TaxNotes notes={run.notes} />
	</div>
	{#if separate}
		<TaxReturnSwitch {options} value={picked?.filer ?? ""} onChange={onReturn} />
	{/if}
	{#if shown.kind === "no-levy"}
		<EmptyState title="No tax rules in this plan">
			<p>Its figures are before tax, because the plan has no tax rules. Add Thailand's with:</p>
			<pre class="mt-3 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs text-foreground"><code>{addLevyCommand(name)}</code></pre>
		</EmptyState>
	{:else}
		<TaxReturnBody body={shown} currency={run.currency} />
		<p>
			<SiteLink
				href="/projection/?items=tax"
				class="rounded-md font-medium text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>Tax across every year →</SiteLink>
		</p>
	{/if}
	{#if carry.length > 0}
		<CarryInTable rows={carry} currency={run.currency} />
	{/if}
	{#if assumptions.length > 0}
		<section class="space-y-2">
			<h3 class="text-sm font-medium">Assumptions</h3>
			<p class="text-sm text-muted-foreground">Tax figures used whose source is not yet confirmed.</p>
			<ul class="list-disc space-y-1 pl-5 text-sm">
				{#each assumptions as line (line.key)}
					<li><code class="font-mono text-xs">{line.path}</code>: <span data-cli>{line.note}</span> {line.used}</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
