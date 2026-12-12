<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { fetchMcpAccount, issueMcpToken, revokeMcpToken } from "../client/account"
import type { McpAccountAnswer, McpTokenView } from "../lib/api-types"
import { formatDate } from "../lib/dates"
import { dictionaryFor, type Language } from "../lib/language"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))

/** The panel's one read: still loading, answered, or failed enough to retry. */
let view = $state<"loading" | "ready" | "failed">("loading")
let answer = $state<McpAccountAnswer | null>(null)
/** The freshly issued token, shown once until the person dismisses it. */
let revealed = $state("")
let copied = $state(false)
let confirming = $state(false)
let busy = $state(false)
let message = $state("")

const tokens = $derived(answer?.tokens ?? [])
const active = $derived(tokens.find((token) => token.active))

const SETUP_SNIPPET = [
	"curl -X POST https://mcp.trajectonomics.com/setup/invite \\",
	'  -H "Authorization: Bearer mcp_…" \\',
	"  -H 'content-type: application/json' \\",
	'  -d \'{"link":"<invite link>"}\'',
].join("\n")

const CONNECT_SNIPPET = JSON.stringify(
	{
		mcpServers: {
			openjot: {
				url: "https://mcp.trajectonomics.com/mcp",
				headers: { Authorization: "Bearer mcp_…" },
			},
		},
	},
	null,
	2,
)

onMount(() => {
	void load()
})

async function load(): Promise<void> {
	view = "loading"
	try {
		answer = await fetchMcpAccount()
		view = "ready"
	} catch {
		view = "failed"
	}
}

async function issue(): Promise<void> {
	busy = true
	message = ""
	copied = false
	try {
		const issued = await issueMcpToken()
		answer = issued
		view = "ready"
		revealed = issued.token ?? ""
		if (issued.token === undefined) message = words.mcpIssueError
	} catch {
		message = words.mcpIssueError
	} finally {
		busy = false
	}
}

async function revoke(): Promise<void> {
	busy = true
	message = ""
	try {
		answer = await revokeMcpToken()
		revealed = ""
	} catch {
		message = words.mcpRevokeError
	} finally {
		confirming = false
		busy = false
	}
}

async function copyToken(): Promise<void> {
	try {
		await navigator.clipboard.writeText(revealed)
		copied = true
	} catch {
		copied = false
	}
}

function statusOf(token: McpTokenView): string {
	if (token.active) return words.mcpStatusActive
	return token.revokedAt === null ? words.mcpStatusExpired : words.mcpStatusRevoked
}

function lastUsedOf(token: McpTokenView): string {
	return token.lastUsedAt === null
		? words.mcpNeverUsed
		: formatDate(token.lastUsedAt, words.dateLocale)
}
</script>

<div class="mcp-panel">
	{#if view === "loading"}
		<p class="muted" aria-live="polite">{words.loading}</p>
	{:else if view === "failed" || answer === null || !answer.available}
		<div class="mcp-unavailable">
			<p class="muted" role="status">{words.mcpUnavailable}</p>
			<button class="button button-secondary" type="button" onclick={load}>
				{words.loadRetry}
			</button>
		</div>
	{:else}
		{#if tokens.length === 0}
			<p class="muted">{words.mcpNone}</p>
		{:else}
			<ul class="mcp-token-list">
				{#each tokens as token, index (`${token.issuedAt}:${token.expiresAt}:${index}`)}
					<li class="mcp-token">
						<div class="sync-tags">
							<span class="sync-pill" class:mcp-pill-live={token.active}>{statusOf(token)}</span>
						</div>
						<p class="mcp-token-line">
							{words.mcpIssuedOn} {formatDate(token.issuedAt, words.dateLocale)} ·
							{words.mcpExpiresOn} {formatDate(token.expiresAt, words.dateLocale)} ·
							{words.mcpLastUsed} {lastUsedOf(token)}
						</p>
					</li>
				{/each}
			</ul>
		{/if}

		{#if revealed !== ""}
			<div class="mcp-reveal">
				<p role="status">{words.mcpShownOnce}</p>
				<code class="mcp-token-value">{revealed}</code>
				<div class="button-row">
					<button class="button button-secondary button-small" type="button" onclick={copyToken}>
						{copied ? words.mcpCopied : words.mcpCopy}
					</button>
					<button
						class="button button-secondary button-small"
						type="button"
						onclick={() => {
							revealed = ""
							copied = false
						}}
					>
						{words.mcpDone}
					</button>
				</div>
			</div>
		{/if}

		<div class="section-head">
			{#if active === undefined}
				<button class="button button-primary" type="button" onclick={issue} disabled={busy}>
					{words.mcpIssue}
				</button>
			{:else if confirming}
				<span class="confirm-question" id="mcp-revoke-question">{words.mcpRevokeConfirm}</span>
				<button
					class="button button-danger button-small"
					type="button"
					aria-describedby="mcp-revoke-question"
					onclick={revoke}
					disabled={busy}
				>
					{words.accountRevoke}
				</button>
				<button
					class="button button-secondary button-small"
					type="button"
					onclick={() => (confirming = false)}
					disabled={busy}
				>
					{words.accountConfirmCancel}
				</button>
			{:else}
				<button class="button button-primary" type="button" onclick={issue} disabled={busy}>
					{words.mcpRotate}
				</button>
				<button
					class="button button-secondary"
					type="button"
					onclick={() => (confirming = true)}
					disabled={busy}
				>
					{words.accountRevoke}
				</button>
			{/if}
		</div>
		{#if active !== undefined}
			<p class="muted">{words.mcpRotateNote}</p>
		{/if}
		<p class="account-note" role="status" aria-live="polite">{message}</p>

		<ol class="mcp-steps">
			<li>{words.mcpStepInvite}</li>
			<li>
				{words.mcpStepSetup}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -- reason: a scrollable code block must be keyboard-focusable (axe scrollable-region-focusable) -->
				<pre class="code-block" tabindex="0">{SETUP_SNIPPET}</pre>
			</li>
			<li>{words.mcpStepApprove}</li>
			<li>
				{words.mcpStepConnect}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -- reason: a scrollable code block must be keyboard-focusable (axe scrollable-region-focusable) -->
				<pre class="code-block" tabindex="0">{CONNECT_SNIPPET}</pre>
			</li>
		</ol>
		<p class="muted">{words.mcpNote}</p>
	{/if}
</div>
