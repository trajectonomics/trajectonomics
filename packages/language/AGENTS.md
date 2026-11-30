# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to `packages/language` (`@trajectonomics/language`). It is a private workspace package: it is never published, and the static sites import its raw TypeScript.

## Rules

1. Pure: no I/O, no clock, no randomness, no framework imports. Data in, data out.
2. The two configurable answers live only in `src/config.ts`: `DEFAULT_LANGUAGE` (Thai) and `NO_BROWSER_LANGUAGE_ABROAD` (English). Change one there, never in a consumer.
3. The Language choice is one cookie and one query parameter, and they live only here: `LANGUAGE_CHOICE_COOKIE` (`traj_lang`), `LANGUAGE_CHOICE_MAX_AGE_SECONDS`, `LANGUAGE_CHOICE_PARAM` (`lang`), the reader `languageFromCookie`, the writer `languageChoiceCookies`, the query rule `languageQueryOf` and the menu link `languageChoiceLink`. The Site, the blog and the auth pages import them; never copy a reader, a writer or a link builder into an app. The writer names `Domain=trajectonomics.com` on that host and its subdomains, and expires the old host-only cookie first; the reader lets the last value it speaks win, because a browser sends the old host-only cookie before the newer Domain one. The client rule is `chooseFromPreferences` (the stored choice, else the first supported preference, else the Default Language); the OpenJot app imports it, and its plain-JS comparison page is compared with it by `tooling/guards`.
4. `languageQueryOf` removes only the `lang` parameter and keeps every other byte of a raw query. An OAuth query is signed, so never replace it with `URLSearchParams` re-serialisation.
5. It ships raw `src/*.ts` through `exports` and has no build step. Do not add a bundler, `dist/`, or a `build` script.
6. Done means `bun run check` passes here: Biome lint with zero warnings, strict typecheck and `bun test`. Do not loosen `tsconfig.json` or `biome.json` to make an error go away.
7. Do not edit `version` in `package.json`: this package is not published.
