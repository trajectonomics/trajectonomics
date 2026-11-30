# Slab Cut icons

This folder holds the 103 icons of our own icon language, **Slab Cut**: heavy 3-unit slabs,
2-unit square-ended rules, 45-degree chamfered outer corners, no curves, one `accent` part on
each baselined icon. The construction rules are in [docs/icons.md](../../../../docs/icons.md), and
the architecture decision in [ADR 0007](../../../../docs/adr/0007-the-brand-owns-its-own-icon-set.md).

One file per icon, named by the key the apps use (`house.svg`, `circle-check.svg`). A brand must
ship exactly the names in `ICON_NAMES` — no more, no fewer — and every file is checked by
`lintIcon`, `inspectSvg` and the brand test. The build emits `icons.mjs` and `icons.d.mts` from
these files; nothing imports the SVGs directly.

Unlike the rest of `assets/`, whose artwork is reserved by the owner in the [NOTICE](../NOTICE),
these icons are original work created for this repository and are licensed under **AGPL-3.0-only**
like the rest of the project. They carry no third-party artwork, no font and no external reference.
Their roots are `aria-hidden="true"` because they are decorative sources: an app draws the parsed
parts and labels the control itself.
