<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { SOURCE_URL } from "../lib/site"

const COLLECTOR_README_URL = `${SOURCE_URL}/blob/main/apps/data/collector/README.md`

let { class: klass = undefined }: { class?: string } = $props()
</script>

<p class={klass}>
	The collector sends totals only — a hashed machine label, plan, model, UTC bucket and numbers. <a
		href={COLLECTOR_README_URL}>See the sign-in and hourly timer steps</a
	> to add your own numbers.
</p>
