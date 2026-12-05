# Domain Glossary: @trajectonomics/brand

Ubiquitous language for `packages/brand` (formerly the `trajectonomics/design-system` repository). Every term defined here is binding across code, tests, documentation, and PR titles. Synonyms in a diff are defects.

## Core Terms

### Design Token
A named, platform-agnostic design decision (color, spacing, typography, etc.) with a typed value.

### Token Type
The kind of literal value a Design Token carries: a colour (`color`), a length or a font family.

### Primitive Token
A raw, context-free Design Token value such as a specific color or size. Primitive Tokens never reference another token.

### Semantic Token
A Design Token named by purpose (for example `color.primary`) that aliases a Primitive Token. Its name is a role in the Semantic Token Contract.

### Semantic Token Role
One name in the Semantic Token Contract together with the Token Type it accepts. Every Theme must resolve every role.

### Theme
A named set of values that resolves every Semantic Token for a given context (for example `light` or `dark`). A Theme is divided into sections: one section holds its token values, and later sections can hold other material. A Theme's name is a plain string. Themes form one flat list: no Theme is special, and `light` and `dark` are ordinary Themes.

### Semantic Token Contract
The fixed, closed set of Semantic Token names (roles) that every Theme must resolve, together with the Token Type each role accepts and the version of that set. It is defined only in this repository; no consumer can add or remove names. Every Theme is created in this repository first and then imported by client repositories.

### Contrast Pair

A background role and the content or indicator role a Theme paints on it, together with the minimum contrast ratio that applies to it: 4.5:1 where the role carries text, 3:1 where it is the focus indicator or the boundary that identifies a control. Every built-in Theme is held to every Contrast Pair before it ships, and a colour role may not join the Semantic Token Contract without appearing in one or stating why it is not one.

### Theme CSS
The CSS form of a Theme: the values it resolves, expressed as CSS for an element and its descendants. Applying a Theme to an element makes that Theme's CSS apply to the element.

### Prebuilt Theme CSS
Theme CSS that ships as ready-to-import files for the built-in Themes. It comes from the same source as any other Theme's CSS.

### Tailwind Theme Stylesheet
A stylesheet that maps Tailwind theme variables onto Theme CSS, so utilities follow the active Theme.

### System Typography Stylesheet
Optional CSS a consumer imports so text on a themed element uses the brand's Thai face, then a system font stack with Thai glyph coverage, a line height that fits Thai vowels, and normal word breaking so Thai clusters stay intact. It is not a Theme, not a Semantic Token, and it loads no font file.

### Stage Surface
The surface a page's closing band sits on: dark in every Theme, so it reads as a stage rather than as
the page inverted. It is resolved by the `color.stage` and `color.stage.foreground` roles.

### Status Colour
A colour role that says how a figure or a card stands: `color.success`, `color.warning` or
`color.info`. A Status Colour is ink on its Soft Tint and has no `.foreground` role of its own.

### Soft Tint
A pale surface role that carries a state: `color.success.soft`, `color.warning.soft`,
`color.info.soft` or `color.accent.soft`. A Soft Tint is a surface; the ink on it is a Status
Colour, `color.accent` or the page's text role.

### Chart Palette
The five colour roles `color.chart.1` to `color.chart.5` that a chart's marks draw in, each held to
the 3:1 non-text contrast floor. Orange is the fifth, so a chart's first four series never wear the
colour that means "free to stop".

### Mascot Pose
One of the cream robot's rendered cut-outs: a Brand Asset, optional per brand, that ships in
`assets/mascot/<pose>.webp` and is copied to `dist/<brand>/mascot/` by the build. The Site serves
its own committed copy.

### Avatar Layer
One of the 16 SVG files that draw a person: a body, an outfit stacked on it, or a whole child or elder figure. All share one canvas and its anchors. A brand ships the whole set in `assets/avatars/` or inherits the default brand's. An Avatar Layer is a Brand Asset and decoration: the words beside it name the person.

### Web Consumer Contract
The stable surface a non-Svelte app may depend on: the `--ds-` custom properties, the `data-theme` selector that scopes them, the Tailwind Theme Stylesheet's mapped names and the `theme` package's CSS exports. A change to it follows the per-surface compatibility rule in ADR 0005.

### Brand Asset
A static file that carries the Trajectonomics identity for consumers: the logo mark, the tiled mark (the mark on its filled tile), the wordmark or a Favicon Set file. Brand Assets are not Design Tokens, and the art for them comes from the owner.

### Icon Set
The closed set of 104 original SVG icons drawn in the Slab Cut style and shipped by every brand folder in `assets/icons/`. An app reads the generated `current/icons.mjs` and draws the parsed parts itself; it never imports an icon SVG. A baselined Icon has exactly one `accent` part, painted only when the app opts in with `.icon-accent-on`; a Control Icon has no baseline and no accent. The set is an original work under AGPL-3.0-only, unlike the reserved art in the assets NOTICE.

### Favicon Set
The Brand Assets a site needs for its browser and home-screen icons: an SVG favicon, an ICO, an Apple touch icon and 192 and 512 pixel PNGs.

### Brand Typeface
The brand font files the assets package ships as opt-in exports: Inter Variable (latin and latin-ext subsets, weights 100–900), Aleo (latin, 300 and 400), Azeret Mono (latin, 500) and IBM Plex Sans Thai (Thai, 400, 500 and 600), as woff2, and the `@font-face` stylesheets that declare them — `inter.css` for Inter Variable alone, `brand.css` for every family plus a metric-matched fallback family per brand family, and `thai.css`, generated from `brand.css` at build time, for the Thai family alone. The Brand Typeface is not a Brand Asset and not a Design Token; each family is licensed under the SIL Open Font License 1.1 (`INTER-OFL-1.1.txt`, `ALEO-OFL-1.1.txt`, `AZERET-MONO-OFL-1.1.txt` and `IBM-PLEX-SANS-THAI-OFL-1.1.txt`), not the artwork's NOTICE. A consumer imports one stylesheet and assigns its own `--font-*` variable; the System Typography Stylesheet stays the zero-payload default.

### Hook
A reactive helper function, named `use*`, that the Svelte package exports for consumers (for example `useTheme`). A Hook exists only when a concrete component or consumer need requires it. Hooks belong to the Svelte package and never to the pure core.

### Component
A UI element exported by the Svelte package. A Component reads only Theme CSS and never chooses a Theme by name.

### Story
A preview of a Component in a named state, used to review UI changes visually.

### Invariant
A rule or condition that must hold true across all state transitions in this system.
