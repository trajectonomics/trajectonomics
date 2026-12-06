<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount, untrack } from "svelte"
import { readSession, startLine, startPasskey, startSocial } from "../client/auth"
import { authorizeHref } from "../client/navigation"
import { type SignInMethod, signInOptions } from "../core/sign-in-options"
import { dictionaryFor, type Language, pagePath } from "../lib/language"
import { safeNextPath } from "../lib/next"
import { isExpiredSignedOAuthSearch } from "../lib/oauth-search"
import { signInRetryPath } from "../lib/sign-in-retry"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))
let next = $state(untrack(() => pagePath(language, "account")))
let message = $state("")
let busy = $state(false)
let deleted = $state(false)
let cancelled = $state(false)
let lineNoEmail = $state(false)
let expired = $state(false)
let query = $state("")
// The Worker writes these on `<html>` (ADR 0007): the visitor's country and whether LINE exists.
let country = $state<string | null>(null)
let lineConfigured = $state(false)
// The prerendered page cannot know either attribute, so a Coming-soon method waits until they are
// read: otherwise every visitor, a non-Thai one or one where LINE works, would see it first.
let attributesRead = $state(false)
let clientId = $state<string | null>(null)
let moreOpen = $state(false)
const options = $derived(signInOptions({ clientId, country, lineConfigured }))

onMount(() => {
	void load()
})

async function load(): Promise<void> {
	const params = new URLSearchParams(window.location.search)
	next = safeNextPath(params.get("next")) ?? pagePath(language, "account")
	deleted = params.has("deleted")
	// LINE is the one provider whose account can arrive without an email; that failure has its
	// own words, so it does not read as a cancellation. Better Auth appends its code to the retry
	// path, which may already carry `error=1`, so every value is read.
	const errors = params.getAll("error")
	lineNoEmail = errors.includes("email_not_found")
	cancelled = !lineNoEmail && errors.length > 0
	clientId = params.get("client_id")
	const dataset = document.documentElement.dataset
	country = dataset["country"] ?? null
	lineConfigured = dataset["signInLine"] === "on"
	attributesRead = true
	query = window.location.search
	// The provider signs the flow for ten minutes. An older one cannot be resumed, so the page says
	// so instead of offering a button that is certain to fail. The server's clock decides, because a
	// device clock that runs fast would otherwise reject a valid flow.
	try {
		expired = isExpiredSignedOAuthSearch(query, (await readSession()).serverNowMs)
	} catch {
		expired = isExpiredSignedOAuthSearch(query, null)
	}
}

function label(method: SignInMethod): string {
	switch (method) {
		case "line-th":
			return words.signInLine
		case "google":
			return words.signInGoogle
		case "github":
			return words.signInGithub
		case "passkey":
			return words.signInPasskey
	}
}

async function run(method: SignInMethod): Promise<void> {
	if (method === "passkey") return passkey()
	message = ""
	busy = true
	try {
		const { pathname, search } = window.location
		const retry = signInRetryPath(pathname, search)
		if (method === "line-th") await startLine(next, retry)
		else await startSocial(method, next, retry)
	} catch {
		message = expired ? words.flowExpired : words.signInError
		busy = false
	}
}

async function passkey(): Promise<void> {
	message = ""
	busy = true
	try {
		// With a signed query the provider's own after-hook resumes the flow and answers with the
		// address to continue to; navigating back to the signed link would re-run `prompt=login`.
		const resumed = await startPasskey()
		window.location.assign(resumed ?? authorizeHref(query, next))
	} catch {
		message = expired ? words.flowExpired : words.signInPasskeyError
		busy = false
	}
}
</script>

<div class="panel">
	<h1 class="page-title">{words.signInTitle}</h1>
	{#if deleted}
		<p class="status status-done" role="status"><span aria-hidden="true">✓</span> {words.signInDeleted}</p>
	{/if}
	{#if cancelled}
		<p class="form-message" role="alert">{words.signInCancelled}</p>
	{/if}
	{#if expired}
		<p class="form-message" role="alert">{words.flowExpired}</p>
	{:else}
		<div class="button-stack">
			{#each options.main as method, index (method)}
				<button
					class="button {index === 0 ? 'button-primary' : 'button-secondary'}"
					type="button"
					onclick={() => run(method)}
					disabled={busy}
				>
					{label(method)}
				</button>
			{/each}
			<!-- A method whose channel is not set up yet: visible, labelled, and not pressable. -->
			{#if attributesRead}
				{#each options.soon as method (method)}
					<button class="button button-secondary" type="button" disabled>
						{label(method)} <span class="badge-soon">{words.signInSoon}</span>
					</button>
				{/each}
			{/if}
			{#if options.more.length > 0}
				<button
					class="button button-secondary"
					type="button"
					aria-expanded={moreOpen}
					onclick={() => (moreOpen = !moreOpen)}
					disabled={busy}
				>
					{words.signInMore}
				</button>
				{#if moreOpen}
					{#each options.more as method (method)}
						<button
							class="button button-secondary"
							type="button"
							onclick={() => run(method)}
							disabled={busy}
						>
							{label(method)}
						</button>
					{/each}
				{/if}
			{/if}
		</div>
	{/if}
	{#if message !== ""}
		<p class="form-message" role="alert">{message}</p>
	{/if}
	{#if lineNoEmail}
		<p class="form-message" role="alert">{words.signInLineNoEmail}</p>
	{/if}
</div>
