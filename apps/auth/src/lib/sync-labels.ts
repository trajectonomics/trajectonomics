/**
 * The words the Sync panel shows for an id and a role. A sync id is long and random, so the panel
 * shows its first characters and keeps the whole id in the element's title, for a pointer or a
 * screen reader. Pure: the dictionary arrives as an argument.
 */
import type { SyncRole } from "../core/sync-spaces"
import type { AccountWords } from "./dictionary-account"

/** How many characters of an id the panel shows before the ellipsis. */
const SHORT_ID_LENGTH = 8

export function shortSyncId(id: string): string {
	return id.length <= SHORT_ID_LENGTH ? id : `${id.slice(0, SHORT_ID_LENGTH)}…`
}

/** Which dictionary word names each role. */
const ROLE_WORDS: Record<SyncRole, keyof AccountWords> = {
	owner: "syncRoleOwner",
	admin: "syncRoleAdmin",
	writer: "syncRoleWriter",
	reader: "syncRoleReader",
	emergency: "syncRoleEmergency",
}

/** The role's name in the language the page is in. */
export function roleWordOf(words: AccountWords, role: SyncRole): string {
	return words[ROLE_WORDS[role]]
}
