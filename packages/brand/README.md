# @trajectonomics/brand

The Trajectonomics brand: Design Tokens, the Semantic Token Contract, Themes, Brand Assets and one
folder per white-label brand. Private to this repo, never published to npm.

## Layout

```
src/            tokens (contract, primitives, contrast), theme (defineTheme, themeToCss), brands(), icons/names.ts, avatars/
brands/<name>/  one folder per brand: light.ts and dark.ts, assets/{svg,webp,fonts,mascot,icons,avatars}
scripts/        build.ts and the asset, icon and Tailwind pipelines
tailwind.css, typography.css, header.css, icons.css, avatars.css   brand-agnostic; they only read the --ds-* variables
```

`brands/trajectonomics/` is the default brand. Each `light.ts` and `dark.ts` default-exports a Theme
named `"light"` or `"dark"`. The folder is the brand, and the themes stay `light`/`dark` inside it,
because `themeToCss` scopes them by `data-theme`.

## Build output and the BRAND switch

`bun run build` runs tsdown on `src/`, then writes:

- `dist/index.mjs`: the JS API.
- `dist/brands/<name>/`: `light.css`, `dark.css`, `logo/`, `favicon/`, `fonts/`, and the generated
  `icons.mjs`/`icons.d.mts` from the brand's Slab Cut `assets/icons/`, and `avatars/`, for every
  brand.
- `dist/current/`: a copy of the brand named by `BRAND` (default `trajectonomics`).
- `dist/tailwind.css`, `dist/typography.css`, `dist/header.css`, `dist/icons.css`,
  `dist/avatars.css`.

Apps import only from `current/`, so `BRAND=<name>` builds the same app as another brand:

```ts
import mark from "@trajectonomics/brand/current/logo/mark.svg?raw"
import "@trajectonomics/brand/current/light.css"
import "@trajectonomics/brand/tailwind.css"
```

`turbo.json` lists `BRAND` in the build task's `env`, so the cache never mixes brands. An unknown
`BRAND` fails the build and lists the brands that exist.

## Avatar layers

Sixteen SVG layers draw the people in a household: three bodies, eleven outfits, a child and an
elder. [Their README](brands/trajectonomics/assets/avatars/README.md) is the drawing contract.
`avatarLayers(brand)` names the file each layer comes from, an app inlines them from
`@trajectonomics/brand/current/avatars/`, and `avatars.css` colours the clothes from the Theme.

![Every body in every outfit](docs/screenshots/avatars.png)

## How to add a brand

1. Copy `brands/trajectonomics/` to `brands/<name>/`.
2. Change the colours in `light.ts` and `dark.ts`. Keep each default export named `"light"` or `"dark"`.
3. Replace the art in `assets/svg/` (`mark.svg` and `favicon.svg` are required) and the fonts in
   `assets/fonts/` (`brand.css` is required). Keep the licence file for every font you ship.
4. Optionally draw your own `assets/avatars/`. Ship all 16 files or none: without the folder the
   brand inherits the default set and recolours it through its Theme.
5. Run `bun run check`. The tests in `brands/brands.test.ts` loop over every folder: both Themes
   validate against the Contract, meet the WCAG AA floors, the required assets exist, and every SVG
   passes the safety rules. Nothing else needs registering.
6. Build an app with `BRAND=<name> bun run build`.

A customer's brand lives in a private mirror of this repo that only adds its folder, as §2b of
`docs/monorepo-migration.md` describes. It does not go into this repo.

## Commands

- `bun run test`: all tests, including the per-brand checks.
- `bun run check`: lint, typecheck, tests and build.
- `bun run generate:tailwind`: regenerates `tailwind.css` from the Contract.
- `bun run avatar-sheet`: redraws the avatar contact sheet. `CHROME` names the browser binary.
