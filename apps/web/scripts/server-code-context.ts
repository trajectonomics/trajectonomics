/**
 * What the code scan needs from every source to read a code: const strings, const maps of strings, consts typed as a
 * code union, named type aliases, and the argument each refusal helper takes its code in. Pure.
 */
import ts from "typescript"
import { type Binding, bindingsOf, namesOf } from "./server-code-bindings"
import { stringMap } from "./server-code-map"
import { type ParsedSource, walk } from "./server-code-source"

/** The argument a refusal helper's code sits at by name, when the file has no definition of its own. */
const DEFAULT_ARG: ReadonlyMap<string, number> = new Map([
	["refused", 1],
	["refusal", 1],
	["fail", 0],
])

/** What a code can name: a const string, a const map of strings, a const's union type, and a named alias. */
export interface CodeContext {
	readonly constants: ReadonlyMap<string, string>
	readonly maps: ReadonlyMap<string, ReadonlyMap<string, string>>
	readonly constTypes: ReadonlyMap<string, ts.TypeNode>
	readonly aliases: ReadonlyMap<string, ts.TypeNode>
	/** A name a second binding or a second declaration could give another value: never read by name. */
	readonly unreadable: ReadonlySet<string>
	/** The code argument a name takes in this file: an index, or null when its local definition takes none. */
	readonly argIndex: (file: string, name: string) => number | null
}

interface Tables {
	readonly constants: Map<string, string>
	readonly maps: Map<string, ReadonlyMap<string, string>>
	readonly constTypes: Map<string, ts.TypeNode>
	readonly aliases: Map<string, ts.TypeNode>
	readonly unreadable: Set<string>
	readonly args: Map<string, Map<string, number | null>>
}

/** The index of the parameter a refusal helper names `code`, or null when none is. */
function codeArg(parameters: readonly ts.ParameterDeclaration[]): number | null {
	const index = parameters.findIndex(
		(parameter) => ts.isIdentifier(parameter.name) && parameter.name.text === "code",
	)
	return index === -1 ? null : index
}

/** A const's name and value: a const string, a const map, or a const's type. */
function variable(declaration: ts.VariableDeclaration, table: Tables): void {
	if (!ts.isIdentifier(declaration.name)) return
	const name = declaration.name.text
	if (declaration.type !== undefined) table.constTypes.set(name, declaration.type)
	const value = declaration.initializer
	if (value === undefined) return
	if (ts.isStringLiteralLike(value)) table.constants.set(name, value.text)
	const map = stringMap(value)
	if (map !== null) table.maps.set(name, map)
}

/** The local code argument a const arrow or function a variable states takes, when it takes one. */
function helperArg(declaration: ts.VariableDeclaration, file: string, table: Tables): void {
	if (!ts.isIdentifier(declaration.name) || !ts.isVariableDeclarationList(declaration.parent))
		return
	if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) return
	const value = declaration.initializer
	if (value === undefined) return
	if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) {
		table.args.get(file)?.set(declaration.name.text, codeArg(value.parameters))
	}
}

/** The refusal helpers and aliases one tree states. */
function collect(tree: ts.SourceFile, file: string, table: Tables): void {
	walk(tree, (node) => {
		if (ts.isVariableDeclaration(node)) helperArg(node, file, table)
		else if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
			table.args.get(file)?.set(node.name.text, codeArg(node.parameters))
		} else if (ts.isTypeAliasDeclaration(node)) table.aliases.set(node.name.text, node.type)
	})
}

/**
 * The context every source shares: a name is read only when one `const`, in one file and scope, declares it, and no
 * other binding of that name exists. A second binding or declaration could be what a reference means, so the name is
 * unreadable and the allow-list must state it.
 */
export function contextOf(parsed: readonly ParsedSource[]): CodeContext {
	const table: Tables = {
		constants: new Map(),
		maps: new Map(),
		constTypes: new Map(),
		aliases: new Map(),
		unreadable: new Set(),
		args: new Map(),
	}
	const bindings: Binding[] = []
	for (const source of parsed) {
		table.args.set(source.file, new Map())
		for (const tree of source.trees) {
			bindings.push(...bindingsOf(tree, source.file))
			collect(tree, source.file, table)
		}
	}
	const names = namesOf(bindings)
	for (const name of names.unreadable) table.unreadable.add(name)
	for (const declaration of names.declarations.values()) variable(declaration, table)
	const argIndex = (file: string, name: string): number | null => {
		const local = table.args.get(file)
		if (local?.has(name) === true) return local.get(name) ?? null
		return DEFAULT_ARG.get(name) ?? null
	}
	return { ...table, argIndex }
}
