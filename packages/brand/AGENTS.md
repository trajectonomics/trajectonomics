# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to `packages/brand` (`@trajectonomics/brand`), the white-label brand folders, themes and assets. It is not published to npm.

## Rules

1. Tests run with `bun test`. Every folder under `brands/` is covered by `brands/brands.test.ts` automatically: adding a brand needs no test changes.
2. Done means `bun run check` passes in `packages/brand`: Biome lint with zero warnings, strict typecheck, tests and build (`scripts/build.ts`: every brand's CSS and assets, plus `dist/current/` for `BRAND`). Do not loosen `tsconfig.base.json` or `biome.json` to make an error go away.
3. Do not edit `version` in `package.json`: this package is not published, and a first-publish bump is never committed.
4. The apps read the built `dist/`, never the sources: the shared header frame (`header.css`) reaches the Site, the blog, the data site, the docs and auth only through `dist/`. A new shared stylesheet must be added to `SHARED_STYLESHEETS` in `scripts/build.ts`, or it never reaches `dist/`. Outside turbo (a direct `bun run build` in an app, or a Playwright run on an app's existing build), run `bun run build` here first. On 2026-12-06 an app built after a `header.css` edit still drew the old header, and the menu button sat beside the logo.

## Review conventions

The root [CODING_STANDARDS.md](../../CODING_STANDARDS.md) applies, with one difference: the file-length ceiling in this package is 250 lines per file (enforced by Biome), not the 100-line default.
