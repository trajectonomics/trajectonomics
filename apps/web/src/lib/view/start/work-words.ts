/** Step Work's own words and amount echoes, re-exported by `words.ts` where every Start string is kept. */
import { formatMoney } from "../../format/money"

/** The Work strings, spread into `START_WORDS` so a screen reads one words object. */
export const WORK_WORDS = {
	officeWorker: "Office worker",
	governmentOfficer: "Government officer",
	teacher: "Teacher",
	doctorOrNurse: "Doctor or nurse",
	engineerOrIt: "Engineer or IT",
	businessOwner: "Business owner",
	freelancer: "Freelancer",
	studentFirstJob: "Student / first job hunt",
	homemaker: "Homemaker",
	retired: "Retired",
	otherWork: "Other",
	yourWork: "Your work",
	theirWork: "Their work",
	salary: "Salary",
	earnings: "Earnings",
	bonus: "Bonus",
	incomeWord: "income",
	whatIsIt: "What is it?",
	amountBaht: "฿ amount",
	amountExample: "e.g. 25000",
	howOften: "How often",
	aMonth: "a month",
	aYear: "a year",
	stopsWhenYouStop: "Stops when you stop work?",
	yes: "Yes",
	no: "No",
	whose: "Whose?",
	both: "Both",
	addOtherIncome: "+ Add other income",
	addBonus: "+ Bonus",
	amountNeeded: "Enter an amount, or remove this row.",
	incomeNameNeeded: "Name this income, or remove this row.",
	amountFormatNeeded: "Enter an amount such as 25000, or remove this row.",
	potAmountFormat: "Enter an amount such as 25000.",
	shareMoney: "How do you two share money?",
	allTogether: "All together",
	eachOwn: "Each our own, plus a shared pot",
	putsIn: "puts in ฿",
	eachMonth: "each month",
	taxWillAsk: "You changed your income, so the Tax step will ask again.",
} as const

/** One income's echo on the picture: "Salary ฿30,000/mo", "Bonus ฿50,000/yr". */
export function incomeEcho(label: string, amount: string, frequency: "monthly" | "annual"): string {
	return `${label} ฿${formatMoney(amount)}${frequency === "monthly" ? "/mo" : "/yr"}`
}

/** One person's line in the pot: "Ploy puts in ฿15,000/mo". */
export function potEcho(name: string, amount: string): string {
	return `${name} ${WORK_WORDS.putsIn}${formatMoney(amount)}/mo`
}

/** The plan's own income line after a save: "Income in 2026: ฿120,000.00". */
export function incomeIn(year: number, amount: string): string {
	return `Income in ${year}: ฿${formatMoney(amount)}`
}
