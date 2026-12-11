<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { SignInMethod } from "../lib/api-types"
import { formatDate } from "../lib/dates"
import { dictionaryFor, type Language } from "../lib/language"
import { signInMethodName } from "../lib/sign-in-method-names"

let { language, methods }: { language: Language; methods: readonly SignInMethod[] } = $props()
const words = $derived(dictionaryFor(language))
</script>

{#if methods.length > 0}
	<section class="account-section" id="sign-in-methods" tabindex="-1" aria-labelledby="sign-in-methods-heading">
		<h2 class="section-title" id="sign-in-methods-heading">{words.accountSignInMethods}</h2>
		<ul class="sign-in-list">
			{#each methods as method (method.id)}
				<li class="sign-in">
					<div>
						<p class="sign-in-name">
							{signInMethodName(method.providerId, words.accountMethodPassword)}
						</p>
						<p class="sign-in-date">
							{words.accountMethodAdded}
							{formatDate(method.createdAt, words.dateLocale)}
						</p>
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}
