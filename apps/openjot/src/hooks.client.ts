import type { HandleClientError } from "@sveltejs/kit";

/**
 * The Demo build's synthetic backend is installed here, before SvelteKit mounts the app and before
 * any app module reads storage or calls Tauri (ADR 0007). `__OPENJOT_DEMO__` is a compile-time
 * constant, so the Android build compiles to no import at all and ships no Demo code.
 */
export async function init(): Promise<void> {
  if (__OPENJOT_DEMO__) {
    const { installDemo } = await import("$lib/demo/install");
    installDemo();
  }
}

// The Demo keeps its own console quiet: a failed command is shown in the app's banner, not logged.
export const handleError: HandleClientError = ({ error }) => {
  if (!__OPENJOT_DEMO__) console.error(error);
};
