<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { SOCIAL_SECURITY_CHIP } from "../../lib/view/start/tax-defaults"
import type { TaxReturnView } from "../../lib/view/start/tax-types"
import { TAX_WORDS, taxChildrenLabel, taxParentsLabel } from "../../lib/view/start/tax-words"
import { HINT, INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"
import TaxCountClaim from "./TaxCountClaim.svelte"

interface Props {
	ret: TaxReturnView
	editable: boolean
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	/** The field id the refusal names, when it names one of this card's claims. */
	refusalAt: string | null
	onClaim: (key: string, value: string) => void
}

let { ret, editable, problems, refusal, refusalAt, onClaim }: Props = $props()

const socialId = $derived(`tax-ss-${ret.person}`)
const childrenId = $derived(`tax-children-${ret.person}`)
const parentsId = $derived(`tax-parents-${ret.person}`)
const children = $derived(ret.childrenClaim)
const parents = $derived(ret.parentsClaim)
const childrenLine = $derived(
	ret.childrenOnlyStored
		? TAX_WORDS.taxNoChildStored
		: ret.childrenAboveMax
			? TAX_WORDS.taxFewerChildrenStored
			: null,
)
</script>

{#if ret.showSocialSecurity}
	<div class="space-y-1.5">
		<label for={socialId} class={LABEL}
			>{TAX_WORDS.taxSocialSecurity} <span class={HINT}>{TAX_WORDS.taxOptional}</span></label
		>
		<input
			id={socialId}
			class={INPUT}
			inputmode="decimal"
			autocomplete="off"
			disabled={!editable}
			value={ret.claims["socialSecurity"] ?? ""}
			oninput={(event) => onClaim("socialSecurity", event.currentTarget.value)}
		/>
		<button
			type="button"
			disabled={!editable}
			class="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
			onclick={() => onClaim("socialSecurity", SOCIAL_SECURITY_CHIP)}
			>{TAX_WORDS.taxSocialChip}</button
		>
		<p class={HINT}>{TAX_WORDS.taxSocialHint}</p>
		{#if ret.socialOnlyStored}<p class={HINT}>{TAX_WORDS.taxNoSocialStored}</p>{/if}
		<FieldProblem
			id="{socialId}-problem"
			problem={problems.get(socialId) ?? null}
			refusal={refusalAt === socialId ? refusal : null}
		/>
	</div>
{/if}
{#if ret.showChildren}
	<TaxCountClaim
		id={childrenId}
		label={taxChildrenLabel(ret.name, ret.joint)}
		count={children}
		top={Math.max(ret.childrenMax, ret.childrenStored, children)}
		hint={TAX_WORDS.taxChildrenHint}
		storedLine={childrenLine}
		{editable}
		problem={problems.get(childrenId) ?? null}
		refusal={refusalAt === childrenId ? refusal : null}
		onCount={(value) => onClaim("children", value)}
	/>
{/if}
{#if ret.showParents}
	<TaxCountClaim
		id={parentsId}
		label={taxParentsLabel(ret.name, ret.joint)}
		count={parents}
		top={Math.max(ret.parentsMax, ret.parentsStored, parents)}
		hint={TAX_WORDS.taxParentsHint}
		storedLine={ret.parentsOnlyStored ? TAX_WORDS.taxNoParentStored : null}
		{editable}
		problem={problems.get(parentsId) ?? null}
		refusal={refusalAt === parentsId ? refusal : null}
		onCount={(value) => onClaim("parents", value)}
	/>
{/if}
