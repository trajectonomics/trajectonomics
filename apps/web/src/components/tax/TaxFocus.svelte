<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionAllowances, ProjectionRun, Read } from "../../lib/contract"
import { dropLeadingMinus } from "../../lib/format/direction"
import { taxFocusView } from "../../lib/view/tax/focus"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import ReadView from "../ui/ReadView.svelte"
import TaxPyramid from "./TaxPyramid.svelte"
import TaxPyramidFacts from "./TaxPyramidFacts.svelte"

interface Props {
	read: Read<ProjectionRun>
	/** The plan's allowances read, when the Snapshot has one: it states the tax a person could still save. */
	allowances?: Read<ProjectionAllowances> | undefined
	/** The Filer of the Return on screen; null for a plan's one Return, or before a separate filing chooses one. */
	filer?: string | null
	/** The viewing month the page shows, `YYYY-MM`. */
	month: string
	/** The plan the tax is of, which names the Read in an error. */
	plan: string
}

/** The page's focus point: the year's brackets stacked by rate, the tax owed written on them. */
let { read, allowances, filer = null, month, plan }: Props = $props()
const allowancesData = $derived(allowances?.ok === true ? allowances.data : null)
</script>

<ReadView {read} label={`The tax of ${plan}`}>
	{#snippet children(run)}
		{@const focus = taxFocusView(run, allowancesData, preferences.hidden, month, filer)}
		{#if focus}
			<FocusPoint label={focus.label} action={focus.action}>
				{#snippet visual(tone)}
					<div class="flex flex-col gap-3">
						<div class="flex justify-end">
							<FocusAnswer {tone}>
								{#if focus.refund}<span
										class="mr-2 align-middle text-base font-medium text-muted-foreground"
										>Refund</span
									>{/if}<Money
									amount={focus.refund ? dropLeadingMinus(focus.owed) : focus.owed}
									currency={focus.currency}
									compact
								/>
							</FocusAnswer>
						</div>
						{#if focus.pyramid}
							<div class="flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:justify-center sm:gap-6">
								<div class="w-full max-w-sm min-w-0">
									<TaxPyramid pyramid={focus.pyramid} currency={focus.currency} />
								</div>
								<TaxPyramidFacts pyramid={focus.pyramid} />
							</div>
						{:else}
							<div class="h-px w-full bg-foreground/30"></div>
						{/if}
						<div class="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
							<span>Due {focus.due}</span>
						</div>
					</div>
				{/snippet}
				{#snippet sr()}
					{#if focus.pyramid}
						{#if focus.pyramid.topRate !== null}<p>Top rate {focus.pyramid.topRate}.</p>{/if}
						{#if focus.pyramid.share !== null}
							<p>{focus.pyramid.share} of income paid in tax.</p>
						{/if}
						{#each [...focus.pyramid.bands].reverse() as band (band.key)}
							<p>
							{band.rate} from <Money amount={band.from} compact />{band.upTo === null ? " and above" : ""}:
							<Money amount={band.income} currency={focus.currency} />
							</p>
						{/each}
					{/if}
				{/snippet}
			</FocusPoint>
			{#if focus.sentence}
				<p class="mt-2 text-sm text-muted-foreground">{focus.sentence}</p>
			{/if}
		{/if}
	{/snippet}
</ReadView>
