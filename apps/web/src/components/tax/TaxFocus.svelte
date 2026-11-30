<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { ProjectionAllowances, ProjectionRun, Read } from "../../lib/contract"
import { dropLeadingMinus } from "../../lib/format/direction"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { taxFocusView } from "../../lib/view/tax/focus"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import ReadView from "../ui/ReadView.svelte"
import TaxBandTable from "./TaxBandTable.svelte"
import TaxRateFacts from "./TaxRateFacts.svelte"
import TaxRateSteps from "./TaxRateSteps.svelte"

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

/** The page's focus point: the year's marginal-rate steps, the tax owed written above them. */
let { read, allowances, filer = null, month, plan }: Props = $props()
const allowancesData = $derived(allowances?.ok === true ? allowances.data : null)
</script>

<ReadView {read} label={`The tax of ${plan}`}>
	{#snippet children(run)}
		{@const focus = taxFocusView(run, allowancesData, preferences.hidden, month, filer)}
		{#if focus}
			<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
			<FocusPoint label={focus.label} action={ONE_PLAN_MVP ? undefined : focus.action}>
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
						{#if focus.steps}
							<div class="flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:justify-center sm:gap-6">
								<div class="w-full max-w-md min-w-0">
									<TaxRateSteps steps={focus.steps} />
								</div>
								<TaxRateFacts steps={focus.steps} />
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
					{#if focus.steps}
						<p>Your rate {focus.steps.yourRate}.</p>
						<p>Top rate {focus.steps.topRate}.</p>
						{#if focus.steps.share !== null}
							<p>{focus.steps.share} of income paid in tax.</p>
						{/if}
						{#if focus.steps.next !== null}
							<p>
								<Money amount={focus.steps.next.amount} currency={focus.currency} /> more before {focus.steps.next.rate}.
							</p>
						{/if}
					{/if}
				{/snippet}
				{#snippet aside()}
					{#if focus.steps}<TaxBandTable steps={focus.steps.steps} currency={focus.currency} />{/if}
				{/snippet}
			</FocusPoint>
			{#if focus.sentence}
				<p class="mt-2 text-sm text-muted-foreground">{focus.sentence}</p>
			{/if}
		{/if}
	{/snippet}
</ReadView>
