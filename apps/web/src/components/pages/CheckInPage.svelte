<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { editsShown } from "../../lib/edit/shown"
import { checkInView } from "../../lib/view/check-in/view"
import AccountStanding from "../check-in/AccountStanding.svelte"
import ActualsStep from "../check-in/ActualsStep.svelte"
import CheckInFooter from "../check-in/CheckInFooter.svelte"
import CheckInGreeting from "../check-in/CheckInGreeting.svelte"
import CheckInPicture from "../check-in/CheckInPicture.svelte"
import MonthSoFar from "../check-in/MonthSoFar.svelte"
import PlanAssumes from "../check-in/PlanAssumes.svelte"
import PageShell from "../ui/PageShell.svelte"

// Check in is always today's page: the main plan leads the Snapshot's names, so no plan is requested.
const MAIN_PLAN = ""
</script>

<!-- Check in: where you stand today, before you look at what your plan assumes. Read only in this slice. -->
<PageShell title="Record today">
	{#snippet children(snapshot)}
		{@const view = checkInView(snapshot, MAIN_PLAN, preferences.hidden)}
		{@const canRecord = editsShown(editSession.token, currentSearch()) && editSession.token !== null}
		<div class="space-y-12">
			<CheckInGreeting text={view.greeting} />
			<CheckInPicture line={view.line} label={view.label} failure={view.failure} notice={view.notice} />
			<AccountStanding sheet={view.sheet} failure={view.accountsFailure} {snapshot} {canRecord} />
			<MonthSoFar {snapshot} />
			<ActualsStep {snapshot} {canRecord} />
			{#if view.plan !== null}<PlanAssumes chips={view.chips} />{/if}
			<CheckInFooter />
		</div>
	{/snippet}
</PageShell>
