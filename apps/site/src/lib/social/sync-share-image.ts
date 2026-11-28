import type { Language } from "../language/language"
import { languageEntry } from "../language/languages"
import type { SyncDictionary } from "../language/sync-dictionary"
import { SYNC_PATH } from "../site/sync"
import type { ShareLockup } from "./lockup"
import { syncShareImagePath } from "./share-advert"
import type { ShareColours } from "./share-colours"
import { composeShareImage, HOST, type ShareImage } from "./share-compose"

/** Everything the Sync card is composed from: its words, its colours, and the lockup. */
export interface SyncShareImageInput {
	readonly language: Language
	readonly dictionary: SyncDictionary
	readonly colours: ShareColours
	readonly lockup: ShareLockup
}

/** The Sync page's card: the page's one-line summary, under the Site's own lockup and host. */
export function syncShareImage(input: SyncShareImageInput): ShareImage {
	return composeShareImage({
		language: input.language,
		languageName: languageEntry(input.language).dictionary.languageName,
		statement: input.dictionary.description,
		path: syncShareImagePath(input.language),
		host: `${HOST}${SYNC_PATH}`.replace(/\/$/, ""),
		colours: input.colours,
		lockup: input.lockup,
	})
}
