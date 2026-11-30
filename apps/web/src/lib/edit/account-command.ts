/**
 * The `traj` writes of the two account Edits: one document of accounts on stdin, or one account id
 * in argv. Both take `--dry-run` before the real run ([cli ADR 0088](../../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)).
 */
import { type AddAccountsEdit, accountDocument } from "./add-accounts"
import type { CloseAccountEdit } from "./close-account"

/** The argv of one write, and the standard input it reads. */
type Command = { argv: string[]; stdin?: string }

/** The write one account Edit runs, with the flags for a dry run or the real one. */
export function accountWriteCommand(
	edit: AddAccountsEdit | CloseAccountEdit,
	flags: readonly string[],
): Command {
	if (edit.kind === "close-account") return { argv: ["account", "close", edit.account, ...flags] }
	return {
		argv: ["account", "add", "--file", "-", ...flags],
		stdin: JSON.stringify(accountDocument(edit)),
	}
}
