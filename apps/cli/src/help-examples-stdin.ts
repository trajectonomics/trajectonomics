import { SYNC_EXIT, SYNC_STDIN } from "./help-examples-sync"
import { PROGRAM_NAME } from "./program-name"
import { PROJECTION_SCENARIO } from "./projection/testing"

/** Standard input for each example that reads stdin with `-` or a secret, by its exact command. */
export const STDIN: Record<string, string> = {
	...SYNC_STDIN,
	[`${PROGRAM_NAME} tx add --postings -`]: JSON.stringify({
		date: "2026-03-05",
		memo: "Lunch with two",
		postings: [
			{ account: "Food", amount: "200.00", currency: "THB" },
			{ account: "Misc", amount: "100.00", currency: "THB" },
			{ account: "Cash", amount: "-300.00", currency: "THB" },
		],
	}),
	[`${PROGRAM_NAME} tx amend 0194b000-0004-7000-8000-000000000004 --postings -`]: JSON.stringify({
		date: "2026-02-25",
		memo: "Venture wages, corrected",
		postings: [
			{ account: "Cash", amount: "5000.00", currency: "THB" },
			{ account: "Salary", amount: "-5000.00", currency: "THB" },
		],
	}),
	[`${PROGRAM_NAME} scenario apply base --file -`]: JSON.stringify(PROJECTION_SCENARIO),
	[`${PROGRAM_NAME} tx import - --dry-run`]:
		"date,from,to,amount,memo,external_ref,project\n2026-03-06,Cash,Food,12.00,Coffee,stmt-0002,\n",
}

/** The exit code an example documents where it is not 0: the examples that document a refusal, by exact command. */
export const EXPECTED_EXIT: Record<string, number> = {
	...SYNC_EXIT,
	[`${PROGRAM_NAME} data remove`]: 2,
	[`${PROGRAM_NAME} scenario rm base`]: 5,
}
