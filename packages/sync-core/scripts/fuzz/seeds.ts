import { describeThrown, runOne } from "./run"
import type { Answer, Inputs, Target } from "./target"
import type { Vectors } from "./vectors"

/** An input the target accepts, with the answer it gives: the starting point of every mutant. */
export type Seed = { readonly name: string; readonly input: Inputs; readonly answer: Answer }

/** The candidates the target accepts (not refused), optionally only the one named case. */
export async function seedsOf(
	target: Target,
	vectors: Vectors,
	caseName: string | undefined,
): Promise<Seed[]> {
	const candidates = target
		.candidates(vectors)
		.filter((candidate) => caseName === undefined || candidate.name === caseName)
	const names = candidates.map((candidate) => candidate.name)
	if (new Set(names).size !== names.length) throw new Error(`${target.name}: duplicate case names`)
	const seeds: Seed[] = []
	for (const candidate of candidates) {
		const run = await runOne(target, candidate.input)
		if (run.thrown !== undefined) {
			throw new Error(
				`${target.name}/${candidate.name} threw on its own input: ${describeThrown(run.thrown)}`,
			)
		}
		const answer = run.answer ?? {}
		if (!target.refused(answer))
			seeds.push({ name: candidate.name, input: candidate.input, answer })
	}
	return seeds
}
