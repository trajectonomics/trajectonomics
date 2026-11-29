<script lang="ts">
import type { AssumedSubject } from "../../lib/view/assumed/types"
import ItemName from "../ui/ItemName.svelte"

interface Props {
	/** The plan item the words are about, or none. */
	subject?: AssumedSubject | null | undefined
	text?: string | undefined
}

let { subject = null, text = "" }: Props = $props()
const NAME = "{name}"
const parts = $derived(subject !== null && text.includes(NAME) ? text.split(NAME) : null)
</script>

<!-- An action with `{name}` puts the item, as a Read states it (web ADR 0029), in the middle of the words. A line
without the token keeps the name first; a colon then stands against it. -->
{#if parts}
	{parts[0] ?? ""}{#if subject}<ItemName kind={subject.kind} id={subject.id} />{/if}{parts.slice(1).join(NAME)}
{:else if subject}
	<ItemName kind={subject.kind} id={subject.id} />{#if !text.startsWith(":")}{" "}{/if}{text}
{:else}
	{text}
{/if}
