// A scratch ledger where another process rewrites the plan between this save's real apply and its full household
// write, then the tax dry run is refused, for the retry after a partial save (issue #1148).

import type { Editor } from "./serve-edit"
import { openScriptedLedger } from "./setup-ledger.test-support"

/**
 * On this save's full household write (no `--if-hash`, not a dry run), writes the other process's 99,000.00 over
 * "My plan" first, then writes the household onto it; the tax dry run is refused once `busy-tax` sits beside the
 * ledger. The save's apply has already landed, so this is the reviewer's interleaving.
 */
const WRITTEN_THEN_REFUSED_TAX = `
if [ "$1" = scenario ] && [ "$2" = household ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*) ;;
		*" --if-hash "*) ;;
		*)
			if [ -e "$TRAJ_HOME/../written-then-tax" ]; then
				rm -f "$TRAJ_HOME/../written-then-tax"
				"$TRAJ_REAL" scenario apply "My plan" --set flows.in-1.amount=9900000 --json >/dev/null
			fi
			;;
	esac
fi
if [ "$1" = scenario ] && [ "$2" = tax ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*)
			if [ -e "$TRAJ_HOME/../busy-tax" ]; then
				rm -f "$TRAJ_HOME/../busy-tax"
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` interleaves another writer's apply and refuses the tax dry run once flagged. */
export function openWrittenBeforeTaxLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-interleave-", WRITTEN_THEN_REFUSED_TAX)
}

/**
 * On this save's tax dry run, sets the plan's notes as another process could (a version-only change: its content
 * hash and household stay), then refuses the dry run once `busy-tax` sits beside the ledger.
 */
const NOTES_THEN_REFUSED_TAX = `
if [ "$1" = scenario ] && [ "$2" = tax ] && [ "$3" = "My plan" ]; then
	case " $* " in
		*" --dry-run "*)
			if [ -e "$TRAJ_HOME/../busy-tax" ]; then
				rm -f "$TRAJ_HOME/../busy-tax"
				printf '%s' 'another process wrote these' | "$TRAJ_REAL" scenario notes "My plan" --file - --json >/dev/null
				printf '%s\\n' '{"error":{"code":"database_busy","exitCode":2,"message":"The ledger is busy."}}' >&2
				exit 2
			fi
			;;
	esac
fi
exec "$TRAJ_REAL" "$@"
`

/** A new scratch ledger whose `traj` writes another process's notes and refuses the tax dry run once flagged. */
export function openNotesBeforeTaxLedger(): Promise<Editor> {
	return openScriptedLedger("traj-web-setup-notes-", NOTES_THEN_REFUSED_TAX)
}
