/** Every string the Start screens show, in one place, so a sentence is changed in one file. */
export const START_WORDS = {
	welcomeHeading: "See your life and money in one picture",
	welcomeSentence: "Six short steps, about 5 minutes.",
	start: "Start",
	settingUp: "Setting up…",
	stays: "Stays on this computer, in",
	terminal: "Already use traj in a terminal?",
	reads: "This app reads",
	elsewhere: "Is your data somewhere else? Start the app with",
	folder: "set to that folder.",
	madeInTraj: "Your plan was made in traj.",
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
	worth: "Worth today ฿",
	stillOwed: "Still owed ฿",
	add: "Add",
	adding: "Adding…",
	yourAccounts: "Your accounts",
	netWorth: "Net worth",
	savingOff: "Saving is off here. To save, run",
	command: "traj dashboard",
	busy: "Busy with another change — try again.",
	templateMismatch: "The CLI's plan template no longer matches this app's contract.",
} as const

/** The status line after an account is added: "Added {name}.". */
export function addedTo(name: string): string {
	return `Added ${name}.`
}
