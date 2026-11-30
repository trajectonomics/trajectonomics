# ADR 0008: The brand ships layered avatars

## Status

Accepted

## Context

Onboarding ([#1092](https://github.com/trajectonomics/trajectonomics/issues/1092)) draws the people a
person names: a body chosen by gender, an outfit chosen by job, and a figure for a child or an elder.
Three bodies and eleven jobs are 33 adults, and a white-label brand must get them in its own colours.
The owner decided to ship a set an agent draws now and to have an illustrator redraw it later.

## Decision

**Sixteen layered SVG files, not 35 pictures.** A brand's `assets/avatars/` holds three bodies,
eleven outfits, a child and an elder on one 120×240 canvas with shared anchors. The folder's README
is the drawing contract, so a redraw changes files and no code.

**A set is whole.** A brand with the folder ships exactly those files; a brand without it inherits
the default brand's set. Sets are never mixed, because an outfit only fits the bodies drawn with it.
The build copies the resolved set to `dist/brands/<brand>/avatars/`, and `avatarLayers(brand)` names
the source file of each layer.

**Colour is four CSS variables with fallbacks.** `--avatar-skin`, `--avatar-hair`,
`--avatar-cloth-1` and `--avatar-cloth-2`. The opt-in `./avatars.css` maps the two cloth colours to
`--ds-*` roles. These are not Semantic Token Roles, so the Contract and the Theme CSS do not change.
The export is an additive part of the Web Consumer Contract
([ADR 0005](0005-web-consumer-contract.md)).

**An app inlines the files.** CSS variables do not reach an `<img>`.

## Considered alternatives

- **Emit the variables from `themeToCss`.** Every Theme would carry them without an import, but the
  Theme CSS is the closed Contract's output, and avatar colours are not Design Tokens.
- **New Semantic Token Roles for skin, hair and cloth.** Breaking for every `defineTheme` caller,
  for decoration.
- **Fill any missing file from the default set.** A half-redrawn set would stack outfits on bodies
  with other anchors.

## Consequences

- An app that shows avatars imports `avatars.css`, or shows the fallback colours.
- The default art is AGPL-3.0-only, unlike the reserved logo art.
