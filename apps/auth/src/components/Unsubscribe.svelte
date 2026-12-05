<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { dictionaryFor, type Language, pagePath } from "../lib/language"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))
let view = $state<"loading" | "confirm" | "done" | "already" | "invalid" | "error">("loading")
let token = $state("")

onMount(() => {
	token = new URLSearchParams(window.location.search).get("t") ?? ""
	view = token === "" ? "invalid" : "confirm"
})

async function submit(event: SubmitEvent): Promise<void> {
	event.preventDefault()
	view = "loading"
	try {
		const response = await fetch("/api/marketing/unsubscribe", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ t: token }),
		})
		if (!response.ok) {
			const errorBody = (await response.json().catch(() => null)) as { error?: unknown } | null
			if (response.status === 400 && errorBody?.error === "invalid_token") {
				view = "invalid"
				return
			}
			throw new Error(`unsubscribe answered ${response.status}`)
		}
		const result = (await response.json()) as { alreadyUnsubscribed?: boolean }
		view = result.alreadyUnsubscribed === true ? "already" : "done"
	} catch {
		view = "error"
	}
}
</script>

<div class="panel">
	<h1 class="page-title">{words.unsubscribeTitle}</h1>
	{#if view === "loading"}
		<p class="muted" aria-live="polite">{words.unsubscribeWorking}</p>
	{:else if view === "confirm"}
		<p class="muted">{words.unsubscribeConfirm}</p>
		<form class="form" onsubmit={submit}>
			<button class="button button-primary" type="submit">{words.unsubscribeButton}</button>
		</form>
	{:else if view === "done"}
		<p class="status status-done" role="status">{words.unsubscribeDone}</p>
	{:else if view === "already"}
		<p class="status status-done" role="status">{words.unsubscribeAlready}</p>
	{:else if view === "invalid"}
		<p class="status status-denied" role="alert">{words.unsubscribeInvalid}</p>
		<p class="legal-links">
			<a href={pagePath(language, "account")}>{words.unsubscribeAccount}</a>
		</p>
	{:else}
		<p class="status status-denied" role="alert">{words.unsubscribeError}</p>
		<form class="form" onsubmit={submit}>
			<button class="button button-primary" type="submit">{words.loadRetry}</button>
		</form>
	{/if}
</div>
