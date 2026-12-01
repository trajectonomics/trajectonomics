// Scratch ledgers whose `traj` refuses a save-setup write on cue, for the retry after a partial save (issue #1148).

import type { ScenarioShow } from "../src/lib/contract"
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
