<script lang="ts">
import { currentSearch } from "../../client/location.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { withSearch } from "../../lib/view/links"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { scenarioNames } from "../../lib/view/plan"

const noPlan = $derived(scenarioNames(currentSnapshot()).length === 0)
</script>

<!-- The one way into the first plan before there is one: the setup's first step under the MVP (web ADRs 0051 and 0053), the guided page otherwise. Every link takes the base path. -->
{#if !ONE_PLAN_MVP || noPlan}
	<p>
		<a
			class="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			href={withSearch(ONE_PLAN_MVP ? "/start/you/" : "/plans/new/", currentSearch())}>Set up a first plan</a
		>
	</p>
{/if}
