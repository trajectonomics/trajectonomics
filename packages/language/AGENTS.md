# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to `packages/language` (`@trajectonomics/language`). It is a private workspace package: it is never published, and the static sites import its raw TypeScript.

## Rules

1. Pure: no I/O, no clock, no randomness, no framework imports. Data in, data out.
2. The two configurable answers live only in `src/config.ts`: `DEFAULT_LANGUAGE` (Thai) and `NO_BROWSER_LANGUAGE_ABROAD` (English). Change one there, never in a consumer.
3. It ships raw `src/*.ts` through `exports` and has no build step. Do not add a bundler, `dist/`, or a `build` script.
4. Done means `bun run check` passes here: Biome lint with zero warnings, strict typecheck and `bun test`. Do not loosen `tsconfig.json` or `biome.json` to make an error go away.
5. Do not edit `version` in `package.json`: this package is not published.
