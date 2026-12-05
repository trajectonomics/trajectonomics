<script lang="ts">
import { startHave } from "../../client/start-have.svelte.js"
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { ScenePerson } from "../../lib/view/start/you-scene"
import Drawer from "../ui/Drawer.svelte"
import HaveScene from "./HaveScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	scene: Scene
	/** The adults the picture groups the bars under. */
	people: readonly ScenePerson[]
}

let { scene, people }: Props = $props()
</script>

<Drawer
	open={startHave.sheetOpen}
	title={W.havePictureSheet}
	onClose={() => (startHave.sheetOpen = false)}
>
	<HaveScene {scene} {people} top />
</Drawer>
