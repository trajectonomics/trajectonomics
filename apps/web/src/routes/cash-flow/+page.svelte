<script lang="ts">
import { currentSearch } from "../../client/location.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { queryParam, setQueryParam } from "../../client/query-param.svelte.js"
import { setViewingDate } from "../../client/viewing-date.svelte.js"
import CashFlowPage from "../../components/pages/CashFlowPage.svelte"
import { yearStartFor } from "../../lib/view/cashflow/year-start"

/** The effective start lives in one pure module, so the hosted build can swap in its January-only twin. */
const effective = $derived(yearStartFor(currentSearch(), preferences.yearStart))
</script>

<CashFlowPage
	scenario={queryParam("scenario", "")}
	at={queryParam("at", "")}
	onAt={setViewingDate}
	cash={queryParam("cash", "") === "month" ? "month" : "year"}
	onCash={(value) => setQueryParam("cash", value === "month" ? "month" : "")}
	yearStart={effective.yearStart}
	demoNote={effective.demoNote}
/>
