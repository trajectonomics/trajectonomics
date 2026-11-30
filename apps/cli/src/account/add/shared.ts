/** A refusal inside one row names that row, as ADR-0020 requires of every document form. */
export function rowPath(index: number, field: string): string {
	return `document.accounts.${index}.${field}`
}
