<script lang="ts">
import type { LifeModel } from "../../lib/view/start/life"
import { STOP_WORDS } from "../../lib/view/start/stop-words"
import HaveScene from "./HaveScene.svelte"
import LifePanel from "./LifePanel.svelte"
import SpendScene from "./SpendScene.svelte"
import TaxFigure from "./TaxFigure.svelte"
import WorkScene from "./WorkScene.svelte"

interface Props {
	/** The panels the stored answers and the CLI's figures make. */
	model: LifeModel
}

let { model }: Props = $props()
</script>

<!-- Your life's four pictures, in the setup's order: only the ones the plan has an answer for. -->
<div class="grid gap-6 lg:grid-cols-2">
	<LifePanel
		title={STOP_WORDS.lifePanelWork}
		changeHref="/start/work/"
		changeLabel="Change Work"
	>
		<WorkScene scene={model.work} />
	</LifePanel>
	{#if model.spend !== null}
		<LifePanel
			title={STOP_WORDS.lifePanelSpending}
			changeHref="/start/spending/"
			changeLabel="Change Spending"
		>
			<SpendScene scene={model.spend} />
		</LifePanel>
	{/if}
	{#if model.have !== null}
		<LifePanel
			title={STOP_WORDS.lifePanelHave}
			changeHref="/start/have/"
			changeLabel="Change Have & owe"
		>
			<HaveScene scene={model.have.scene} people={model.have.people} />
		</LifePanel>
	{/if}
	{#if model.tax !== null}
		<LifePanel title={STOP_WORDS.lifePanelTax} changeHref="/start/tax/" changeLabel="Change Tax">
			<div class="p-4">
				<TaxFigure figure={model.tax} />
			</div>
		</LifePanel>
	{:else if model.taxMissing}
		<LifePanel title={STOP_WORDS.lifePanelTax} changeHref="/start/tax/" changeLabel="Change Tax">
			<p class="p-4 text-sm text-muted-foreground">{STOP_WORDS.taxMissingLine}</p>
		</LifePanel>
	{/if}
</div>
