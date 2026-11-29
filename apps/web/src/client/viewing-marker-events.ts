/** The parts of the browser's pointer and key events the Overview's viewing-date slider reads (web ADR 0033). */

/** The part of a pointer event the slider uses. */
export interface MarkerPointer {
	readonly pointerId: number
	readonly pointerType: string
	readonly button: number
	readonly isPrimary: boolean
	readonly clientX: number
	readonly clientY: number
	readonly currentTarget: {
		setPointerCapture(pointerId: number): void
		getBoundingClientRect(): { left: number; width: number }
	}
}

/** The part of a keyboard event the slider uses. */
export interface MarkerKey {
	readonly key: string
	readonly altKey: boolean
	readonly ctrlKey: boolean
	readonly metaKey: boolean
	readonly shiftKey: boolean
	preventDefault(): void
}
