import { createPrimitiveToken, type PrimitiveToken } from "./primitive-token"

/** The built-in Primitive Tokens: the raw palette every built-in Theme draws from. */
export interface PrimitiveTokenPalette {
	readonly white: PrimitiveToken
	readonly neutral50: PrimitiveToken
	readonly neutral100: PrimitiveToken
	readonly neutral200: PrimitiveToken
	readonly neutral400: PrimitiveToken
	readonly neutral500: PrimitiveToken
	readonly neutral600: PrimitiveToken
	readonly neutral800: PrimitiveToken
	readonly neutral900: PrimitiveToken
	readonly neutral950: PrimitiveToken
	readonly stone600: PrimitiveToken
	readonly stone900: PrimitiveToken
	readonly cream50: PrimitiveToken
	readonly cream100: PrimitiveToken
	readonly cream200: PrimitiveToken
	readonly red400: PrimitiveToken
	readonly red600: PrimitiveToken
	readonly red700: PrimitiveToken
	readonly orange50: PrimitiveToken
	readonly orange600: PrimitiveToken
	readonly orange700: PrimitiveToken
	readonly orange975: PrimitiveToken
	readonly green50: PrimitiveToken
	readonly green400: PrimitiveToken
	readonly green700: PrimitiveToken
	readonly green800: PrimitiveToken
	readonly green950: PrimitiveToken
	readonly amber50: PrimitiveToken
	readonly amber400: PrimitiveToken
	readonly amber700: PrimitiveToken
	readonly amber800: PrimitiveToken
	readonly amber950: PrimitiveToken
	readonly sky50: PrimitiveToken
	readonly sky400: PrimitiveToken
	readonly sky700: PrimitiveToken
	readonly sky950: PrimitiveToken
	readonly blue400: PrimitiveToken
	readonly blue600: PrimitiveToken
	readonly teal400: PrimitiveToken
	readonly teal700: PrimitiveToken
	readonly violet400: PrimitiveToken
	readonly violet600: PrimitiveToken
	readonly pink400: PrimitiveToken
	readonly pink700: PrimitiveToken
	// Length keys encode their value without dots or dashes (`length0_25rem` is `0.25rem`).
	readonly length0_25rem: PrimitiveToken
	readonly length0_375rem: PrimitiveToken
	readonly length0_5rem: PrimitiveToken
	readonly length0_625rem: PrimitiveToken
	readonly length0_75rem: PrimitiveToken
	readonly length0_875rem: PrimitiveToken
	readonly length1rem: PrimitiveToken
	readonly length1_125rem: PrimitiveToken
	readonly length1_25rem: PrimitiveToken
	readonly length1_5rem: PrimitiveToken
	readonly length1_75rem: PrimitiveToken
	readonly length1_875rem: PrimitiveToken
	readonly length2rem: PrimitiveToken
	readonly length2_25rem: PrimitiveToken
	readonly length2_5rem: PrimitiveToken
	readonly length3rem: PrimitiveToken
	readonly length4rem: PrimitiveToken
	readonly fontSans: PrimitiveToken
	readonly fontMono: PrimitiveToken
}

/** The built-in Primitive Tokens, frozen as one palette. */
export const primitiveTokens: PrimitiveTokenPalette = Object.freeze({
	white: createPrimitiveToken({ name: "color.white", type: "color", value: "#ffffff" }),
	neutral50: createPrimitiveToken({ name: "color.neutral.50", type: "color", value: "#fafafa" }),
	neutral100: createPrimitiveToken({ name: "color.neutral.100", type: "color", value: "#f5f5f5" }),
	neutral200: createPrimitiveToken({ name: "color.neutral.200", type: "color", value: "#e5e5e5" }),
	neutral400: createPrimitiveToken({ name: "color.neutral.400", type: "color", value: "#a1a1a1" }),
	neutral500: createPrimitiveToken({ name: "color.neutral.500", type: "color", value: "#737373" }),
	neutral600: createPrimitiveToken({ name: "color.neutral.600", type: "color", value: "#525252" }),
	neutral800: createPrimitiveToken({ name: "color.neutral.800", type: "color", value: "#262626" }),
	neutral900: createPrimitiveToken({ name: "color.neutral.900", type: "color", value: "#171717" }),
	neutral950: createPrimitiveToken({ name: "color.neutral.950", type: "color", value: "#0a0a0a" }),
	stone600: createPrimitiveToken({ name: "color.stone.600", type: "color", value: "#57534e" }),
	stone900: createPrimitiveToken({ name: "color.stone.900", type: "color", value: "#1c1917" }),
	cream50: createPrimitiveToken({ name: "color.cream.50", type: "color", value: "#faf7f0" }),
	cream100: createPrimitiveToken({ name: "color.cream.100", type: "color", value: "#f3eee3" }),
	cream200: createPrimitiveToken({ name: "color.cream.200", type: "color", value: "#e4dccb" }),
	red400: createPrimitiveToken({ name: "color.red.400", type: "color", value: "#ff6467" }),
	red600: createPrimitiveToken({ name: "color.red.600", type: "color", value: "#e7000b" }),
	red700: createPrimitiveToken({ name: "color.red.700", type: "color", value: "#b91c1c" }),
	orange50: createPrimitiveToken({ name: "color.orange.50", type: "color", value: "#fff7ed" }),
	orange600: createPrimitiveToken({ name: "color.orange.600", type: "color", value: "#ea580c" }),
	orange700: createPrimitiveToken({ name: "color.orange.700", type: "color", value: "#c2410c" }),
	orange975: createPrimitiveToken({ name: "color.orange.975", type: "color", value: "#341409" }),
	green50: createPrimitiveToken({ name: "color.green.50", type: "color", value: "#f0fdf4" }),
	green400: createPrimitiveToken({ name: "color.green.400", type: "color", value: "#4ade80" }),
	green700: createPrimitiveToken({ name: "color.green.700", type: "color", value: "#15803d" }),
	green800: createPrimitiveToken({ name: "color.green.800", type: "color", value: "#166534" }),
	green950: createPrimitiveToken({ name: "color.green.950", type: "color", value: "#052e16" }),
	amber50: createPrimitiveToken({ name: "color.amber.50", type: "color", value: "#fffbeb" }),
	amber400: createPrimitiveToken({ name: "color.amber.400", type: "color", value: "#fbbf24" }),
	amber700: createPrimitiveToken({ name: "color.amber.700", type: "color", value: "#b45309" }),
	amber800: createPrimitiveToken({ name: "color.amber.800", type: "color", value: "#92400e" }),
	amber950: createPrimitiveToken({ name: "color.amber.950", type: "color", value: "#451a03" }),
	sky50: createPrimitiveToken({ name: "color.sky.50", type: "color", value: "#f0f9ff" }),
	sky400: createPrimitiveToken({ name: "color.sky.400", type: "color", value: "#38bdf8" }),
	sky700: createPrimitiveToken({ name: "color.sky.700", type: "color", value: "#0369a1" }),
	sky950: createPrimitiveToken({ name: "color.sky.950", type: "color", value: "#082f49" }),
	blue400: createPrimitiveToken({ name: "color.blue.400", type: "color", value: "#60a5fa" }),
	blue600: createPrimitiveToken({ name: "color.blue.600", type: "color", value: "#2563eb" }),
	teal400: createPrimitiveToken({ name: "color.teal.400", type: "color", value: "#2dd4bf" }),
	teal700: createPrimitiveToken({ name: "color.teal.700", type: "color", value: "#0f766e" }),
	violet400: createPrimitiveToken({ name: "color.violet.400", type: "color", value: "#a78bfa" }),
	violet600: createPrimitiveToken({ name: "color.violet.600", type: "color", value: "#7c3aed" }),
	pink400: createPrimitiveToken({ name: "color.pink.400", type: "color", value: "#f472b6" }),
	pink700: createPrimitiveToken({ name: "color.pink.700", type: "color", value: "#be185d" }),
	length0_25rem: createPrimitiveToken({ name: "length.0-25rem", type: "length", value: "0.25rem" }),
	length0_375rem: createPrimitiveToken({
		name: "length.0-375rem",
		type: "length",
		value: "0.375rem",
	}),
	length0_5rem: createPrimitiveToken({ name: "length.0-5rem", type: "length", value: "0.5rem" }),
	length0_625rem: createPrimitiveToken({
		name: "length.0-625rem",
		type: "length",
		value: "0.625rem",
	}),
	length0_75rem: createPrimitiveToken({ name: "length.0-75rem", type: "length", value: "0.75rem" }),
	length0_875rem: createPrimitiveToken({
		name: "length.0-875rem",
		type: "length",
		value: "0.875rem",
	}),
	length1rem: createPrimitiveToken({ name: "length.1rem", type: "length", value: "1rem" }),
	length1_125rem: createPrimitiveToken({
		name: "length.1-125rem",
		type: "length",
		value: "1.125rem",
	}),
	length1_25rem: createPrimitiveToken({ name: "length.1-25rem", type: "length", value: "1.25rem" }),
	length1_5rem: createPrimitiveToken({ name: "length.1-5rem", type: "length", value: "1.5rem" }),
	length1_75rem: createPrimitiveToken({ name: "length.1-75rem", type: "length", value: "1.75rem" }),
	length1_875rem: createPrimitiveToken({
		name: "length.1-875rem",
		type: "length",
		value: "1.875rem",
	}),
	length2rem: createPrimitiveToken({ name: "length.2rem", type: "length", value: "2rem" }),
	length2_25rem: createPrimitiveToken({ name: "length.2-25rem", type: "length", value: "2.25rem" }),
	length2_5rem: createPrimitiveToken({ name: "length.2-5rem", type: "length", value: "2.5rem" }),
	length3rem: createPrimitiveToken({ name: "length.3rem", type: "length", value: "3rem" }),
	length4rem: createPrimitiveToken({ name: "length.4rem", type: "length", value: "4rem" }),
	fontSans: createPrimitiveToken({
		name: "font.sans",
		type: "fontFamily",
		value:
			'"IBM Plex Sans Thai", ui-sans-serif, system-ui, "Segoe UI", "Leelawadee UI", Thonburi, "Noto Sans Thai", sans-serif',
	}),
	fontMono: createPrimitiveToken({
		name: "font.mono",
		type: "fontFamily",
		value:
			'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
	}),
})
