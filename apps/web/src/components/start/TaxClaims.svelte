<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { SOCIAL_SECURITY_CHIP } from "../../lib/view/start/tax-defaults"
import type { TaxReturnView } from "../../lib/view/start/tax-types"
import { TAX_WORDS, taxChildrenLabel, taxParentsLabel } from "../../lib/view/start/tax-words"
import { HINT, INPUT, LABEL } from "../guided/styles"
import FieldProblem from "./FieldProblem.svelte"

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
		<FieldProblem
			id="{socialId}-problem"
			problem={problems.get(socialId) ?? null}
			refusal={refusalAt === socialId ? refusal : null}
		/>
	</div>
{/if}
{#if ret.childrenMax > 0 || ret.childrenStored > 0}
	<div class="space-y-1.5">
		<label for={childrenId} class={LABEL}>{taxChildrenLabel(ret.name, ret.joint)}</label>
		<select
			id={childrenId}
			class={INPUT}
			disabled={!editable}
			value={String(children)}
			onchange={(event) => onClaim("children", event.currentTarget.value)}
		>
			{#each Array.from({ length: Math.max(ret.childrenMax, ret.childrenStored, children) + 1 }, (_, i) => i) as count (count)}
				<option value={String(count)}>{count}</option>
			{/each}
		</select>
		<p class={HINT}>{TAX_WORDS.taxChildrenHint}</p>
		{#if ret.childrenOnlyStored}<p class={HINT}>{TAX_WORDS.taxNoChildStored}</p>{/if}
		<FieldProblem
			id="{childrenId}-problem"
			problem={problems.get(childrenId) ?? null}
			refusal={refusalAt === childrenId ? refusal : null}
		/>
	</div>
{/if}
{#if ret.showParents || ret.parentsStored > 0}
	<div class="space-y-1.5">
		<label for={parentsId} class={LABEL}>{taxParentsLabel(ret.name, ret.joint)}</label>
		<select
			id={parentsId}
			class={INPUT}
			disabled={!editable}
			value={String(parents)}
			onchange={(event) => onClaim("parents", event.currentTarget.value)}
		>
			{#each Array.from({ length: Math.max(ret.parentsMax, ret.parentsStored, parents) + 1 }, (_, i) => i) as count (count)}
				<option value={String(count)}>{count}</option>
			{/each}
		</select>
		<p class={HINT}>{TAX_WORDS.taxParentsHint}</p>
		<FieldProblem
			id="{parentsId}-problem"
			problem={problems.get(parentsId) ?? null}
			refusal={refusalAt === parentsId ? refusal : null}
		/>
	</div>
{/if}
