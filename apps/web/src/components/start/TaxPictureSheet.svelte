<script lang="ts">
import { startTax } from "../../client/start-tax.svelte.js"
import type { TaxScene as Scene } from "../../lib/view/start/tax-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import Drawer from "../ui/Drawer.svelte"
import TaxScene from "./TaxScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	scene: Scene
}

let { scene }: Props = $props()
</script>

<Drawer
	open={startTax.sheetOpen}
	title={W.pictureSheet}
	onClose={() => (startTax.sheetOpen = false)}
>
	<TaxScene {scene} />
</Drawer>
