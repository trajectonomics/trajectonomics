import { LANGUAGES } from "../src/lib/language/languages"
import { OPENJOT_LANGUAGES } from "../src/lib/language/openjot-dictionary"
import { orgDictionaryFor } from "../src/lib/language/org-dictionary"
import { SYNC_LANGUAGES } from "../src/lib/language/sync-dictionary"
import { openJotShareImage } from "../src/lib/social/openjot-share-image"
import { orgShareImage } from "../src/lib/social/org-share-image"
import type { shareColours } from "../src/lib/social/share-colours"
import { type ShareImage, shareImage } from "../src/lib/social/share-image"
import { syncShareImage } from "../src/lib/social/sync-share-image"
import type { readShareLockup } from "./adapters/share-lockup"
import type { readShareMascot } from "./adapters/share-mascot"

/** One image file the prebuild step writes: its name and the picture it holds. */
export interface ShareImageFile {
	readonly path: string
	readonly image: ShareImage
}

/** Each page's cards in one Language, composed from the same Theme and the same lockup. */
function imagesOf(
	language: (typeof LANGUAGES)[number],
	openJot: (typeof OPENJOT_LANGUAGES)[number],
	sync: (typeof SYNC_LANGUAGES)[number],
	colours: ReturnType<typeof shareColours>,
	lockup: Awaited<ReturnType<typeof readShareLockup>>,
	mascot: Awaited<ReturnType<typeof readShareMascot>>,
): readonly ShareImageFile[] {
	return [
		{
			path: `org-${language.language}.png`,
			image: orgShareImage({
				language: language.language,
				dictionary: orgDictionaryFor(language.language),
				colours,
				lockup,
			}),
		},
		{
			path: `${language.language}.png`,
			image: shareImage({
				language: language.language,
				dictionary: language.dictionary,
				colours,
				lockup,
				mascot,
			}),
		},
		{
			path: `openjot-${language.language}.png`,
			image: openJotShareImage({
				language: openJot.language,
				dictionary: openJot.dictionary,
				colours,
				lockup,
			}),
		},
		{
			path: `sync-${language.language}.png`,
			image: syncShareImage({
				language: sync.language,
				dictionary: sync.dictionary,
				colours,
				lockup,
			}),
		},
	]
}

/** Every card the prebuild step writes: each page's card, in each Language. */
export function shareImageFiles(
	colours: ReturnType<typeof shareColours>,
	lockup: Awaited<ReturnType<typeof readShareLockup>>,
	mascot: Awaited<ReturnType<typeof readShareMascot>>,
): readonly ShareImageFile[] {
	return LANGUAGES.flatMap((entry) => {
		const openJot = OPENJOT_LANGUAGES.find((candidate) => candidate.language === entry.language)
		if (openJot === undefined) throw new Error(`no OpenJot card for ${entry.language}`)
		const sync = SYNC_LANGUAGES.find((candidate) => candidate.language === entry.language)
		if (sync === undefined) throw new Error(`no Sync card for ${entry.language}`)
		return imagesOf(entry, openJot, sync, colours, lockup, mascot)
	})
}
