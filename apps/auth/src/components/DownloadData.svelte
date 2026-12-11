<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { downloadAccountExport } from "../client/account"
import { dictionaryFor, type Language } from "../lib/language"

let { language }: { language: Language } = $props()
const words = $derived(dictionaryFor(language))
let busy = $state(false)
let message = $state("")

async function save(): Promise<void> {
	busy = true
	message = ""
	try {
		await downloadAccountExport()
	} catch {
		message = words.accountDownloadError
	} finally {
		busy = false
	}
}
</script>

<section class="account-section" id="download" tabindex="-1" aria-labelledby="download-heading">
	<h2 class="section-title" id="download-heading">{words.accountDownload}</h2>
	<button class="button button-secondary" type="button" onclick={save} disabled={busy}>
		{words.accountDownloadButton}
	</button>
	<p class="account-note" role="status" aria-live="polite">{message}</p>
</section>
