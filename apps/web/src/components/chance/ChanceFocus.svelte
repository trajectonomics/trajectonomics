<script lang="ts">
import type { ProjectionChance, Read } from "../../lib/contract"
import { chanceFocusView } from "../../lib/view/chance/focus"
import { chanceHowWords } from "../../lib/view/chance/how"
import { chanceViewOf } from "../../lib/view/chance/page"
import ChanceSource from "../assumptions/ChanceSource.svelte"
import ChanceGrid from "../overview/ChanceGrid.svelte"
import Fact from "../projection/Fact.svelte"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import FocusPoint from "../ui/FocusPoint.svelte"
import InfoTip from "../ui/InfoTip.svelte"
import ReadView from "../ui/ReadView.svelte"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	read: Read<ProjectionChance>
	/** The plan the chance is of, which names the Read in an error. */
	plan: string
}

/** The page's focus point: one square per market path, the lasting ones filled, and the chance beside them. */
let { read, plan }: Props = $props()
</script>

<ReadView {read} label={`Chance of success for ${plan}`}>
	{#snippet children(data)}
		{@const focus = chanceFocusView(data)}
		{@const view = chanceViewOf(data)}
		<FocusPoint label={focus.label}>
			{#snippet visual(tone)}
				<div class="flex min-h-[200px] w-full flex-col justify-center gap-2">
					<ChanceGrid counts={focus} size="lg" />
					<div class="flex items-baseline justify-between gap-2">
						<div class="flex min-w-0 items-baseline gap-1">
							<p class="min-w-0 text-xs text-muted-foreground tabular-nums">
								To {focus.endYear} · {focus.succeeded} of {focus.paths}
							</p>
							<InfoTip label="How the chance is worked out">
								<p>{chanceHowWords(focus, view.definition.seed)}</p>
								<dl class="mt-3 grid gap-x-6 gap-y-3">
									<Fact label="Seed"><code class="font-mono">{view.definition.seed}</code></Fact>
									<Fact label="Return model">
										<code class="font-mono break-all">{view.definition.modelId}</code>
									</Fact>
								</dl>
								<div class="mt-3"><ChanceSource source={view.source} /></div>
								<p class="mt-3 text-sm text-muted-foreground">
									Change the returns, the swings, the paths or the seed on <SiteLink
										href="/settings/assumptions/"
										class="underline">Assumptions</SiteLink
									>.
								</p>
								{#if view.notes.length > 0}
									<ul class="mt-3 list-disc space-y-1 pl-5">
										{#each view.notes as note (note)}
											<li data-cli>{note}</li>
										{/each}
									</ul>
								{/if}
							</InfoTip>
						</div>
						<FocusAnswer {tone}>{focus.share}</FocusAnswer>
					</div>
				</div>
			{/snippet}
		</FocusPoint>
	{/snippet}
</ReadView>
