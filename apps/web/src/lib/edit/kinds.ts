/** The kinds of Edit, in the order the list names them. */
export const EDIT_KINDS = [
	"create-ledger",
	"copy-plan",
	"apply-plan",
	"delete-plan",
	"set-household",
	"remove-household",
	"apply-overrides",
	"merge-tax",
	"set-tax",
	"remove-tax",
	"rename-plan",
	"set-plan-notes",
	"set-main-plan",
	"record-values",
	"record-actuals",
	"start-guided-plan",
] as const
