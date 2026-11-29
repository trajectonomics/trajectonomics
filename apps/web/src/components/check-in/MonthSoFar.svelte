<script lang="ts">
import type { Read } from "../../lib/contract"
import type { PnlView } from "../../lib/view/overview/pnl"
import ReportSection from "../ledger/ReportSection.svelte"
import PnlCard from "../net-worth/PnlCard.svelte"

interface Props {
	/** The As-of profit and loss Read, the one Net worth passes to its card. */
	pnl: Read<PnlView>
}

let { pnl }: Props = $props()
</script>

<!-- The month so far: income and spending from traj's own read, in the card the Net worth page uses. -->
<ReportSection id="check-in-month" title="This month so far" icon="calendar">
	<PnlCard {pnl} />
</ReportSection>
