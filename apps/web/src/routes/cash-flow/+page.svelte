<script lang="ts">
import { queryParam } from "../../client/query-param.svelte.js"
import { setViewingDate } from "../../client/viewing-date.svelte.js"
import CashFlowPage from "../../components/pages/CashFlowPage.svelte"
</script>

<CashFlowPage
	scenario={queryParam("scenario", "")}
	at={queryParam("at", "")}
	onAt={setViewingDate}
/>
