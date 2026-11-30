/** Every string the Start screens show, in one place, so a sentence is changed in one file. */
export const START_WORDS = {
	welcomeTitle: "See your money in one picture",
	welcomeSentence: "Add what you have and owe, then see when you could stop working.",
	welcomeSteps: ["Accounts", "Plan", "Your answer"] as const,
	whatComesNext: "What comes next",
	duration: "About 5 minutes",
	start: "Start",
	settingUp: "Setting up…",
	stays: "Stays on this computer, in",
	terminal: "Already use traj in a terminal?",
	reads: "This app reads",
	elsewhere: "Is your data somewhere else? Start the app with",
	folder: "set to that folder.",
	accountsTitle: "What do you have?",
	accountsIntro: "Start with the big ones. You can add more on Net worth any time.",
	netWorth: "Net worth",
	have: "Have",
	owe: "Owe",
	name: "Name",
	worth: "Worth today ฿",
	stillOwed: "Still owed ฿",
	add: "Add",
	adding: "Adding…",
	yourAccounts: "Your accounts",
	next: "Next: your plan",
	skip: "Skip for now",
	overview: "Go to Overview",
	stepAccounts: "Accounts",
	stepPlan: "Plan",
	stepDone: "Done",
	savingOff: "Saving is off here. To save, run",
	command: "traj dashboard",
} as const

/** The status line after an account is added: "Added {name}.". */
export function addedTo(name: string): string {
	return `Added ${name}.`
}
