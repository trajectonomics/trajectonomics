// Sync's pure rules for the screens: the status the adapter reports, the relay address, the
// recovery-key check, what the Keystore reports, and the words for each failure code. No DOM, no
// Svelte and no Tauri imports, so the unit tests load it in plain Node.

import { languageTag, t, type I18nKey, type Lang } from "./i18n.ts";
import type { SyncStatus } from "./api.ts";
import { syncDeletedNoticePending } from "./syncDeleted.ts";

export type { SyncStatus };

type SyncState = SyncStatus["state"];
type HeldAuthor = SyncStatus["held"][number];

/** The status of a phone where Sync is off, before anything has been read. */
export function offStatus(): SyncStatus {
  return {
    state: "off",
    ledgerSpace: null,
    problem: null,
    reason: null,
    held: [],
    waiting: 0,
    quarantined: 0,
    reviewFlags: 0,
    lastRunAt: null,
    relayHost: null,
    notice: null,
    warnings: [],
    applied: 0,
  };
}

/** A status that says the last thing went wrong, with the fixed code of the problem. */
export function problemStatus(code: string): SyncStatus {
  return { ...offStatus(), state: "problem", problem: code };
}

const FIXED_CODE = /^[a-z][a-z0-9-]{0,63}$/;

/**
 * The code of a failed command. The adapter rejects with one fixed code; anything else reads as
 * "unknown", because a message can name a record or a relay and must never reach the screen.
 */
export function fixedCode(error: unknown): string {
  return typeof error === "string" && FIXED_CODE.test(error) ? error : "unknown";
}

const STATES: readonly SyncState[] = [
  "off",
  "locked",
  "idle",
  "syncing",
  "held",
  "problem",
  "deleted",
  "needs-setup",
];

/** Raised inside the parser for a reply that does not have the shape of a status. */
class MalformedReply extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stateOf(value: unknown): SyncState {
  const found = STATES.find((known) => known === value);
  if (found === undefined) throw new MalformedReply();
  return found;
}

function textOrNull(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") return value;
  throw new MalformedReply();
}

/** A count: a whole, non-negative number. An absent one is 0. */
function countOf(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
  throw new MalformedReply();
}

/** A time in milliseconds, or null when there is none. */
function timeOrNull(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  return countOf(value);
}

function textList(value: unknown): string[] {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value as string[];
  }
  throw new MalformedReply();
}

function heldList(value: unknown): HeldAuthor[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new MalformedReply();
  return value.map((entry: unknown) => {
    if (!isRecord(entry) || typeof entry.author !== "string") throw new MalformedReply();
    return { author: entry.author, count: countOf(entry.count), deleted: countOf(entry.deleted) };
  });
}

/**
 * The status a command answered with. Missing fields take their defaults. A reply that is not a
 * status at all reads as a problem with the code `bad-status`, so a screen never guesses.
 */
export function parseSyncStatus(raw: unknown): SyncStatus {
  if (!isRecord(raw)) return problemStatus("bad-status");
  try {
    return {
      state: stateOf(raw.state),
      ledgerSpace: textOrNull(raw.ledgerSpace),
      problem: textOrNull(raw.problem),
      reason: textOrNull(raw.reason),
      held: heldList(raw.held),
      waiting: countOf(raw.waiting),
      quarantined: countOf(raw.quarantined),
      reviewFlags: countOf(raw.reviewFlags),
      lastRunAt: timeOrNull(raw.lastRunAt),
      relayHost: textOrNull(raw.relayHost),
      notice: textOrNull(raw.notice),
      warnings: textList(raw.warnings),
      applied: countOf(raw.applied),
    };
  } catch {
    // The field readers throw nothing but MalformedReply, so every throw here is a malformed reply.
    return problemStatus("bad-status");
  }
}

/** What the Keystore holds, as its bridge reports it (`SyncKeystore.load`). */
export type SyncKeysRead =
  | { state: "none" }
  | { state: "unreadable" }
  | { state: "error" }
  | { state: "ok"; blob: string; recoveryKey?: string };

/**
 * Reads the bridge's JSON. Anything that is not one of its answers is `error`, and an `error` keeps
 * a locked state locked: a Keystore fault must never drop the sync state.
 */
export function parseSyncKeys(json: unknown): SyncKeysRead {
  if (typeof json !== "string") return { state: "error" };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { state: "error" };
  }
  if (!isRecord(raw)) return { state: "error" };
  switch (raw.state) {
    case "none":
      return { state: "none" };
    case "unreadable":
      return { state: "unreadable" };
    case "ok": {
      if (typeof raw.blob !== "string" || raw.blob === "") return { state: "error" };
      if (raw.recoveryKey === undefined || raw.recoveryKey === "") {
        return { state: "ok", blob: raw.blob };
      }
      if (typeof raw.recoveryKey !== "string") return { state: "error" };
      return { state: "ok", blob: raw.blob, recoveryKey: raw.recoveryKey };
    }
    default:
      return { state: "error" };
  }
}

/** The result of reading the relay address the person typed: its origin, or the word for why not. */
export type RelayAddress =
  | { ok: true; url: string }
  | { ok: false; error: "syncUrlInvalid" | "syncUrlNeedsHttps" };

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
/** Whitespace, a query, a fragment or user info: none of them is in a relay address. */
const FORBIDDEN = /[\s?#@]/;
/** What a host and its port may be made of: letters, digits, dot, dash, underscore, colon and brackets. */
const HOST_CHARACTERS = /^[\p{L}\p{M}0-9._:\[\]-]+$/u;
const DIGITS = /^[0-9]+$/;

/** The four numbers of a dotted-decimal IPv4 address, or null when the host is not one. */
function ipv4Octets(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    const octet = Number(part);
    // A leading zero is refused: some readers take `010` to be octal 8.
    if (!DIGITS.test(part) || String(octet) !== part || octet > 255) return null;
    octets.push(octet);
  }
  return octets;
}

/**
 * Whether a plain `http:` host stays on the home network: loopback (`127.0.0.1`, `localhost` or
 * `[::1]`), or a private IPv4 address (`10.0.0.0/8`, `172.16.0.0/12` or `192.168.0.0/16`). The host
 * is matched as typed: no name is looked up, and no name other than `localhost` counts.
 */
function isHomeHost(host: string): boolean {
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") return true;
  const octets = ipv4Octets(host);
  if (octets === null) return false;
  const [first = -1, second = -1] = octets;
  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}

/** The host and the port of an authority, or null when it has any other shape. An IPv6 host is in brackets. */
function splitAuthority(authority: string): { host: string; port: string | null } | null {
  if (authority.startsWith("[")) {
    const close = authority.indexOf("]");
    if (close === -1) return null;
    const host = authority.slice(0, close + 1);
    const rest = authority.slice(close + 1);
    if (rest === "") return { host, port: null };
    return rest.startsWith(":") && DIGITS.test(rest.slice(1))
      ? { host, port: rest.slice(1) }
      : null;
  }
  const parts = authority.split(":");
  if (parts.length > 2) return null;
  const [host = "", port] = parts;
  if (port === undefined) return { host, port: null };
  return DIGITS.test(port) ? { host, port } : null;
}

/** Whether the URL parser accepts the text. It has the last word on a port above 65535 and on an IP literal. */
function parsesAsUrl(text: string): boolean {
  try {
    new URL(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The relay's origin from what the person typed. The adapter's `origin_of` (src-tauri/src/sync/adapter/
 * relay.rs) takes this same rule in a parallel pull request, so the two agree once both have landed.
 * Text with no scheme is read as `https://`, as it always was.
 * The address has no whitespace, query, fragment or user info, and its path is empty or `/`. `https`
 * takes any host and an optional port. Plain `http` takes only an explicit port and a home host
 * (`isHomeHost`), because the token must stay off the open net. The scheme and host come out in lower
 * case, and the port is kept as typed.
 */
export function relayUrl(input: string): RelayAddress {
  const invalid: RelayAddress = { ok: false, error: "syncUrlInvalid" };
  const typed = input.trim();
  if (typed === "" || FORBIDDEN.test(typed)) return invalid;
  const scheme = SCHEME.exec(typed);
  const protocol = (scheme?.[1] ?? "https").toLowerCase();
  if (protocol !== "https" && protocol !== "http") return invalid;
  const rest = (scheme === null ? typed : typed.slice(scheme[0].length)).toLowerCase();
  const slash = rest.indexOf("/");
  const authority = slash === -1 ? rest : rest.slice(0, slash);
  const path = slash === -1 ? "" : rest.slice(slash);
  if (path !== "" && path !== "/") return invalid;
  const parts = splitAuthority(authority);
  if (parts === null || parts.host === "" || !HOST_CHARACTERS.test(authority)) return invalid;
  if (protocol === "http" && (parts.port === null || !isHomeHost(parts.host))) {
    return { ok: false, error: "syncUrlNeedsHttps" };
  }
  const url = `${protocol}://${authority}`;
  return parsesAsUrl(url) ? { ok: true, url } : invalid;
}

/** The characters a recovery key has once its spaces and dashes are taken out. */
export const RECOVERY_KEY_CHARACTERS = 56;

/** How many characters a typed recovery key has, not counting its spaces and dashes. */
export function recoveryKeyLength(input: string): number {
  return [...input.replace(/[\s-]/g, "")].length;
}

/** The recovery key is written in 14 groups, numbered from 0 to 13. */
export const RECOVERY_GROUPS = 14;

/**
 * The two groups the check step asks for: different, and sorted. `random` returns a number from 0
 * up to, but not including, 1. `Math.random` is enough: it picks what to ask and protects nothing.
 */
export function pickCheckGroups(random: () => number): [number, number] {
  const first = Math.floor(random() * RECOVERY_GROUPS);
  let second = Math.floor(random() * (RECOVERY_GROUPS - 1));
  if (second >= first) second += 1;
  return first < second ? [first, second] : [second, first];
}

/** A typed group read the way the key is written: surrounding spaces dropped, upper case, `O` as `0`, and `I` and `L` as `1`. */
export function normaliseGroup(input: string): string {
  return input.trim().toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** The screen a failure is shown on: the Turn on flow, the Add flow, the recovery key check, or the status screen's problem card. */
export type SyncFailure = "turn-on" | "add" | "confirm" | "problem";

/** The words for one code on one screen: their key, and whether the code is printed under them. */
export interface SyncWord {
  readonly key: I18nKey;
  readonly showCode: boolean;
}

function word(key: I18nKey, showCode = false): SyncWord {
  return { key, showCode };
}

/** A code the screen does not list reads as this: the general words, with the code under them. */
const OTHER_WORD = word("syncErrOther", true);
const UNTRUSTED_WORD = word("syncErrUntrusted", true);

/**
 * Every failure code the screens know, with its words on each screen.
 * A code with no row for a screen reads as `OTHER_WORD`.
 */
const FAILURE_WORDS: ReadonlyMap<string, Partial<Record<SyncFailure, SyncWord>>> = new Map([
  [
    "relay-unreachable",
    {
      "turn-on": word("syncErrNoServer"),
      add: word("syncErrNoServer"),
      problem: word("syncErrUnreachable"),
    },
  ],
  [
    "relay-unauthorized",
    {
      "turn-on": word("syncErrToken"),
      add: word("syncErrToken"),
      problem: word("syncErrTokenRun", true),
    },
  ],
  [
    "relay-bad-reply",
    {
      "turn-on": word("syncErrBadReply"),
      add: word("syncErrBadReply"),
      problem: word("syncErrBadReply", true),
    },
  ],
  [
    "bad-cursor",
    {
      "turn-on": word("syncErrBadCursor"),
      add: word("syncErrBadCursor"),
      problem: word("syncErrBadCursor", true),
    },
  ],
  ["bad-relay-url", { "turn-on": word("syncErrBadUrl"), add: word("syncErrBadUrl") }],
  ["account-has-sync", { "turn-on": word("syncErrHasSync") }],
  ["no-sync-account", { add: word("syncErrNoSync") }],
  ["password-weak", { "turn-on": word("syncErrWeak") }],
  [
    "password-wrong",
    { "turn-on": word("syncErrPassword"), add: word("syncErrPassword") },
  ],
  ["recovery-wrong", { add: word("syncErrRecovery") }],
  ["keys-held", { "turn-on": word("syncErrKeysHeld"), add: word("syncErrKeysHeld") }],
  [
    "space-missing",
    { add: word("syncErrSpaceGone"), problem: word("syncErrSpaceGone", true) },
  ],
  [
    "space-deleted",
    { add: word("syncErrSpaceGone"), problem: word("syncErrSpaceGone", true) },
  ],
  [
    "bad-generation",
    {
      "turn-on": word("syncErrBadGeneration"),
      add: word("syncErrBadGeneration"),
      problem: word("syncErrBadGeneration", true),
    },
  ],
  ["keys-corrupt", { add: UNTRUSTED_WORD }],
  ["bad-log", { add: UNTRUSTED_WORD }],
  ["space-not-yours", { add: UNTRUSTED_WORD }],
  ["unknown-epoch", { add: UNTRUSTED_WORD }],
  ["envelope-not-for-account", { add: UNTRUSTED_WORD }],
  ["bad-state", { add: UNTRUSTED_WORD }],
  [
    "store-failed",
    {
      "turn-on": word("syncErrStore"),
      add: word("syncErrStore"),
      problem: word("syncErrStore", true),
    },
  ],
  [
    "keys-not-saved",
    { "turn-on": word("syncErrKeys"), add: word("syncErrKeys") },
  ],
  ["keys-not-forgotten", { confirm: word("syncErrForget") }],
  ["demo", { "turn-on": word("syncErrDemo"), add: word("syncErrDemo") }],
  ["pull-too-large", { problem: word("syncErrTooLarge", true) }],
  ["devices-disagree", { problem: word("syncErrDisagree", true) }],
]);

/** The words for a failure code on the given screen. */
export function syncFailureWord(code: string, failure: SyncFailure): SyncWord {
  return FAILURE_WORDS.get(code)?.[failure] ?? OTHER_WORD;
}

/**
 * The state a screen shows: `syncing` while a call is in flight (the controller's `busy`), and the
 * adapter's state otherwise. A run in flight shows the same screen whatever the state was before it.
 */
export function shownState(status: SyncStatus, busy: boolean): SyncStatus["state"] {
  return busy ? "syncing" : status.state;
}

/**
 * The Info row's line. The first match wins: a recovery key still to confirm, then the state. A
 * `locked` Sync is not syncing, so it reads as "Not syncing", never as "On".
 */
export function syncRowKey(status: SyncStatus, busy: boolean, recoveryPending: boolean): I18nKey {
  if (recoveryPending) return "syncRowFinish";
  switch (shownState(status, busy)) {
    case "off":
      return "syncRowOff";
    case "held":
    case "needs-setup":
      return "syncRowAttention";
    case "problem":
    case "deleted":
    case "locked":
      return "syncRowProblem";
    case "syncing":
      return "syncRowSyncing";
    default:
      return "syncRowOn";
  }
}

/**
 * Whether the Info button wears its dot: a hold, a restored phone, a problem other than an
 * unreachable server, a recovery key the person has not confirmed yet, or a deleted space whose
 * one-time notice the person has not seen yet (`deletedPending`, read from the seen mark by default).
 */
export function syncNeedsAttention(
  status: SyncStatus,
  recoveryPending: boolean,
  deletedPending: boolean = syncDeletedNoticePending(status),
): boolean {
  if (recoveryPending) return true;
  if (status.state === "held" || status.state === "needs-setup") return true;
  if (status.state === "deleted") return deletedPending;
  return status.state === "problem" && status.problem !== "relay-unreachable";
}

/** Whether the other-phones banner says Sync is on here: a state a phone that runs Sync can be in. */
export function syncIsOnHere(status: SyncStatus): boolean {
  switch (status.state) {
    case "locked":
    case "idle":
    case "syncing":
    case "held":
    case "problem":
    case "deleted":
      return true;
    default:
      return false;
  }
}

/**
 * The status line's time: `HH:mm` when the last run was today, else the day, the month and the time.
 * The relay's host follows after a dot when there is one. `now` is passed in, so the line is a pure
 * function of its inputs.
 */
export function lastRunLabel(
  lastRunAt: number | null,
  now: number,
  lang: Lang,
  relayHost: string | null,
): string {
  let line = t(lang, "syncNeverRun");
  if (lastRunAt !== null) {
    const when = new Date(lastRunAt);
    const tag = languageTag(lang);
    const time = new Intl.DateTimeFormat(tag, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(when);
    const sameDay = when.toDateString() === new Date(now).toDateString();
    const stamp = sameDay
      ? time
      : `${new Intl.DateTimeFormat(tag, { day: "numeric", month: "short" }).format(when)} ${time}`;
    line = t(lang, "syncLastRun").replace("{time}", stamp);
  }
  return relayHost === null ? line : `${line} · ${relayHost}`;
}

/** The recovery key's groups, in the order the key writes them. A key with no dashes is cut into fours. */
export function recoveryGroups(key: string): string[] {
  const parts = key.split(/[\s-]+/).filter((part) => part !== "");
  if (parts.length === RECOVERY_GROUPS) return parts;
  const joined = parts.join("");
  const groups: string[] = [];
  for (let start = 0; start < joined.length; start += 4) {
    groups.push(joined.slice(start, start + 4));
  }
  return groups;
}

/** The held changes added up over every author: how many would delete a record, and how many would change one. */
export function heldTotals(held: readonly HeldAuthor[]): { deleted: number; changed: number } {
  return held.reduce(
    (sum, entry) => ({
      deleted: sum.deleted + entry.deleted,
      changed: sum.changed + Math.max(0, entry.count - entry.deleted),
    }),
    { deleted: 0, changed: 0 },
  );
}

/** The two held-change buttons: Keep this phone's records, or Apply them here too. */
export type HoldChoice = "keep" | "apply";

/** An armed held-change button: which one, and the counts on screen when it was armed. */
export interface HoldArm {
  readonly choice: HoldChoice;
  readonly deleted: number;
  readonly changed: number;
}

/** What a tap on a held-change button does: arm it, or decide the hold with it. */
export type HoldTap = { readonly action: "arm"; readonly arm: HoldArm } | { readonly action: "decide" };

/**
 * One tap on a held-change button. The first tap arms it. A second tap decides the hold only when the
 * arm is for the same button and for the counts on screen now. A tap on the other button arms that
 * one instead, and an arm made for counts that have since moved arms again.
 */
export function holdTap(
  arm: HoldArm | null,
  choice: HoldChoice,
  totals: { readonly deleted: number; readonly changed: number },
): HoldTap {
  const armedHere =
    arm !== null &&
    arm.choice === choice &&
    arm.deleted === totals.deleted &&
    arm.changed === totals.changed;
  if (armedHere) return { action: "decide" };
  return { action: "arm", arm: { choice, deleted: totals.deleted, changed: totals.changed } };
}

/** The codes a relay answers with on the server step, whichever flow asked. */
const SERVER_CODES: ReadonlySet<string> = new Set([
  "relay-unreachable",
  "relay-unauthorized",
  "relay-bad-reply",
  "bad-generation",
  "bad-cursor",
  "bad-relay-url",
]);

/**
 * The step a failed turn-on shows its words on: the server step, the password step, or the Off
 * screen once the keys did not reach the Keystore and Sync is off again.
 */
export function turnOnFailureStep(code: string): "server" | "password" | "off" {
  if (code === "keys-not-saved") return "off";
  return SERVER_CODES.has(code) ? "server" : "password";
}

/** The step a failed add shows its words on: the server step, or the unlock step. */
export function addFailureStep(code: string): "server" | "unlock" {
  return SERVER_CODES.has(code) ? "server" : "unlock";
}
