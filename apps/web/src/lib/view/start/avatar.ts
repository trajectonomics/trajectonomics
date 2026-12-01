/**
 * Which brand layers draw each person of step You (design D): an adult is a body and, once a job is known, an
 * outfit; a dependent is one whole figure, and someone else is a neutral adult. Pure: the person in, the layer ids
 * out. `Avatar.svelte` stacks the files.
 */
import type { AvatarBody, AvatarFigure, AvatarOutfit } from "@trajectonomics/brand"
import { START_WORDS as W } from "./words"
import type { SetupPerson } from "./you"

/** The layers one person is drawn from: a body with an optional outfit, or one whole figure. */
export type AvatarLook =
	| { readonly body: AvatarBody; readonly outfit?: AvatarOutfit }
	| { readonly figure: AvatarFigure }

/** How tall a person is drawn: adults full height, the elder a little shorter, a child much shorter. */
export type AvatarSize = "adult" | "elder" | "child" | "other"

/** The body a gender draws: woman, man, or the neutral body for not listed. */
function bodyOf(gender: "woman" | "man" | undefined): AvatarBody {
	if (gender === "woman") return "woman"
	if (gender === "man") return "man"
	return "neutral"
}

/** The layers one person is drawn from. */
export function avatarLook(person: SetupPerson): AvatarLook {
	if (person.role === "dependent") {
		if (person.relation === "child") return { figure: "child" }
		if (person.relation === "parent") return { figure: "elder" }
		return { body: "neutral" }
	}
	return person.work === undefined
		? { body: bodyOf(person.gender) }
		: {
				body: bodyOf(person.gender),
				outfit: person.work,
			}
}

/** How tall one person is drawn on the picture. */
export function avatarSize(person: SetupPerson): AvatarSize {
	if (person.role !== "dependent") return "adult"
	if (person.relation === "child") return "child"
	if (person.relation === "parent") return "elder"
	return "other"
}

/** A person's name, or the fallback their role gives. */
export function displayName(person: SetupPerson): string {
	return person.name.trim() === "" ? fallbackName(person) : person.name.trim()
}

/** The short name a picture falls back to when a person has typed none. */
export function fallbackName(person: SetupPerson): string {
	if (person.role === "holder") return W.you
	if (person.role === "partner") return W.yourPartner
	if (person.relation === "child") return W.yourChild
	if (person.relation === "parent") return W.yourParent
	return W.lookedAfter
}
