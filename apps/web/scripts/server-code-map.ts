/**
 * The string values a const map states, for the code scan. Pure: the caller passes the expression in.
 */
import ts from "typescript"

/** A property's name when it is an identifier or a string, else null. */
function propertyKey(name: ts.PropertyName): string | null {
	return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null
}

/**
 * The string values an object literal states by property, or null when any property is another shape. A spread or a
 * shorthand could state a value too, so the map cannot be read as the properties it lists.
 */
export function stringMap(node: ts.Expression): ReadonlyMap<string, string> | null {
	if (!ts.isObjectLiteralExpression(node)) return null
	const entries: [string, string][] = []
	for (const property of node.properties) {
		if (!ts.isPropertyAssignment(property)) return null
		const key = propertyKey(property.name)
		const value = property.initializer
		if (key === null || !ts.isStringLiteralLike(value)) return null
		entries.push([key, value.text])
	}
	return new Map(entries)
}
