<script lang="ts">
import type { IconName } from "../../lib/view/routes"
import Icon from "../ui/Icon.svelte"

interface Props {
	/** The icon's Lucide name, such as "house". */
	name: IconName
}

let { name }: Props = $props()
</script>

<!-- The navigation's icon: the same drawing and size it has always had. -->
<Icon {name} class="size-4.5 shrink-0" />
