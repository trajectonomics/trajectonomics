// The Sync store and what the screens do with it. The store
// holds what the screens read. The actions call the adapter through `api`, the Keystore through
// `keystore`, and start runs through `runner`. A failure comes back as a fixed code, never as a
// message. Only `svelte/store` and the pure modules are imported, so the unit tests load it in Node.

import { get, writable } from "svelte/store";
import type { api, SyncKeystoreReply, SyncStatus, SyncTurnOnReply } from "./api.ts";
import {
  fixedCode,
  offStatus,
  parseSyncKeys,
  parseSyncStatus,
  problemStatus,
  type SyncKeysRead,
} from "./sync.ts";
import { syncDeletedNoticePending } from "./syncDeleted.ts";

/** What the screens read. `busy` is true while a call is in flight, and the screens show `syncing` then. */
export interface SyncState {
  /** Set once the first boot has read the adapter and the Keystore, even when Sync is off. */
  booted: boolean;
  status: SyncStatus;
  /** The recovery key the check step still has to confirm, or null once it is confirmed or there is none. */
  recoveryKey: string | null;
  busy: boolean;
}

/** The states a sync run may start in: Sync is on, and its keys are where a run can use them. */
const RUNNABLE_STATES: readonly SyncStatus["state"][] = ["idle", "syncing", "held", "problem"];

/**
 * Whether a sync run may start: the store has booted, no recovery key is still waiting to be
 * confirmed, and the state syncs. `off`, `locked`, `deleted` and `needs-setup` never run, so a
 * deleted space is not run for on open, on coming to the front, after a write, or every 5 minutes.
 */
export function syncRunEnabled(state: SyncState): boolean {
  return state.booted && !state.recoveryKey && RUNNABLE_STATES.includes(state.status.state);
}

/** The outcome of an action. A failure carries the fixed code the screen maps to its words (sync.ts). */
export type SyncResult = { ok: true } | { ok: false; code: string };

/** The Keystore as the controller uses it. Every call answers, and none throws. */
export interface SyncKeystore {
  /** Keeps the keystore blob and the recovery key ("" for none). True when both are kept. */
  save(blob: string, recoveryKey: string): boolean;
  load(): SyncKeysRead;
  /** Removes the recovery key only. True when it is gone. */
  forgetRecovery(): boolean;
  /** Removes both values. True when they are gone. */
  clear(): boolean;
}

/** The four optional methods of `window.MooJotAndroid` (api.ts), as the controller reads them. */
type Bridge = Partial<NonNullable<Window["MooJotAndroid"]>>;

/**
 * The Keystore through the bridge. A missing method, a throw or a reply that is not JSON reads as
 * the safe answer: `error` for a load, `false` for the rest. A browser has no bridge at all.
 */
export function keystoreOf(bridge: () => Bridge | undefined): SyncKeystore {
  const flag = (call: (methods: Bridge) => boolean | undefined): boolean => {
    try {
      return call(bridge() ?? {}) === true;
    } catch {
      return false;
    }
  };
  return {
    save: (blob, recoveryKey) => flag((methods) => methods.syncSaveKeys?.(blob, recoveryKey)),
    load: () => {
      try {
        return parseSyncKeys(bridge()?.syncLoadKeys?.());
      } catch {
        return { state: "error" };
      }
    },
    forgetRecovery: () => flag((methods) => methods.syncForgetRecoveryKey?.()),
    clear: () => flag((methods) => methods.syncClearKeys?.()),
  };
}

/** The Keystore of the running page, read at each call. */
export function windowKeystore(): SyncKeystore {
  return keystoreOf(() => (typeof window === "undefined" ? undefined : window.MooJotAndroid));
}

/** The adapter's commands the controller calls. */
export type SyncApi = Pick<
  typeof api,
  "syncStatus" | "syncTurnOn" | "syncAddPhone" | "syncUnlock" | "syncNow" | "syncDecideHold" | "syncTurnOff"
>;

/** The runner's one entry the controller uses: a run now, by hand or not. */
export interface SyncRunnerHandle {
  now(manual?: boolean): void;
}

export interface SyncControllerDeps {
  api: SyncApi;
  keystore: SyncKeystore;
  runner: SyncRunnerHandle;
  /** Called with each status whose `applied` is above 0: records were written, so the app reloads its screens. */
  onApplied?: () => void;
}

/** What the Turn on step sends: the relay's address, the server token, and the new sync password. */
export interface TurnOnInput {
  relayUrl: string;
  token: string | null;
  password: string;
}

/** What the Add step sends: the relay's address, the server token, and the sync password or the recovery key. */
export interface AddInput {
  relayUrl: string;
  token: string | null;
  secret: { password: string } | { recoveryKey: string };
}

/** The store, and the actions the screens call. */
export function createSyncController(deps: SyncControllerDeps) {
  const { api, keystore, runner } = deps;
  const store = writable<SyncState>({
    booted: false,
    status: offStatus(),
    recoveryKey: null,
    busy: false,
  });

  // Counts the calls in flight, so a run that starts inside an action keeps `busy` set after it.
  let inFlight = 0;

  function patch(change: Partial<SyncState>): void {
    store.update((state) => ({ ...state, ...change }));
  }

  /** Every status the adapter gives passes here, so the app reloads once for each one that wrote records. */
  function record(status: SyncStatus): void {
    // A status that is no longer `deleted` clears the deleted notice's seen mark (syncDeleted.ts), so a
    // later deletion is told again. Reading the pending state for a deleted one changes nothing.
    syncDeletedNoticePending(status);
    patch({ status });
    if (status.applied > 0) deps.onApplied?.();
  }

  /** A command's status. A rejected command reads as a problem with its code. */
  async function statusOf(call: () => Promise<unknown>): Promise<SyncStatus> {
    try {
      return parseSyncStatus(await call());
    } catch (error) {
      return problemStatus(fixedCode(error));
    }
  }

  /** Runs one action with `busy` set, so the screens show `syncing` while it is in flight. */
  async function busyWhile<T>(action: () => Promise<T>): Promise<T> {
    inFlight += 1;
    patch({ busy: true });
    try {
      return await action();
    } finally {
      inFlight -= 1;
      patch({ busy: inFlight > 0 });
    }
  }

  /**
   * The keys did not reach the Keystore, so Sync is turned off again and the adapter keeps no keys.
   * When that turn-off fails too, the adapter still holds keys this phone did not keep: Sync reads as
   * `locked` with `keys-not-saved`, and `syncRunEnabled` keeps every run from starting.
   */
  async function abortSave(): Promise<SyncResult> {
    // Sync must end off here: keys the Keystore does not hold must never run. Any other reply,
    // or a rejected turn-off, locks it.
    let status: SyncStatus = { ...offStatus(), state: "locked", problem: "keys-not-saved" };
    try {
      const reply = parseSyncStatus(await api.syncTurnOff());
      if (reply.state === "off") status = reply;
    } catch {
      // Stays locked.
    }
    record(status);
    return { ok: false, code: "keys-not-saved" };
  }

  /**
   * The first read after the app starts. It reads the status, then the Keystore, then
   * unlocks a locked adapter with the keys the Keystore gave. It never throws.
   */
  async function boot(): Promise<void> {
    await busyWhile(async () => {
      const keys = keystore.load();
      let status = await statusOf(() => api.syncStatus());
      let recoveryKey: string | null = keys.state === "ok" ? (keys.recoveryKey ?? null) : null;
      if (status.state === "off") {
        // Off means no keys may stay in the Keystore. Boot stops here: nothing is unlocked.
        if (keys.state === "ok" || keys.state === "unreadable") keystore.clear();
        recoveryKey = null;
      } else if (status.state === "locked") {
        if (keys.state === "ok") {
          status = await statusOf(() => api.syncUnlock(keys.blob));
        } else if (keys.state === "none" || keys.state === "unreadable") {
          status = await statusOf(() => api.syncUnlock(""));
        }
        // An `error` read stays locked: a Keystore fault must never change the sync state.
      }
      patch({ booted: true, recoveryKey });
      record(status);
    });
  }

  /**
   * Turns Sync on for this account. The blob is kept before the recovery key is published, so a
   * recovery key on the check step is always one the Keystore holds.
   */
  async function turnOn(input: TurnOnInput): Promise<SyncResult> {
    return busyWhile(async (): Promise<SyncResult> => {
      let reply: SyncTurnOnReply;
      try {
        reply = await api.syncTurnOn({
          relayUrl: input.relayUrl,
          token: input.token,
          password: input.password,
        });
      } catch (error) {
        return { ok: false, code: fixedCode(error) };
      }
      if (!keystore.save(reply.keystoreBlob, reply.recoveryKey)) return abortSave();
      patch({ recoveryKey: reply.recoveryKey });
      record(await statusOf(() => api.syncStatus()));
      return { ok: true };
    });
  }

  /** Adds this phone to an account that has Sync, then runs a first sync that holds nothing back. */
  async function add(input: AddInput): Promise<SyncResult> {
    return busyWhile(async (): Promise<SyncResult> => {
      let reply: SyncKeystoreReply;
      try {
        reply = await api.syncAddPhone({
          relayUrl: input.relayUrl,
          token: input.token,
          password: "password" in input.secret ? input.secret.password : null,
          recoveryKey: "recoveryKey" in input.secret ? input.secret.recoveryKey : null,
        });
      } catch (error) {
        return { ok: false, code: fixedCode(error) };
      }
      if (!keystore.save(reply.keystoreBlob, "")) return abortSave();
      record(await statusOf(() => api.syncStatus()));
      runner.now(true);
      return { ok: true };
    });
  }

  /**
   * The person has saved the recovery key and passed the check: it is forgotten here, and a run
   * may start. If the Keystore cannot forget it, the key stays on the check step for another try.
   */
  async function confirmRecoveryKey(): Promise<SyncResult> {
    if (!keystore.forgetRecovery()) return { ok: false, code: "keys-not-forgotten" };
    patch({ recoveryKey: null });
    runner.now(true);
    return { ok: true };
  }

  /** The person keeps this phone's records or applies the held changes here too. */
  async function decideHold(approve: boolean): Promise<SyncResult> {
    return busyWhile(async (): Promise<SyncResult> => {
      try {
        record(parseSyncStatus(await api.syncDecideHold(approve)));
        return { ok: true };
      } catch (error) {
        const code = fixedCode(error);
        record(problemStatus(code));
        return { ok: false, code };
      }
    });
  }

  /**
   * Turns Sync off on this phone. The adapter goes first: when it fails, the keys stay, and the
   * person can try again. Boot clears any keys the Keystore fails to let go of, since the state is off.
   */
  async function turnOff(): Promise<SyncResult> {
    return busyWhile(async (): Promise<SyncResult> => {
      let status: SyncStatus;
      try {
        status = parseSyncStatus(await api.syncTurnOff());
      } catch (error) {
        const code = fixedCode(error);
        // A locked Sync stays locked: a problem may run, with keys the Keystore may not hold.
        if (get(store).status.state !== "locked") record(problemStatus(code));
        return { ok: false, code };
      }
      keystore.clear();
      patch({ recoveryKey: null });
      record(status);
      return { ok: true };
    });
  }

  /** One sync run, with `busy` set. This is the runner's `run`: it resolves with the status and never rejects. */
  async function sync(): Promise<SyncStatus> {
    return busyWhile(() => statusOf(() => api.syncNow()));
  }

  return {
    subscribe: store.subscribe,
    boot,
    turnOn,
    add,
    confirmRecoveryKey,
    decideHold,
    turnOff,
    sync,
    record,
  };
}

export type SyncController = ReturnType<typeof createSyncController>;
