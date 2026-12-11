<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { fetchSyncSpaces } from "../client/account"
import type { SyncAnswer } from "../lib/api-types"
import { dictionaryFor, type Language, pagePath } from "../lib/language"
import { roleWordOf, shortSyncId } from "../lib/sync-labels"

/** The signed-in person's id, which marks their own row in each space ("You"). */
let { language, userId }: { language: Language; userId: string } = $props()
const words = $derived(dictionaryFor(language))

/** The panel's one read: still loading, answered, or failed. A failed read can be tried again. */
let view = $state<"loading" | "ready" | "failed">("loading")
let answer = $state<SyncAnswer | null>(null)
const spaces = $derived(answer?.spaces ?? [])
const unavailable = $derived(view === "failed" || (answer !== null && !answer.available))

onMount(() => {
	void load()
})

async function load(): Promise<void> {
	view = "loading"
	try {
		answer = await fetchSyncSpaces()
		view = "ready"
	} catch {
		view = "failed"
	}
}
</script>

<div class="sync-panel">
	<div class="sync-identity">
		<div>
			<p class="sync-label">{words.syncAccountId}</p>
			<p class="sync-id" title={userId}>{shortSyncId(userId)}</p>
			<p class="sync-label">
				{words.syncRelay}: <span class="sync-id">sync.trajectonomics.com</span>
			</p>
			<p class="sync-connect">
				<a href={pagePath(language, "device")}>{words.syncConnectDevice}</a>
			</p>
		</div>
		<button
			class="button button-secondary button-small"
			type="button"
			onclick={load}
			disabled={view === "loading"}
		>
			{words.syncRefresh}
		</button>
	</div>
	{#if view === "loading"}
		<p class="muted" aria-live="polite">{words.loading}</p>
	{:else if unavailable}
		<div class="sync-unavailable">
			<p class="muted" role="status">{words.syncUnavailable}</p>
			<button class="button button-secondary" type="button" onclick={load}>
				{words.loadRetry}
			</button>
		</div>
	{:else if spaces.length === 0}
		<p class="muted">{words.syncEmpty}</p>
	{:else}
		<ul class="sync-list">
			{#each spaces as space (space.spaceId)}
				<li class="sync-space">
					<div class="sync-space-head">
						<span class="sync-id" title={space.spaceId}>{shortSyncId(space.spaceId)}</span>
						<div class="sync-tags">
							<span class="sync-pill">{words.syncYourRole}: {roleWordOf(words, space.role)}</span>
							{#if space.deleted}
								<span class="sync-pill">{words.syncDeleted}</span>
							{/if}
						</div>
					</div>
					{#if space.readable}
						<p class="sync-label">{words.syncMembers}</p>
						<ul class="sync-members">
							{#each space.members as member (member.accountId)}
								<li class="sync-member">
									<span class="sync-id" title={member.accountId}>{shortSyncId(member.accountId)}</span>
									<div class="sync-tags">
										{#if member.accountId === userId}
											<span class="sync-pill">{words.syncYou}</span>
										{/if}
										<span class="sync-pill">{roleWordOf(words, member.role)}</span>
									</div>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="muted">{words.syncUnreadable}</p>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	<p class="muted">{words.accountSyncNote}</p>
</div>
