// Node's coverage report only counts a file once some test imports it. This test imports every
// TypeScript file in the coverage scope, so a module with no tests still shows up with its
// untested lines uncovered, and adding a new module without importing it fails here.
//
// In scope: every .ts under src/ except the type-only types.ts, SvelteKit's hooks.client.ts and
// the routes/ glue (no behaviour to test), and *.d.ts. .svelte files need a component harness
// and are not in scope yet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** A file that cannot be imported under plain Node, with the reason. Keep this empty if possible. */
const UNLOADABLE = new Map();

function walk(directory) {
  const entries = readdirSync(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.name.endsWith(".ts")) files.push(path);
  }
  return files;
}

function inScope() {
  return walk(join(ROOT, "src"))
    .map((path) => relative(ROOT, path))
    .filter((path) => !path.endsWith(".d.ts"))
    .filter((path) => path !== "src/lib/types.ts")
    .filter((path) => path !== "src/hooks.client.ts")
    .filter((path) => !path.startsWith("src/routes/"))
    .sort();
}

test("every in-scope TypeScript file loads, so its untested lines are counted", async () => {
  const files = inScope();
  assert.ok(files.length > 50, `only ${files.length} files in scope`);

  const failures = [];
  for (const path of files) {
    try {
      await import(pathToFileURL(join(ROOT, path)).href);
    } catch (error) {
      const reason = UNLOADABLE.get(path);
      if (reason === undefined) {
        failures.push(
          `${path}: ${String(error).split("\n")[0]}\n` +
            "  import it here (with a stub like the other tests use) or add it to UNLOADABLE with a reason",
        );
      }
    }
  }
  assert.deepEqual(failures, []);

  // A reason for a file that is not in scope would hide nothing; keep the list honest.
  for (const path of UNLOADABLE.keys()) {
    assert.ok(files.includes(path), `${path} is in UNLOADABLE but not in scope`);
  }
});
