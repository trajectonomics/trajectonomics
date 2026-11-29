// The Demo build's home must tell search engines not to index it (ADR 0007). SvelteKit's SPA
// fallback is copied from the client template, and a client-rendered <svelte:head> never reaches
// it, so the build writes the meta straight into the built file.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, "..", "build-demo", "index.html");
const html = readFileSync(file, "utf8");
const meta = '<meta name="robots" content="noindex" />';
if (!html.includes(meta)) {
  writeFileSync(file, html.replace("</head>", `    ${meta}\n  </head>`));
}
