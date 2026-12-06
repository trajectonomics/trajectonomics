/**
 * The names a Dashboard source binds. A `const` may state a code; a `let`, a `var`, a parameter, or a second
 * declaration of the same name could state another one, so the name is then unreadable. Pure: the caller passes the
 * trees in.
 */
import ts from "typescript"
import { walk } from "./server-code-source"

/** One name a source binds, with the `const` declaration when it is one, and the scope that declaration sits in. */
export interface Binding {
	readonly name: string
	readonly file: string
	readonly scope: string
	readonly constant: boolean
	readonly declaration: ts.VariableDeclaration | undefined
}

/** What the bindings state: the one `const` each readable name declares, and every name another binding shares. */
export interface Names {
	readonly declarations: Map<string, ts.VariableDeclaration>
	readonly unreadable: Set<string>
}

/** Every identifier a binding pattern declares, so a destructured name shadows like a plain one. */
function bindingNames(name: ts.BindingName): string[] {
	if (ts.isIdentifier(name)) return [name.text]
	const names: string[] = []
	for (const element of name.elements) {
		if (ts.isBindingElement(element)) names.push(...bindingNames(element.name))
	}
	return names
}

/** The functions and blocks a binding sits in, so two declarations of one name in different scopes differ. */
function scopeOf(node: ts.Node): string {
	const scopes: string[] = []
	for (let parent = node.parent; parent !== undefined; parent = parent.parent) {
		if (ts.isSourceFile(parent)) break
		if (ts.isFunctionLike(parent) || ts.isBlock(parent) || ts.isModuleBlock(parent)) {
			scopes.push(`${parent.kind}@${parent.pos}`)
		}
	}
	return scopes.length === 0 ? "module" : scopes.reverse().join("/")
}

/** Whether a variable declaration is a `const`, the only kind whose value a name may be read from. */
function isConst(declaration: ts.VariableDeclaration): boolean {
	return (
		ts.isVariableDeclarationList(declaration.parent) &&
		(declaration.parent.flags & ts.NodeFlags.Const) !== 0
	)
}

/** One variable or parameter binding, with the `const` declaration when it is one. */
function bind(
	node: ts.VariableDeclaration | ts.ParameterDeclaration,
	file: string,
	bindings: Binding[],
): void {
	const constant = ts.isVariableDeclaration(node) && isConst(node)
	for (const name of bindingNames(node.name)) {
		bindings.push({
			name,
			file,
			scope: scopeOf(node),
			constant,
			declaration: constant && ts.isVariableDeclaration(node) ? node : undefined,
		})
	}
}

/** Every binding one tree states. */
export function bindingsOf(tree: ts.SourceFile, file: string): Binding[] {
	const bindings: Binding[] = []
	walk(tree, (node) => {
		if (ts.isVariableDeclaration(node) || ts.isParameter(node)) bind(node, file, bindings)
	})
	return bindings
}

/** Every name's bindings, in the order the sources state them. */
function grouped(bindings: readonly Binding[]): Map<string, Binding[]> {
	const groups = new Map<string, Binding[]>()
	for (const binding of bindings) {
		const group = groups.get(binding.name)
		if (group === undefined) groups.set(binding.name, [binding])
		else group.push(binding)
	}
	return groups
}

/** The one `const` declaration a name's bindings state, or undefined when another binding shares it. */
function declarationOf(group: readonly Binding[]): ts.VariableDeclaration | undefined {
	const only = group.length === 1 ? group[0] : undefined
	return only?.constant === true ? only.declaration : undefined
}

/** Each name's one `const` declaration; a name another binding or declaration shares is unreadable. */
export function namesOf(bindings: readonly Binding[]): Names {
	const declarations = new Map<string, ts.VariableDeclaration>()
	const unreadable = new Set<string>()
	for (const [name, group] of grouped(bindings)) {
		const declaration = declarationOf(group)
		if (declaration !== undefined) declarations.set(name, declaration)
		else if (group.some((binding) => binding.constant)) unreadable.add(name)
	}
	return { declarations, unreadable }
}
