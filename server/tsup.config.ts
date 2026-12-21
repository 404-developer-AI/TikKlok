import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/cli.ts"],
  format: ["esm"],
  platform: "node",
  target: "node24",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  // Bundle the shared workspace (TypeScript source); keep npm packages external.
  noExternal: ["@tikklok/shared"],
});
