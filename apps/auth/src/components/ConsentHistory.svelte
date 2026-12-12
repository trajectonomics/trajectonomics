<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { MarketingConsent } from "../lib/api-types"
import { formatDate } from "../lib/dates"
import { dictionaryFor, type Language } from "../lib/language"

let { language, history }: { language: Language; history: readonly MarketingConsent[] } = $props()
const words = $derived(dictionaryFor(language))

/** Where one answer came from, in the page's own words. */
function sourceLabel(source: MarketingConsent["source"]): string {
	if (source === "first-sign-in") return words.accountConsentAtFirstSignIn
	if (source === "email-link") return words.accountConsentFromEmailLink
	return words.accountConsentOnAccount
}
</script>

{#if history.length > 0}
	<section class="account-section" id="consent" tabindex="-1" aria-labelledby="consent-history-heading">
		<h2 class="section-title" id="consent-history-heading">{words.accountConsentHistory}</h2>
		<ul class="consent-list">
			{#each history as entry}
				<li class="consent-row">
					<span class="consent-dot" class:consent-dot-yes={entry.optedIn} aria-hidden="true"></span>
					<div>
						<p class="consent-answer">
							{entry.optedIn ? words.accountConsentYes : words.accountConsentNo}
						</p>
						<p class="consent-meta">
							{formatDate(entry.givenAt, words.dateLocale)} · {sourceLabel(entry.source)}
							{#if entry.optedIn && entry.withdrawnAt !== null}
								· {words.accountConsentWithdrawn}
								{formatDate(entry.withdrawnAt, words.dateLocale)}
							{/if}
						</p>
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}
