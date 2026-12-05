<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxModel } from "../../lib/view/start/tax-types"
import TaxExtras from "./TaxExtras.svelte"
import TaxReturnCard from "./TaxReturnCard.svelte"

interface Props {
	model: TaxModel
	editable: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The field id the last refusal names, or null when it sits above Next. */
	refusalAt: string | null
	/** Each person's disclosure open state. */
	open: Readonly<Record<string, boolean>>
	onOpen: (person: string, open: boolean) => void
	onKind: (person: string, flow: string, kind: string) => void
	onClaim: (person: string, key: string, value: string) => void
}

let { model, editable, problems, refusal, refusalAt, open, onOpen, onKind, onClaim }: Props =
	$props()
const drawn = $derived(model.returns.filter((ret) => ret.showExtras))
</script>

{#each model.returns as ret (ret.person)}
	<TaxReturnCard {ret} {editable} {problems} {refusal} {refusalAt} {onKind} {onClaim} />
{/each}
{#each drawn as ret (ret.person)}
	<TaxExtras
		{ret}
		{editable}
		{problems}
		{refusal}
		{refusalAt}
		open={open[ret.person] ?? false}
		onOpen={(value) => onOpen(ret.person, value)}
		{onClaim}
	/>
{/each}
