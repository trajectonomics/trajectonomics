<script lang="ts">
import { currentSearch } from "../../client/location.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { queryParam } from "../../client/query-param.svelte.js"
import CashFlowPage from "../../components/pages/CashFlowPage.svelte"
import { yearStartFor } from "../../lib/view/cashflow/year-start"
import { spanOf } from "../../lib/view/viewing-date/span"

/** The effective start lives in one pure module, so the hosted build can swap in its January-only twin. */
const effective = $derived(yearStartFor(currentSearch(), preferences.yearStart))
</script>

<CashFlowPage
	scenario={queryParam("scenario", "")}
	at={queryParam("at", "")}
	view={spanOf(queryParam("span", ""))}
	yearStart={effective.yearStart}
	demoNote={effective.demoNote}
/>
