// Scratch ledgers whose `traj` refuses a save-setup write on cue, for the retry after a partial save (issue #1148).

import type { ScenarioShow } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { setupHousehold } from "../src/lib/edit/setup-household"
import type { Editor } from "./serve-edit"
import { openScriptedLedger } from "./setup-ledger.test-support"

/** Refuses the real apply of "My plan" once `fail-apply` sits beside the ledger, then removes the flag. */
const REFUSE_REAL_APPLY = `
if [ "$1" = scenario ] && [ "$2" = apply ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*) ;;
		*)
			if [ -e "$TRAJ_HOME/../fail-apply" ]; then
				rm -f "$TRAJ_HOME/../fail-apply"
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** Refuses the dry apply of "My plan" once `fail-dry` sits beside the ledger, then removes the flag. */
const REFUSE_DRY_APPLY = `
if [ "$1" = scenario ] && [ "$2" = apply ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*)
			if [ -e "$TRAJ_HOME/../fail-dry" ]; then
				rm -f "$TRAJ_HOME/../fail-dry"
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` refuses the real apply once `fail-apply` sits beside the ledger. */
export function openRefusingApplyLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-apply-", REFUSE_REAL_APPLY)
}

/** The couple's full household with the holder's life expectancy at 99: a change another process makes between writes. */
const COUPLE_HOUSEHOLD = setupHousehold(coupleBody({ accountOwners: [] }))
const OTHER_HOUSEHOLD = JSON.stringify({
	...COUPLE_HOUSEHOLD,
	people: COUPLE_HOUSEHOLD.people.map((person) =>
		person.id === "me" ? { ...person, lifeExpectancy: 99 } : person,
	),
})

/** Writes that other household between the stripped write and the plan apply, then refuses the apply once flagged. */
const WRITE_THEN_FAIL_APPLY = `
if [ "$1" = scenario ] && [ "$2" = apply ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*) ;;
		*)
			if [ -e "$TRAJ_HOME/../write-then-fail-apply" ]; then
				rm -f "$TRAJ_HOME/../write-then-fail-apply"
				printf '%s' '${OTHER_HOUSEHOLD}' | "$TRAJ_REAL" scenario household "My plan" --file - --json >/dev/null
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` writes another process's household then refuses the apply once flagged. */
export function openWrittenThenRefusedLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-written-", WRITE_THEN_FAIL_APPLY)
}

/** Refuses the real household write once `fail-household` sits beside the ledger, then removes the flag. */
const REFUSE_REAL_HOUSEHOLD = `
if [ "$1" = scenario ] && [ "$2" = household ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*) ;;
		*)
			if [ -e "$TRAJ_HOME/../fail-household" ]; then
				rm -f "$TRAJ_HOME/../fail-household"
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` refuses the real household once `fail-household` sits beside the ledger. */
export function openRefusingRealHouseholdLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-household-", REFUSE_REAL_HOUSEHOLD)
}

/** Refuses the real tax write once `fail-tax` sits beside the ledger, then removes the flag. */
const REFUSE_REAL_TAX = `
if [ "$1" = scenario ] && [ "$2" = tax ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*) ;;
		*)
			if [ -e "$TRAJ_HOME/../fail-tax" ]; then
				rm -f "$TRAJ_HOME/../fail-tax"
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` refuses the real tax once `fail-tax` sits beside the ledger. */
export function openRefusingRealTaxLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-tax-", REFUSE_REAL_TAX)
}

/** A new scratch ledger whose `traj` refuses the dry apply once `fail-dry` sits beside the ledger. */
export function openRefusingDryLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-dry-", REFUSE_DRY_APPLY)
}

/** The stop-work Milestone's date, which the household's age anchor wrote. */
export function stopDate(plan: ScenarioShow["scenario"]): string | undefined {
	const milestone = (plan.document.milestones ?? []).find(
		(entry) => (entry as { id?: string }).id === "stop-work",
	) as { criteria?: { on?: string }[] } | undefined
	return milestone?.criteria?.[0]?.on
}
