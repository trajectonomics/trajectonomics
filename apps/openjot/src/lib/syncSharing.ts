// The rules the Sync sharing screens read (docs/sync-screens.md, section 14): who may do what in a
// space (the rules the log enforces, ADR 0004), how the spaces list groups, how a safety code reads
// and is typed, and which words a failed sharing command gets. Data in, data out: no I/O, no clock,
// so the rules are tested in plain Node.
import type { I18nKey } from "./i18n.ts";
import type { SyncGrantRole, SyncRole, SyncSpace } from "./api.ts";

/** The summary types a summary space can share, in the order the adapter keeps them (`core/share_summary.rs`). */
export const SUMMARY_TYPES = ["openjot.month-summary", "openretire.plan-summary"] as const;
export type SummaryType = (typeof SUMMARY_TYPES)[number];

/** Digits in a safety code: five groups of eight (`core/bundle.rs`, `safety_code`). */
export const SAFETY_CODE_DIGITS = 40;

/** Whether a role runs a space: the owner and an admin (`is_administrator`, ADR 0004). */
export function isAdministrator(role: SyncRole | null): boolean {
  return role === "owner" || role === "admin";
}

/**
 * The roles an invite may grant from this role (`plan_add`): in a summary space only `reader` is allowed
 * (ADR 0010, decision 8; `engine/share/invite.rs`). In a household space, the owner grants admin, writer or
 * reader, and an admin grants writer or reader only.
 */
export function inviteRolesFor(role: SyncRole | null, kind?: SyncSpace["kind"]): SyncGrantRole[] {
  if (kind === "summary") return isAdministrator(role) ? ["reader"] : [];
  if (role === "owner") return ["admin", "writer", "reader"];
  if (role === "admin") return ["writer", "reader"];
  return [];
}

/** Whether this role may invite someone: the owner and an admin. */
export function canInvite(role: SyncRole | null, kind?: SyncSpace["kind"]): boolean {
  return inviteRolesFor(role, kind).length > 0;
}

/** Whether this role sees the member actions (change a role, remove a member): the owner and an admin. */
export function canManageMembers(role: SyncRole | null): boolean {
  return isAdministrator(role);
}

/**
 * Whether this role may remove a member of the target role (`plan_remove`): the owner removes anyone but the
 * owner, and an admin removes only a writer or a reader.
 */
export function canRemove(actorRole: SyncRole | null, targetRole: SyncRole | null): boolean {
  if (targetRole === null) return false;
  if (actorRole === "owner") return targetRole !== "owner";
  if (actorRole === "admin") return targetRole === "writer" || targetRole === "reader";
  return false;
}

/**
 * The roles this actor may give a member of the target role (`plan_set_role`). The owner's role never changes,
 * an admin cannot touch an admin or an emergency member, and a member is never offered the role it already
 * has (`same-role`).
 */
export function settableRolesFor(
  actorRole: SyncRole | null,
  targetRole: SyncRole | null,
  kind?: SyncSpace["kind"],
): SyncGrantRole[] {
  if (!isAdministrator(actorRole) || targetRole === null || targetRole === "owner") return [];
  if (actorRole === "admin" && (targetRole === "admin" || targetRole === "emergency")) return [];
  return inviteRolesFor(actorRole, kind).filter((role) => role !== targetRole);
}

/** Whether this role may leave a space: anyone but the owner, who must hand the space over first (`plan_leave`). */
export function canLeave(role: SyncRole | null): boolean {
  return role !== null && role !== "owner";
}

/** Whether this role may choose the summary types a space shares: the owner of a summary space (`set_summaries`). */
export function canChooseSummaries(role: SyncRole | null, kind: SyncSpace["kind"]): boolean {
  return kind === "summary" && role === "owner";
}

/** Whether a space is a pending join: either waiting for acceptance, or freshly joined (`kind: null, role: null, !ledger, members: 0`). */
export function isWaiting(space: SyncSpace): boolean {
  return (
    (space.waiting !== null && space.waiting !== undefined) ||
    (!space.ledger && space.kind === null && space.role === null && space.members === 0)
  );
}

/**
 * The spaces the hub lists. The personal space has no `sync.space` record and no join waiting, so it is not
 * listed. A summary space this account reads but does not own is listed by `sync_shared`, not here.
 */
export interface SpaceGroups {
  /** Household spaces, with this account's role in each. */
  households: SyncSpace[];
  /** Summary spaces this account owns: their summary types can be switched on and off. */
  ownedSummaries: SyncSpace[];
  /** Joins sent but not accepted yet. */
  pending: SyncSpace[];
}

/** Groups the spaces list (`sync_spaces`) for the hub. */
export function groupSpaces(spaces: readonly SyncSpace[]): SpaceGroups {
  const groups: SpaceGroups = { households: [], ownedSummaries: [], pending: [] };
  for (const space of spaces) {
    if (isWaiting(space)) groups.pending.push(space);
    else if (space.kind === "household") groups.households.push(space);
    else if (space.kind === "summary" && space.role === "owner") groups.ownedSummaries.push(space);
  }
  return groups;
}

/**
 * Whether the sharing section has anything to show: a household, an owned summary, a pending join, or a summary
 * shared with this account. With none, the Sync screens keep their own layout.
 */
export function hasSharing(groups: SpaceGroups, sharedCount: number): boolean {
  return groups.households.length + groups.ownedSummaries.length + groups.pending.length + sharedCount > 0;
}

/** Whether the open invites may have join requests to check: this account administers a space it keeps. */
export function hasInvitesToCheck(spaces: readonly SyncSpace[]): boolean {
  return spaces.some(
    (space) => isAdministrator(space.role) && (space.kind === "household" || space.kind === "summary"),
  );
}

/** The summary types a space shares once one type is switched on or off, in the adapter's order. */
export function summariesAfter(current: readonly string[], type: SummaryType, on: boolean): SummaryType[] {
  const kept = new Set<string>(current);
  if (on) kept.add(type);
  else kept.delete(type);
  return SUMMARY_TYPES.filter((name) => kept.has(name));
}

/** The digits of a safety code as a person typed it, without the spaces between groups. */
export function codeDigits(input: string): string {
  return input.replace(/\D/g, "");
}

/** A safety code in groups of four digits, so it reads in a line (the adapter's groups are eight). */
export function formatSafetyCode(code: string): string {
  const digits = codeDigits(code);
  if (digits.length === 0) return code.trim();
  return digits.match(/.{1,4}/g)?.join(" ") ?? digits;
}

/** Whether a typed code is the whole of a safety code, so the person has finished typing it. */
export function isWholeCode(input: string): boolean {
  return codeDigits(input).length === SAFETY_CODE_DIGITS;
}

/** A typed code in the adapter's form: five groups of eight digits, one space apart (`bundle.rs`, `safety_code`). */
export function canonicalCode(input: string): string {
  const digits = codeDigits(input);
  if (digits.length !== SAFETY_CODE_DIGITS) return input.trim();
  return digits.match(/.{8}/g)?.join(" ") ?? digits;
}

/** Whether a typed code is the one the other phone shows. Empty input never matches. */
export function codeMatches(typed: string, code: string): boolean {
  const digits = codeDigits(typed);
  return digits.length > 0 && digits === codeDigits(code);
}

/** The words a sharing failure gets, and whether its code is printed under them. */
export interface SharingWord {
  readonly key: I18nKey;
  readonly showCode: boolean;
}

/** A failure code the screens do not list reads as this: the general words, with the code under them. */
const OTHER_WORD: SharingWord = { key: "shareErrOther", showCode: true };

/** Every failure code the sharing screens name, with its words. Codes come from `adapter/share/mod.rs` and the engine. */
const SHARING_WORDS: ReadonlyMap<string, I18nKey> = new Map<string, I18nKey>([
  ["space-unknown", "shareErrNoSpace"],
  ["personal-space", "shareErrPersonal"],
  ["owner-cannot-leave", "shareErrOwnerLeave"],
  ["member-unknown", "shareErrMemberUnknown"],
  ["same-role", "shareErrSameRole"],
  ["self-role", "shareErrSelfRole"],
  ["remove-self", "shareErrRemoveSelf"],
  ["not-allowed", "shareErrNotAllowed"],
  ["forbidden", "shareErrNotAllowed"],
  ["keys-not-vouched", "shareErrKeys"],
  ["log-busy", "shareErrLogBusy"],
  ["bad-summary", "shareErrBadSummary"],
  ["not-summary-space", "shareErrNotSummary"],
  ["join-missing", "shareErrJoinMissing"],
  ["invite-missing", "shareErrInviteMissing"],
  ["invite-expired", "shareErrInviteExpired"],
  ["bad-role", "shareErrBadRole"],
  ["already-in-household", "shareErrAlreadyHousehold"],
  ["join-needs-empty-ledger", "shareErrJoinEmpty"],
  ["not-set-up", "shareErrNotSetUp"],
  ["relay-unreachable", "shareErrRelay"],
  ["code-mismatch", "shareErrCodeMismatch"],
  ["link-invalid", "shareErrLinkInvalid"],
  ["relay-mismatch", "shareErrRelayMismatch"],
  ["bad-name", "shareErrBadName"],
  ["missing-epoch-key", "shareErrMissingKey"],
  ["space-untrusted", "shareErrUntrusted"],
  ["space-deleted", "shareErrDeleted"],
  ["relay-unauthorized", "shareErrUnauthorized"],
]);

/** The words for a failed sharing command, by its fixed code. */
export function sharingErrorWord(code: string): SharingWord {
  const key = SHARING_WORDS.get(code);
  return key === undefined ? OTHER_WORD : { key, showCode: false };
}

/** The words for a role. */
export function roleKey(role: SyncRole): I18nKey {
  switch (role) {
    case "owner":
      return "shareRoleOwner";
    case "admin":
      return "shareRoleAdmin";
    case "writer":
      return "shareRoleWriter";
    case "reader":
      return "shareRoleReader";
    case "emergency":
      return "shareRoleEmergency";
  }
}

/** The name a member is shown by: their card name, or their account id when the card has none. */
export function memberLabel(name: string | null, accountId: string): string {
  return name !== null && name.trim().length > 0 ? name.trim() : accountId;
}
