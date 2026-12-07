import { primitiveTokens } from "../../src/tokens/primitives"
import { defineBuiltInTheme, type RolePrimitives, type Theme } from "../../src/tokens/theme"
import { nonColorRolePrimitives } from "./non-color-roles"

const { white, neutral50, neutral500, neutral900 } = primitiveTokens
const { cream50, cream100, cream200, stone600, stone900 } = primitiveTokens
const {
	red600,
	orange50,
	orange700,
	green50,
	green800,
	amber50,
	amber800,
	sky50,
	sky700,
	blue600,
	teal700,
	violet600,
	pink700,
} = primitiveTokens

const rolePrimitives: RolePrimitives = {
	...nonColorRolePrimitives,
	"color.background": cream50,
	"color.foreground": stone900,
	"color.card": white,
	"color.card.foreground": stone900,
	"color.popover": cream50,
	"color.popover.foreground": stone900,
	"color.primary": stone900,
	"color.primary.foreground": neutral50,
	"color.secondary": cream100,
	"color.secondary.foreground": stone900,
	"color.muted": cream100,
	"color.muted.foreground": stone600,
	"color.accent": orange700,
	"color.accent.foreground": white,
	"color.destructive": red600,
	"color.destructive.foreground": white,
	"color.border": cream200,
	"color.input": neutral500,
	"color.ring": neutral500,
	"color.stage": neutral900,
	"color.stage.foreground": neutral50,
	"color.success": green800,
	"color.success.soft": green50,
	"color.warning": amber800,
	"color.warning.soft": amber50,
	"color.info": sky700,
	"color.info.soft": sky50,
	"color.accent.soft": orange50,
	"color.chart.1": blue600,
	"color.chart.2": teal700,
	"color.chart.3": violet600,
	"color.chart.4": pink700,
	"color.chart.5": orange700,
}

/** The Trajectonomics light Theme: a brand folder's `light.ts` must default-export a Theme named "light". */
const lightTheme: Theme = defineBuiltInTheme("light", rolePrimitives)

export default lightTheme
