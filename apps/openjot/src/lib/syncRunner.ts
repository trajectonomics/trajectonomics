// When Sync runs: the app opens, the app comes to the front, a
// local write has settled for 5 seconds, every 5 minutes while it is in front, and the person taps
// Sync now. The runner knows no Android, DOM or Tauri: the app passes in the run, the gates and the
// timers, so the unit tests drive it with fake timers.

import type { SyncStatus } from "./api.ts";
import { fixedCode, problemStatus } from "./sync.ts";

/** How often a run happens while the app is in front. */
export const REPEAT_MS = 300_000;

/** How long a run waits after a local write, or after a sheet that blocked it. */
export const SOON_MS = 5_000;

export interface SyncRunnerOptions<Timer> {
  /** One sync run. It rejects with the adapter's fixed code. */
  run: () => Promise<SyncStatus>;
  /** Whether a run may start now: booted, no recovery key waiting to be confirmed, and a state that syncs. */
  enabled: () => boolean;
  /** Whether a sheet is open. A pulled change must not land under a form that would save old values. */
  blocked: () => boolean;
  /** Receives each run's status, and a rejected run as a problem with its code. */
  onResult: (status: SyncStatus) => void;
  setTimeout: (callback: () => void, ms: number) => Timer;
  clearTimeout: (timer: Timer) => void;
}

export interface SyncRunner {
  /** The app came to the front: run now, and again every REPEAT_MS while it stays there. */
  visible(): void;
  /** The app went to the back: no timer may start a run. */
  hidden(): void;
  /** A local write happened: run SOON_MS after the last one. */
  localWrite(): void;
  /** Run now, if the gates allow it. A manual run (Sync now) ignores an open sheet, never the gates. */
  now(manual?: boolean): void;
}

/** Creates the runner. Runs are single-flight: a request made during a run causes one more run after it. */
export function createSyncRunner<Timer>(options: SyncRunnerOptions<Timer>): SyncRunner {
  const { run, enabled, blocked, onResult, setTimeout, clearTimeout } = options;
  let inFront = false;
  let running = false;
  // Set while a run is in flight: whether a request asked for one more run, and whether it was manual.
  let again: boolean | null = null;
  let repeat: Timer | null = null;
  let soon: Timer | null = null;

  function stopRepeat(): void {
    if (repeat !== null) {
      clearTimeout(repeat);
      repeat = null;
    }
  }

  function stopSoon(): void {
    if (soon !== null) {
      clearTimeout(soon);
      soon = null;
    }
  }

  function armRepeat(): void {
    repeat = setTimeout(() => {
      armRepeat();
      now();
    }, REPEAT_MS);
  }

  /** Restarts the short timer: a local write and a blocked run both wait the same SOON_MS. */
  function armSoon(): void {
    stopSoon();
    soon = setTimeout(() => {
      soon = null;
      now();
    }, SOON_MS);
  }

  function finish(status: SyncStatus): void {
    running = false;
    try {
      onResult(status);
    } finally {
      const asked = again;
      again = null;
      // Only while the app is still in front: a run never starts in the background.
      if (asked !== null && inFront) now(asked);
    }
  }

  function now(manual = false): void {
    if (!enabled()) return;
    if (running) {
      again = (again ?? false) || manual;
      return;
    }
    if (blocked() && !manual) {
      armSoon();
      return;
    }
    running = true;
    new Promise<SyncStatus>((resolve) => resolve(run())).then(finish, (error: unknown) =>
      finish(problemStatus(fixedCode(error))),
    );
  }

  return {
    visible() {
      inFront = true;
      stopRepeat();
      armRepeat();
      now();
    },
    hidden() {
      inFront = false;
      stopRepeat();
      stopSoon();
    },
    localWrite() {
      if (!inFront) return;
      armSoon();
    },
    now,
  };
}
