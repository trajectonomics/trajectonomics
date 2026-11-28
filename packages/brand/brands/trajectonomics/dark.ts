import { primitiveTokens } from "../../src/tokens/primitives"
import { defineBuiltInTheme, type RolePrimitives, type Theme } from "../../src/tokens/theme"
import { nonColorRolePrimitives } from "./non-color-roles"

const { neutral50, neutral200, neutral400, neutral500, neutral800, neutral900, neutral950 } =
	primitiveTokens
const {
	red400,
	orange600,
	orange975,
	green400,
	green950,
	amber400,
	amber950,
	sky400,
	sky950,
	blue400,
	teal400,
	violet400,
	pink400,
} = primitiveTokens

const rolePrimitives: RolePrimitives = {
	...nonColorRolePrimitives,
	"color.background": neutral950,
	"color.foreground": neutral50,
	"color.card": neutral900,
	"color.card.foreground": neutral50,
	"color.popover": neutral900,
	"color.popover.foreground": neutral50,
	"color.primary": neutral200,
	"color.primary.foreground": neutral900,
	"color.secondary": neutral800,
	"color.secondary.foreground": neutral50,
	"color.muted": neutral800,
	"color.muted.foreground": neutral400,
	"color.accent": orange600,
	"color.accent.foreground": neutral950,
	"color.destructive": red400,
	"color.destructive.foreground": neutral950,
	"color.border": neutral800,
	"color.input": neutral500,
	"color.ring": neutral500,
	"color.stage": neutral950,
	"color.stage.foreground": neutral50,
	"color.success": green400,
	"color.success.soft": green950,
	"color.warning": amber400,
	"color.warning.soft": amber950,
	"color.info": sky400,
	"color.info.soft": sky950,
	"color.accent.soft": orange975,
	"color.chart.1": blue400,
	"color.chart.2": teal400,
	"color.chart.3": violet400,
	"color.chart.4": pink400,
	"color.chart.5": orange600,
}

/** The Trajectonomics dark Theme: a brand folder's `dark.ts` must default-export a Theme named "dark". */
const darkTheme: Theme = defineBuiltInTheme("dark", rolePrimitives)

export default darkTheme
