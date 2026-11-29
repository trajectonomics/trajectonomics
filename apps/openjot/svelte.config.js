// Tauri doesn't have a Node.js server to do proper SSR
// so we use adapter-static with a fallback to index.html to put the site in SPA mode
// See: https://svelte.dev/docs/kit/single-page-apps
// See: https://v2.tauri.app/start/frontend/sveltekit/ for more info
import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/**
 * The Demo build (`bun run build:demo`, ADR 0007 in docs/adr): the same app with a base path the
 * Site serves it under. It writes to its own output and SvelteKit directory, so a Demo build and
 * the Android app's build can run at the same time from a clean checkout. The normal build keeps
 * the adapter's defaults, byte for byte.
 */
const demo = process.env.OPENJOT_DEMO === "1";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter(
      demo
        ? {
            fallback: "index.html",
            pages: "build-demo",
            assets: "build-demo",
          }
        : {
            fallback: "index.html",
          }
    ),
    ...(demo
      ? {
          outDir: ".svelte-kit-demo",
          paths: { base: "/openjot/demo" },
        }
      : {}),
  },
};

export default config;
