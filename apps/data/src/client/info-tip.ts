/**
 * Opens a popover panel just under its button, kept inside the viewport, instead of the page's
 * centre. The native popover gives Escape, a click outside and touch for free; this only places it
 * and moves focus in so a keyboard or screen-reader user lands on the words it opened.
 */
export function placeInfoPanel(event: ToggleEvent): void {
	if (event.newState !== "open") return
	const panel = event.currentTarget as HTMLElement
	const button = document.querySelector<HTMLElement>(`[popovertarget="${panel.id}"]`)
	if (button === null) return
	const rect = button.getBoundingClientRect()
	const gutter = 16
	const left = Math.min(Math.max(rect.left, gutter), window.innerWidth - panel.offsetWidth - gutter)
	panel.style.inset = "auto"
	const below = rect.bottom + 8
	const fits = below + panel.offsetHeight <= window.innerHeight - gutter
	const top = fits ? below : Math.max(gutter, rect.top - 8 - panel.offsetHeight)
	panel.style.top = `${top}px`
	panel.style.left = `${Math.max(left, gutter)}px`
	panel.style.margin = "0"
	panel.focus({ preventScroll: true })
}
