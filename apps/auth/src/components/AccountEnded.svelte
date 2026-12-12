<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { dictionaryFor, type Language, pagePath } from "../lib/language"

let {
	language,
	outcome,
	onreload,
}: { language: Language; outcome: "signed-out" | "unconfirmed"; onreload: () => void } = $props()
const words = $derived(dictionaryFor(language))

let alert: HTMLParagraphElement | undefined = $state()

onMount(() => {
	alert?.focus()
})
</script>

<div class="panel">
	<h1 class="page-title">{words.accountTitle}</h1>
	<p class="form-message" role="alert" tabindex="-1" bind:this={alert}>
		{outcome === "signed-out" ? words.accountDeleteSignedOut : words.accountDeleteUnconfirmed}
	</p>
	{#if outcome === "signed-out"}
		<p class="legal-links"><a href={pagePath(language, "sign-in")}>{words.signInTitle}</a></p>
	{:else}
		<button class="button button-secondary" type="button" onclick={onreload}>
			{words.accountDeleteReload}
		</button>
	{/if}
</div>
