// Import hooks for the unit tests that load a module which plain Node cannot resolve.
//
// The app is built by Vite, so its source uses SvelteKit's `$app/paths` alias, extensionless
// relative imports and a JSON import. Node runs the TypeScript directly (type stripping), so
// it needs those resolved here. Register once per process, before the first dynamic import:
// `node:test` runs each test file in its own process, so one helper instance is enough.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

let installed = false;

export function installLoadHooks() {
  if (installed) return;
  installed = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      // SvelteKit's alias: the Android build's base is empty, so assets stay at their path.
      if (specifier === "$app/paths") {
        return {
          url: "data:text/javascript,export const base = '';",
          shortCircuit: true,
        };
      }
      // Vite reads JSON without an import attribute; Node needs one. Give it a module.
      if (specifier.endsWith(".json") && context.parentURL?.includes("/apps/openjot/")) {
        const source = readFileSync(fileURLToPath(new URL(specifier, context.parentURL)), "utf8");
        return {
          url: `data:text/javascript,${encodeURIComponent(`export default ${source};`)}`,
          shortCircuit: true,
        };
      }
      // Vite resolves extensionless relative imports; Node does not.
      if (specifier.startsWith("./") || specifier.startsWith("../")) {
        try {
          return nextResolve(specifier, context);
        } catch (error) {
          for (const suffix of [".ts", "/index.ts"]) {
            const url = new URL(specifier + suffix, context.parentURL);
            if (existsSync(fileURLToPath(url))) {
              return { url: url.href, shortCircuit: true };
            }
          }
          throw error;
        }
      }
      return nextResolve(specifier, context);
    },
  });
}
