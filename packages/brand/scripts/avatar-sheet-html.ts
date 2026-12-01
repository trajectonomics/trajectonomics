/** The contact sheet's page: the brand's layers inlined and stacked as an app stacks them. */
import { readFile } from "node:fs/promises"
import { avatarLayers } from "../src/avatars/layers"
import {
	AVATAR_BODIES,
	AVATAR_FIGURES,
	AVATAR_OUTFITS,
	type AvatarLayerId,
} from "../src/avatars/names"

export const SHEET_WIDTH = 1480
export const SHEET_HEIGHT = 1800

/** An adult's height, and each figure's, at the design's two sizes. */
const LARGE = { adult: 240, child: 153, elder: 218 } as const
const SMALL = { adult: 56, child: 40, elder: 51 } as const

const STYLE = `
body { margin: 0; font: 13px/1.4 system-ui, sans-serif; }
section { padding: 16px 20px; background: var(--ds-color-background); color: var(--ds-color-foreground); }
h2 { font-size: 15px; margin: 0 0 8px; }
.row { display: flex; align-items: flex-end; gap: 2px; margin-bottom: 8px; }
.name { width: 56px; align-self: center; }
figure { width: 120px; margin: 0; display: flex; flex-direction: column; align-items: center; }
.stack { display: grid; }
.stack svg { grid-area: 1 / 1; height: 100%; width: auto; }
`

type Draw = (ids: readonly AvatarLayerId[], height: number, label: string) => string

/** Every body in every outfit at one height, then the two figures at their own. */
function rows(draw: Draw, size: typeof LARGE | typeof SMALL, labelled: boolean): string {
	const adults = AVATAR_BODIES.map((body) => {
		const cells = AVATAR_OUTFITS.map((outfit) =>
			draw([`body-${body}`, `outfit-${outfit}`], size.adult, labelled ? outfit : ""),
		)
		return `<div class="row"><span class="name">${body}</span>${cells.join("")}</div>`
	})
	const figures = AVATAR_FIGURES.map((id) => draw([id], size[id], id))
	const alone = AVATAR_BODIES.map((body) =>
		draw([`body-${body}`], size.adult, `${body}, no outfit`),
	)
	return `${adults.join("")}<div class="row"><span class="name"></span>${[...figures, ...alone].join("")}</div>`
}

/** The whole page for one brand; `css` holds both Themes and the avatar stylesheet. */
export async function avatarSheetHtml(brand: string, css: string): Promise<string> {
	const paths = avatarLayers(brand)
	const svgs = new Map<AvatarLayerId, string>()
	for (const [id, path] of Object.entries(paths)) {
		svgs.set(id as AvatarLayerId, await readFile(path, "utf8"))
	}
	const draw: Draw = (ids, height, label) =>
		`<figure><div class="stack" style="height:${height}px">${ids.map((id) => svgs.get(id)).join("")}</div><figcaption>${label}</figcaption></figure>`
	const panel = (theme: string, title: string, body: string) =>
		`<section data-theme="${theme}"><h2>${title}</h2>${body}</section>`
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Avatar layers</title><style>${css}${STYLE}</style></head><body>
${panel("light", `${brand}: light, 240px`, rows(draw, LARGE, true))}
${panel("light", "light, 56px", rows(draw, SMALL, false))}
${panel("dark", "dark, 56px", rows(draw, SMALL, false))}
</body></html>`
}
