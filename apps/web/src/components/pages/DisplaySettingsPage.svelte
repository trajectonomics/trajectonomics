<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { pageMascot } from "../../lib/view/page-mascot"
import PreferenceControls from "../shell/PreferenceControls.svelte"
import YearStartSelect from "../shell/YearStartSelect.svelte"
import Icon from "../ui/Icon.svelte"
import Mascot from "../ui/Mascot.svelte"

const mascot = pageMascot("/settings/display/")
</script>

<!-- The Display settings: the switches the top bar's Display options drawer held (#927). The page needs no Snapshot. -->
<section aria-labelledby="page-title" data-page-frame class="space-y-6">
	<header class="flex items-center gap-3">
		<span
			data-page-icon
			aria-hidden="true"
			class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent print:hidden"
		>
			<Icon name="sliders-horizontal" class="size-5" />
		</span>
		<h1 id="page-title" class="text-xl font-semibold tracking-tight">Display</h1>
		{#if mascot !== null}<Mascot pose={mascot} size="sm" page eager class="ml-auto" />{/if}
	</header>
	<div class="max-w-md space-y-6">
		<PreferenceControls />
		<YearStartSelect
			value={preferences.yearStart}
			onChange={(month) => preferences.setYearStart(month)}
		/>
	</div>
</section>
