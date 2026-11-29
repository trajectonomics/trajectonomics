<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import PreferenceControls from "../shell/PreferenceControls.svelte"
import YearStartSelect from "../shell/YearStartSelect.svelte"
import Icon from "../ui/Icon.svelte"
</script>

<!-- The Display settings: the switches the top bar's Display options drawer held (#927). The page needs no Snapshot. -->
<section aria-labelledby="page-title" class="max-w-md space-y-6">
	<header class="flex items-center gap-3">
		<span
			data-page-icon
			aria-hidden="true"
			class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent print:hidden"
		>
			<Icon name="sliders-horizontal" class="size-5" />
		</span>
		<h1 id="page-title" class="text-xl font-semibold tracking-tight">Display</h1>
	</header>
	<PreferenceControls />
	<YearStartSelect
		value={preferences.yearStart}
		onChange={(month) => preferences.setYearStart(month)}
	/>
</section>
