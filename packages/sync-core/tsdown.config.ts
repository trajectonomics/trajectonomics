import { defineConfig } from "tsdown"

// Two configurations in one build, so both published conditions expose one implementation. Only the
// first cleans, and the output directory is cleaned once before either bundle is written.
export default defineConfig([
	{
		entry: ["src/index.ts"],
		format: "cjs",
		dts: true,
		clean: true,
		sourcemap: true,
	},
	{
		entry: ["src/index.ts"],
		format: "esm",
		dts: true,
		sourcemap: true,
	},
])
