/** Every string the Start screens show, in one place, so a sentence is changed in one file. */
import { HAVE_WORDS } from "./have-words"
import { PICTURE_SHEET_WORDS } from "./picture-sheet-words"
import { SPEND_WORDS } from "./spend-words"
import { STOP_WORDS } from "./stop-words"
import { TAX_WORDS } from "./tax-words"
import { WORK_WORDS } from "./work-words"

export * from "./have-words"
export * from "./spend-words"
export * from "./stop-words"
export * from "./tax-words"
export { incomeEcho, incomeIn, potEcho } from "./work-words"

export const START_WORDS = {
	...WORK_WORDS,
	...SPEND_WORDS,
	...HAVE_WORDS,
	...TAX_WORDS,
	...STOP_WORDS,
	...PICTURE_SHEET_WORDS,
	welcomeHeading: "See your life and money in one picture",
	welcomeSentence: "Six short steps, about 5 minutes.",
	start: "Start",
	settingUp: "Setting up…",
	stays: "Stays on this computer, in",
	terminal: "Already use openretire in a terminal?",
	reads: "This app reads",
	elsewhere: "Is your data somewhere else? Start the app with",
	folder: "set to that folder.",
	madeInTraj: "Your plan was made in openretire.",
	changeOnPlan: "Change it on Plan.",
	back: "Back",
	openDashboard: "Open my Dashboard",
	changeAnswers: "Change answers",
	lifeHeading: "Your life",
	reading: "Loading…",
	unreadable: "These figures could not be read.",
	have: "Have",
	owe: "Owe",
	name: "Name",
	add: "Add",
	adding: "Adding…",
	yourAccounts: "Your accounts",
	netWorth: "Net worth",
	savingOff: "Saving is off here. To save, run",
	command: "openretire dashboard",
	busy: "Busy with another change — try again.",
	templateMismatch: "The CLI's plan template no longer matches this app's contract.",
	nothingSaved: "Nothing was saved.",
	saving: "Saving…",
	nextSaves: "Next saves this step.",
	yourName: "Your name",
	namePlaceholder: "Ploy",
	youAre: "You are",
	theyAre: "They are",
	woman: "Woman",
	man: "Man",
	notListed: "Not listed / prefer not to say",
	born: "Born",
	bornYear: "Born year",
	birthMonth: "Birth month",
	planForLife: "Plan for life to",
	whoAreThey: "Who are they?",
	partner: "Partner",
	partnerName: "Partner's name",
	child: "Child",
	parent: "Parent",
	someoneElse: "Someone else",
	addPartner: "+ Add partner",
	addSomeone: "+ Add someone you look after",
	remove: "Remove",
	you: "You",
	yourPartner: "Your partner",
	yourChild: "Your child",
	yourParent: "Your parent",
	lookedAfter: "Someone you look after",
	noName: "No name yet",
	moveToPicture: "See the picture",
	openPicture: "Open the picture of your household",
} as const

/** The status line after an account is added: "Added {name}.". */
export function addedTo(name: string): string {
	return `Added ${name}.`
}

/** A Remove button's accessible name: "Remove Salary of Ploy", with the row's number when its label repeats. */
export function removeIncomeName(label: string, owner: string, number: number | null): string {
	const named = label.trim() === "" ? START_WORDS.incomeWord : label.trim()
	return `${START_WORDS.remove} ${named}${number === null ? "" : ` ${number}`} of ${owner}`
}

/** The echo under a person while they type: "turns 23 this year". */
export function ageThisYear(age: number): string {
	return `turns ${age} this year`
}

/** The birth-year option's label: "2003 · turns 23 this year". */
export function birthYearLabel(year: number, age: number): string {
	return `${year} · turns ${age} this year`
}

/** The sentence under the life select for the chosen gender. */
export function lifeLine(gender: "woman" | "man" | undefined): string {
	if (gender === "woman") return "Most Thai women live to about 80. Planning longer keeps you safe."
	if (gender === "man") return "Most Thai men live to about 72. Planning longer keeps you safe."
	return "Most people in Thailand live to about 77. Planning longer keeps you safe."
}

/** The strip's line: "You · 1 of 6". */
export function stepStrip(label: string, number: number, count: number): string {
	return `${label} · ${number} of ${count}`
}
