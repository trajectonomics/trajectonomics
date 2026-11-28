# Mascot poses

The Site's mascot poses: the cream robot from the blog's covers, rendered square and cut out of a
green screen by the method in
[apps/site ADR 0026](../../../../../../apps/site/docs/adr/0026-the-mascot-is-a-rendered-cut-out.md).

- `peek`, `chart`, `wave`, `lost`, `hello`, `same`, `local`, `open`, `tax`, `think` and `sit`: one
  transparent WebP per pose, at about twice its largest display size. `apps/site/public/mascot/`
  keeps a committed copy, and `apps/site/scripts/mascot-poses.test.ts` holds the two byte-identical.

The brand is now the source of truth: `scripts/build-assets.ts` copies every `*.webp` here to
`dist/brands/trajectonomics/mascot/`, which `@trajectonomics/brand/current/mascot/<pose>.webp`
serves. A white-label brand ships no mascot poses unless its own `assets/mascot/` folder exists, so
the folder is optional and never one of the build's required assets.
