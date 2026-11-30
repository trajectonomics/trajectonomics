import { ICONS, type IconName } from "@trajectonomics/brand/current/icons.mjs"

export interface IconProps {
	readonly name: IconName
	readonly className?: string | undefined
	/** An accessible name for a meaningful icon; decorative ones stay aria-hidden. */
	readonly label?: string | undefined
}

/**
 * The one drawing of a Slab Cut icon in the Portal: the brand's parsed parts, in currentColor
 * (packages/brand ADR 0007). The accent is never switched on, so an icon reads in one colour.
 */
export function Icon({ name, className, label }: IconProps) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 24 24"
			fill="currentColor"
			className={className}
			role={label === undefined ? undefined : "img"}
			aria-label={label}
			aria-hidden={label === undefined ? true : undefined}
			focusable="false"
		>
			{ICONS[name].map(([tag, attrs], at) => {
				const { class: partClass, ...rest } = attrs
				const props = { ...rest, ...(partClass === undefined ? {} : { className: partClass }) }
				if (tag === "path") return <path key={at} {...props} />
				if (tag === "rect") return <rect key={at} {...props} />
				return <polygon key={at} {...props} />
			})}
		</svg>
	)
}
