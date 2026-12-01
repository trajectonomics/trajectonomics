<script lang="ts">
import { startHave } from "../../client/start-have.svelte.js"
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import { START_STEP_WORDS, START_STEPS, stepNumber } from "../../lib/view/start/steps"
import { stepStrip } from "../../lib/view/start/words"
import type { ScenePerson } from "../../lib/view/start/you-scene"
import Strip from "./Strip.svelte"

interface Props {
	/** The picture whose bars the strip draws small. */
	scene: Scene
	/** The adults the strip draws. */
	people: readonly ScenePerson[]
}

let { scene, people }: Props = $props()
const bars = $derived(scene.groups.flatMap((group) => group.bars))
</script>

<Strip
	title={stepStrip(START_STEP_WORDS.have.label, stepNumber("have"), START_STEPS.length)}
	{people}
	{bars}
	onOpen={() => (startHave.sheetOpen = true)}
/>
