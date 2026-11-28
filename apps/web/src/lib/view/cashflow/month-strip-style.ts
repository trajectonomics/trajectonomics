/**
 * The classes the month strip draws a segment and a month name with (web ADR 0036 §5). Pure: classes in,
 * classes out. The colours and print classes are `CashflowBar`'s, so print stays black on white.
 */
import type { MonthSlot, SegmentKey } from "./month-strip"

/** A segment's bar classes: tax and spending as CashflowBar draws its uses, saving beside them. */
export function segmentClass(key: SegmentKey): string {
	switch (key) {
		case "tax":
		case "spending":
		case "saving":
			return "w-full bg-accent/20 print:bg-foreground/15"
		case "left over":
			return "w-full bg-accent print:bg-foreground/30"
		case "came in":
			return "w-full bg-success print:bg-foreground/30"
		case "short":
			return "w-full border-2 border-accent print:border-foreground"
	}
}

/** The bar's box, with a pixel between uses as CashflowBar has; a month the run does not state gets a dotted baseline. */
export function barClass(stated: boolean): string {
	const base = "flex h-28 w-full flex-col-reverse gap-px"
	return stated ? base : `${base} border-b border-dotted border-muted-foreground`
}

/** The name under a bar: the shown month is bold with a printed accent underline, an empty one muted. */
export function nameClass(slot: Pick<MonthSlot, "marked" | "stated">): string {
	const base = "mt-1 w-full truncate text-center text-xs"
	if (!slot.stated) return `${base} text-muted-foreground`
	return slot.marked ? `${base} font-bold border-b-2 border-accent print:border-foreground` : base
}

/** Zero-height segments draw nothing, as CashflowBar drops uses of width zero. */
export function drawnSegments(slot: MonthSlot): readonly MonthSlot["segments"][number][] {
	return slot.segments.filter((segment) => segment.height > 0)
}
