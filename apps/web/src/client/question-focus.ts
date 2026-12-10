/**
 * Brings a question into view and takes focus for it, so a keyboard reader lands on its words. Returns the control
 * that had focus before, for the question's Stay to return focus to.
 */
export function takeQuestionFocus(question: HTMLElement): HTMLElement | null {
	const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
	question.scrollIntoView({ block: "nearest" })
	question.focus({ preventScroll: true })
	return before
}

/** Puts focus back on a control, when there is one. */
export function returnFocus(control: HTMLElement | null): void {
	control?.focus()
}

/**
 * Focuses a control only when focus has fallen to `<body>`: the control that held it is gone, so nothing else has
 * claimed it. Where focus already sits -- a Stay that returned it, or anywhere the person has since moved -- it
 * stays there, so a sentence that runs after such a return never steals it back.
 */
export function focusIfLost(control: HTMLElement): void {
	const active = document.activeElement
	if (active === null || active === document.body) control.focus()
}
