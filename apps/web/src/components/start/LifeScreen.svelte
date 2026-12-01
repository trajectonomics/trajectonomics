<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"
import SavingOff from "./SavingOff.svelte"

interface Props {
	/** Whether this page may write; the hosted Demo renders the screen with saving off. */
	editable: boolean
}

let { editable }: Props = $props()
</script>

<!-- Your life, before PR 12 brings the CLI's own picture: the final heading and the way into the Dashboard. -->
<div class="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-12">
	<header>
		<h1 class="text-3xl font-semibold tracking-tight">{W.lifeHeading}</h1>
	</header>
	{#if !editable}<SavingOff />{/if}
	<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
		<SiteLink href="/" class="{PRIMARY} inline-block">{W.openDashboard}</SiteLink>
		<SiteLink
			href="/start/you/"
			class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{W.changeAnswers}</SiteLink
		>
	</div>
</div>
