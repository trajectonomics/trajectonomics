<script lang="ts">
import type { IconName } from "../../lib/view/routes"
import Icon from "../ui/Icon.svelte"

interface Props {
	/** The icon's Slab Cut name, such as "house". */
	name: IconName
}

let { name }: Props = $props()
</script>

<!-- The navigation's icon: one accent part painted in the accent colour, on the sidebar and the phone's drawer. -->
<Icon {name} class="icon-accent-on size-4.5 shrink-0" />
