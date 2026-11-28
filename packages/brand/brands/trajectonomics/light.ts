import { primitiveTokens } from "../../src/tokens/primitives"
import { defineBuiltInTheme, type RolePrimitives, type Theme } from "../../src/tokens/theme"
import { nonColorRolePrimitives } from "./non-color-roles"

const { white, neutral50, neutral100, neutral200, neutral500, neutral600, neutral900, neutral950 } =
	primitiveTokens
const {
	red600,
	orange50,
	orange700,
	green50,
	green700,
	amber50,
	amber700,
	sky50,
	sky700,
	blue600,
	teal700,
	violet600,
	pink700,
} = primitiveTokens

const rolePrimitives: RolePrimitives = {
	...nonColorRolePrimitives,
	"color.background": white,
	"color.foreground": neutral950,
	"color.card": white,
	"color.card.foreground": neutral950,
	"color.popover": white,
	"color.popover.foreground": neutral950,
	"color.primary": neutral900,
	"color.primary.foreground": neutral50,
	"color.secondary": neutral100,
	"color.secondary.foreground": neutral900,
	"color.muted": neutral100,
	"color.muted.foreground": neutral600,
	"color.accent": orange700,
	"color.accent.foreground": white,
	"color.destructive": red600,
	"color.destructive.foreground": white,
	"color.border": neutral200,
	"color.input": neutral500,
	"color.ring": neutral500,
	"color.stage": neutral900,
	"color.stage.foreground": neutral50,
	"color.success": green700,
	"color.success.soft": green50,
	"color.warning": amber700,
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
