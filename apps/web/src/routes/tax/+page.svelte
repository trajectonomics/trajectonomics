<script lang="ts">
import { queryParam, setQueryParam } from "../../client/query-param.svelte.js"
import { setViewingDate } from "../../client/viewing-date.svelte.js"
import TaxPage from "../../components/pages/TaxPage.svelte"
</script>

<TaxPage
	scenario={queryParam("scenario", "")}
	returned={queryParam("return", "")}
	onReturn={(value) => setQueryParam("return", value)}
	at={queryParam("at", "")}
	onAt={setViewingDate}
/>
