<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { dictionaryFor, type Language } from "../lib/language"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))

/** The console sidebar: every section in the order the column holds them, deep-linkable (ADR 0013). */
const LINKS = [
	{ id: "account", label: "accountTitle" },
	{ id: "sign-in-methods", label: "accountSignInMethods" },
	{ id: "passkeys", label: "accountPasskeys" },
	{ id: "apps", label: "accountDevices" },
	{ id: "email", label: "accountEmailUpdates" },
	{ id: "consent", label: "accountConsentHistory" },
	{ id: "ai", label: "accountAiUsage" },
	{ id: "sync", label: "accountSync" },
	{ id: "mcp", label: "accountMcp" },
	{ id: "activity", label: "accountActivity" },
	{ id: "download", label: "accountDownload" },
] as const
</script>

<nav class="console-nav" aria-label={words.accountNav}>
	<ul class="console-nav-list">
		{#each LINKS as link (link.id)}
			<li><a href={`#${link.id}`}>{words[link.label]}</a></li>
		{/each}
	</ul>
</nav>
