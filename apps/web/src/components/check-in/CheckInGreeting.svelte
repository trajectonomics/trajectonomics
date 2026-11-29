<script lang="ts">
interface Props {
	/** The one line above the picture: since the last check-in, as of the Snapshot's date. */
	text: string
}

let { text }: Props = $props()
</script>

<!-- Check in opens on the day the figures were read, not on a question or an introduction. -->
<p class="text-sm text-muted-foreground">{text}</p>
