<script lang="ts">
import type {
	StopTimeline,
	TimelineMark,
	TimelineSegment,
} from "../../lib/view/start/stop-timeline"
import Avatar from "./Avatar.svelte"

interface Props {
	/** The lanes, their segments, the marks and the end labels, all placed by the model. */
	timeline: StopTimeline
}

let { timeline }: Props = $props()

const KINDS: Readonly<Record<TimelineSegment["kind"], string>> = {
	work: "bg-muted-foreground/40",
	"free-solid": "bg-accent",
	"free-open": "border border-dashed border-muted-foreground bg-transparent",
	"free-after": "border border-dashed border-foreground bg-transparent",
	empty: "border border-dashed border-muted-foreground bg-transparent",
}

/** A label's anchor: left-aligned at its x, right-aligned by its width, or centred. */
function shift(mark: TimelineMark): string {
	if (mark.align === "left") return "none"
	return mark.align === "right" ? "translateX(-100%)" : "translateX(-50%)"
}

const stopX = $derived(timeline.stopMark?.x ?? 0)
</script>

<!-- The Stop timeline: one lane per adult, work and free around the stop, and the CLI's marks below (design PR 12). -->
<div class="flex flex-col gap-2 overflow-hidden" data-stop-timeline aria-hidden="true">
	<div class="relative mr-[4rem] ml-[4.5rem] h-4">
		{#if timeline.stopMark !== null}
			<span
				class="absolute top-0 whitespace-nowrap text-xs {timeline.stopMark.text}"
				style:left="{timeline.stopMark.x}%"
				style:transform={shift(timeline.stopMark)}>{timeline.stopMark.label}</span
			>
		{/if}
	</div>
	<div class="relative">
		<div class="flex flex-col">
			{#each timeline.lanes as lane (lane.id)}
				<div class="flex h-10 items-center gap-2">
					<span class="flex w-16 shrink-0 items-center gap-1">
						<Avatar look={lane.person.look} size={lane.person.size} small />
						<span class="truncate text-xs">{lane.person.name}</span>
					</span>
					<span class="relative h-3 min-w-0 flex-1">
						{#each lane.segments as segment (segment.key)}
							<span
								class="absolute inset-y-0 {KINDS[segment.kind]}"
								style:left="{segment.left}%"
								style:width="{segment.width}%"
							>
								{#if segment.text !== null}
									<span
										class="flex h-full items-center justify-center overflow-hidden whitespace-nowrap text-[10px]"
										>{segment.text}</span
									>
								{/if}
							</span>
						{/each}
						{#if lane.badge !== null}
							<span
								class="absolute -top-2 -translate-x-1/2 rounded-full bg-accent px-1.5 text-[10px] font-medium text-accent-foreground"
								style:left="{stopX}%">{lane.badge}</span
							>
						{/if}
					</span>
					<span class="w-14 shrink-0 whitespace-nowrap text-xs">{lane.endLabel}</span>
				</div>
			{/each}
		</div>
		<div class="pointer-events-none absolute inset-y-0 right-[4rem] left-[4.5rem]">
			{#if timeline.stopMark !== null}
				<span
					class="absolute inset-y-0 border-l {timeline.stopMark.line}"
					style:left="{timeline.stopMark.x}%"
				></span>
			{/if}
		</div>
	</div>
	<div class="space-y-1">
		{#each timeline.below as mark (mark.key)}
			<div class="relative mr-[4rem] ml-[4.5rem] h-4 text-xs">
				<span
					class="absolute top-0 whitespace-nowrap {mark.text}"
					style:left="{mark.x}%"
					style:transform={shift(mark)}>{mark.label}</span
				>
			</div>
		{/each}
	</div>
</div>
