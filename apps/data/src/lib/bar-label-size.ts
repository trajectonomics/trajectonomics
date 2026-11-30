/** The font sizes, in CSS pixels, of a bar's two labels at its rendered slot width. */
export type LabelSize = { value: number; meta: number }

const clamp = (min: number, value: number, max: number): number =>
	Math.min(max, Math.max(min, value))

/**
 * A value label such as "≈ 142.8M" is about eight characters at 0.6em each; "barely used" is
 * eleven. Size both from the pixels a slot actually renders at, so a crowded chart never lets
 * neighbouring labels collide while a wide slot stays legible.
 */
export function labelScale(slotPx: number): LabelSize {
	if (!(slotPx > 0)) return { value: 9, meta: 8 }
	return {
		value: clamp(9, slotPx / 5.2, 16),
		meta: clamp(8, slotPx / 7, 12),
	}
}
