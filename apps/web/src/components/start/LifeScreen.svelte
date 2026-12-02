<script lang="ts">
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { lifeModel } from "../../lib/view/start/life"
import { STOP_WORDS } from "../../lib/view/start/stop-words"
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"
import LifePanels from "./LifePanels.svelte"
import SavingOff from "./SavingOff.svelte"
import StopScene from "./StopScene.svelte"

interface Props {
	/** The Snapshot this page shows, read and ready. */
	snapshot: Snapshot
	/** Whether this page may write; the hosted Demo renders the screen with saving off. */
	editable: boolean
}

let { snapshot, editable }: Props = $props()
const model = $derived(lifeModel(snapshot, startAnswersOf(snapshot)))
</script>

<!-- Your life (design PR 12): the stored plan's timeline first, the way into the Dashboard, then the four pictures. -->
<div class="mx-auto flex min-h-dvh max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
	<header>
		<h1 class="text-3xl font-semibold tracking-tight">{W.lifeHeading}</h1>
	</header>
	<section class="rounded-lg border border-border bg-card p-4 sm:p-6" data-life-timeline>
		<StopScene timeline={model.timeline} padded={false} />
		<div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
			{#if model.stopped}
				<SiteLink
					href="/start/stop/"
					aria-label="Change your stop age"
					class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>{STOP_WORDS.change}</SiteLink
				>
			{:else}
				<p class="text-sm text-muted-foreground">{STOP_WORDS.noStopYet}</p>
				<SiteLink
					href="/start/stop/"
					class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>{STOP_WORDS.chooseStop}</SiteLink
				>
			{/if}
		</div>
	</section>
	{#if !editable}<SavingOff />{/if}
	<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
		<SiteLink href="/" class="{PRIMARY} inline-block">{W.openDashboard}</SiteLink>
		<SiteLink
			href="/start/you/"
			class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{W.changeAnswers}</SiteLink
		>
	</div>
	<LifePanels {model} />
</div>
