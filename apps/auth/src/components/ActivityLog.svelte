<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { fetchActivity } from "../client/account"
import type { ActivityEvent, ActivityKind } from "../lib/api-types"
import { formatDate } from "../lib/dates"
import { dictionaryFor, type Language } from "../lib/language"

/** The kind's dot colour class: a shape per kind, never the only carrier of the meaning. */
const KIND_CLASS: Readonly<Record<ActivityKind, string>> = {
	"sign-in": "activity-kind-sign-in",
	grant: "activity-kind-grant",
	"consent-yes": "activity-kind-consent",
	"consent-no": "activity-kind-consent",
	"mcp-issued": "activity-kind-mcp",
	"mcp-revoked": "activity-kind-mcp-revoked",
}

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))

let view = $state<"loading" | "ready" | "failed">("loading")
let events = $state<readonly ActivityEvent[]>([])

onMount(() => {
	void load()
})

async function load(): Promise<void> {
	view = "loading"
	try {
		events = (await fetchActivity()).events
		view = "ready"
	} catch {
		view = "failed"
	}
}

function labelOf(kind: ActivityKind): string {
	switch (kind) {
		case "sign-in":
			return words.activitySignIn
		case "grant":
			return words.activityGrant
		case "consent-yes":
			return words.activityConsentYes
		case "consent-no":
			return words.activityConsentNo
		case "mcp-issued":
			return words.activityMcpIssued
		case "mcp-revoked":
			return words.activityMcpRevoked
	}
}
</script>

{#if view === "loading"}
	<p class="muted" aria-live="polite">{words.loading}</p>
{:else if view === "failed"}
	<div class="mcp-unavailable">
		<p class="muted" role="status">{words.mcpUnavailable}</p>
		<button class="button button-secondary" type="button" onclick={load}>
			{words.loadRetry}
		</button>
	</div>
{:else if events.length === 0}
	<p class="muted">{words.activityEmpty}</p>
{:else}
	<ul class="activity-list">
		{#each events as event, index (`${event.at}:${event.kind}:${event.detail ?? ""}:${index}`)}
			<li class="activity-row">
				<span class={`activity-dot ${KIND_CLASS[event.kind]}`} aria-hidden="true"></span>
				<div class="activity-main">
					<p class="activity-label">{labelOf(event.kind)}</p>
					{#if event.detail !== undefined && event.detail !== ""}
						<p class="activity-detail">{event.detail}</p>
					{/if}
				</div>
				<time class="activity-date" datetime={event.at}>
					{formatDate(event.at, words.dateLocale)}
				</time>
			</li>
		{/each}
	</ul>
{/if}
