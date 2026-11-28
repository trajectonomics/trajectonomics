<script lang="ts">
interface Props {
	title: string
	editable: boolean
	/** False on the drawer's face, which shows no Edit control: the form is right below it. */
	actions: boolean
	/** Whether "Pay extra" shows: the drawer's face keeps it, because the payment is its own form. */
	pay: boolean
	onEdit: () => void
	onPay: () => void
}

/** A loan card's Edit and Pay extra controls, which only an editable page draws. */
let { title, editable, actions, pay, onEdit, onPay }: Props = $props()
const button =
	"rounded-md border border-border px-2.5 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

{#if editable && (actions || pay)}
	<div class="flex shrink-0 flex-wrap gap-2">
		{#if actions}<button type="button" aria-label="Edit loan {title}" onclick={onEdit} class={button}>Edit</button>{/if}
		{#if pay}<button type="button" aria-label="Pay {title} extra" onclick={onPay} class={button}>Pay extra</button>{/if}
	</div>
{/if}
