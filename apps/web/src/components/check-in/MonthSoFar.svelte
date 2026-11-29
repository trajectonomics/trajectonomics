<script lang="ts">
import type { Snapshot } from "../../lib/contract"
import { monthOf } from "../../lib/view/viewing-date/month"
import ReportSection from "../ledger/ReportSection.svelte"
import PnlMonthCard from "../net-worth/PnlMonthCard.svelte"

interface Props {
	/** The Snapshot, to read the As-of month the card answers for (ADR 0042). */
	snapshot: Snapshot
}

let { snapshot }: Props = $props()
const month = $derived(monthOf(snapshot.params.asOf))
</script>

<!-- This month so far: income and spending for the As-of month, read on demand like Net worth's card. -->
<ReportSection id="check-in-month" title="This month so far" icon="calendar">
	<PnlMonthCard {snapshot} {month} />
</ReportSection>
