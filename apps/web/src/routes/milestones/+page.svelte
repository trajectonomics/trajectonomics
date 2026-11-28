<script lang="ts">
import { page } from "$app/state"
import { editSession } from "../../client/edit.svelte.js"
import { queryParam, setQueryParam } from "../../client/query-param.svelte.js"
import MilestonesPage from "../../components/pages/MilestonesPage.svelte"
import { editsShown } from "../../lib/edit/shown"
</script>

<svelte:head>
	<title>Milestones · Dashboard</title>
</svelte:head>

<MilestonesPage
	scenario={queryParam("scenario", "")}
	terms={queryParam("terms", "both")}
	onTerms={(value) => setQueryParam("terms", value)}
	editable={editsShown(editSession.token, page.url.search)}
/>
