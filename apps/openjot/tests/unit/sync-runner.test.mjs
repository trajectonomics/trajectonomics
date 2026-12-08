// The Sync runner with fake timers: when a run starts, how often, what blocks one, and what a
// rejected run reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { offStatus, problemStatus } from "../../src/lib/sync.ts";
import { createSyncRunner, REPEAT_MS, SOON_MS } from "../../src/lib/syncRunner.ts";

/** Fake timers: time moves only when a test advances it, and each timer fires once. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout: (callback, ms) => {
      const id = nextId;
      nextId += 1;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    advance: (ms) => {
      const end = now + ms;
      for (;;) {
        let due = null;
        for (const [id, timer] of timers) {
          if (timer.at <= end && (due === null || timer.at < timers.get(due).at)) due = id;
        }
        if (due === null) break;
        const { at, callback } = timers.get(due);
        timers.delete(due);
        now = at;
        callback();
      }
      now = end;
    },
    get pending() {
      return timers.size;
    },
  };
}

/** A runner whose runs the test finishes by hand, with its gates set by the test. */
function harness() {
  const clock = fakeClock();
  const runs = [];
  const results = [];
  const gates = { enabled: true, blocked: false };
  const runner = createSyncRunner({
    run: () => new Promise((resolve, reject) => runs.push({ resolve, reject })),
    enabled: () => gates.enabled,
    blocked: () => gates.blocked,
    onResult: (status) => results.push(status),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  return { clock, runs, results, runner, gates };
}

/** Lets a finished run's promise settle and its result reach `onResult`. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function idle() {
  return { ...offStatus(), state: "idle" };
}

test("opening the app runs at once, and the status it gives reaches onResult", async () => {
  const h = harness();
  h.runner.visible();
  assert.equal(h.runs.length, 1);
  h.runs[0].resolve(idle());
  await settle();
  assert.deepEqual(h.results, [idle()]);
});

test("while the gates are closed nothing runs, not even Sync now or a local write", () => {
  const h = harness();
  h.gates.enabled = false;
  h.runner.now(true);
  h.runner.localWrite();
  h.clock.advance(SOON_MS);
  assert.equal(h.runs.length, 0);
});

test("a local write runs five seconds after the last one, and each write restarts the wait", async () => {
  const h = harness();
  h.runner.visible();
  h.runs[0].resolve(idle());
  await settle();
  h.runner.localWrite();
  h.clock.advance(3000);
  h.runner.localWrite();
  h.clock.advance(SOON_MS - 1);
  assert.equal(h.runs.length, 1);
  h.clock.advance(1);
  assert.equal(h.runs.length, 2);
});

test("while the app is in front a run comes every five minutes", async () => {
  const h = harness();
  h.runner.visible();
  h.runs[0].resolve(idle());
  await settle();
  h.clock.advance(REPEAT_MS - 1);
  assert.equal(h.runs.length, 1);
  h.clock.advance(1);
  assert.equal(h.runs.length, 2);
  h.runs[1].resolve(idle());
  await settle();
  h.clock.advance(REPEAT_MS);
  assert.equal(h.runs.length, 3);
});

test("a request made during a run gives one more run after it, however many were asked", async () => {
  const h = harness();
  h.runner.visible();
  h.runner.now();
  h.runner.now(true);
  assert.equal(h.runs.length, 1);
  h.runs[0].resolve(idle());
  await settle();
  assert.equal(h.runs.length, 2);
  h.runs[1].resolve(idle());
  await settle();
  assert.equal(h.runs.length, 2);
  assert.equal(h.results.length, 2);
});

test("hiding the app stops every timer, so no run starts in the background", async () => {
  const h = harness();
  h.runner.visible();
  h.runs[0].resolve(idle());
  await settle();
  h.runner.hidden();
  assert.equal(h.clock.pending, 0);
  h.clock.advance(10 * REPEAT_MS);
  h.runner.localWrite();
  h.clock.advance(SOON_MS);
  assert.equal(h.runs.length, 1);
});

test("a request made during a run does not start one after the app has been hidden", async () => {
  const h = harness();
  h.runner.visible();
  h.runner.now(true);
  h.runner.hidden();
  h.runs[0].resolve(idle());
  await settle();
  assert.equal(h.runs.length, 1);
});

test("an open sheet blocks a run, and the run is tried again every five seconds until the sheet closes", () => {
  const h = harness();
  h.gates.blocked = true;
  h.runner.visible();
  assert.equal(h.runs.length, 0);
  h.clock.advance(SOON_MS);
  assert.equal(h.runs.length, 0);
  h.gates.blocked = false;
  h.clock.advance(SOON_MS);
  assert.equal(h.runs.length, 1);
});

test("Sync now runs even with a sheet open", () => {
  const h = harness();
  h.gates.blocked = true;
  h.runner.now(true);
  assert.equal(h.runs.length, 1);
});

test("a rejected run reports a problem with the fixed code, and a message reads as unknown", async () => {
  const h = harness();
  h.runner.now(true);
  h.runs[0].reject("relay-unreachable");
  await settle();
  h.runner.now(true);
  h.runs[1].reject(new Error("https://me:secret@example.com failed"));
  await settle();
  assert.deepEqual(h.results, [problemStatus("relay-unreachable"), problemStatus("unknown")]);
});

test("a run that throws before it returns a promise is a rejected run too", async () => {
  const clock = fakeClock();
  const results = [];
  const runner = createSyncRunner({
    run: () => {
      throw "relay-bad-reply";
    },
    enabled: () => true,
    blocked: () => false,
    onResult: (status) => results.push(status),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  runner.now(true);
  await settle();
  assert.deepEqual(results, [problemStatus("relay-bad-reply")]);
});
