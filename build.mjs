import { copyFile, cp, rm } from "node:fs/promises";
import { build } from "esbuild";

const PYTHON = "python/src/agentwatch/program";
const common = { bundle: true, format: "esm", target: "es2022", legalComments: "none" };

await Promise.all([rm("dist", { recursive: true, force: true }), rm(PYTHON, { recursive: true, force: true })]);

await Promise.all([
  build({ ...common, entryPoints: ["src/cli/main.ts"], platform: "node", splitting: true, outdir: "dist" }),
  build({ ...common, entryPoints: ["src/pane/register.ts"], outfile: "plugin/hooks/register.js" }),
]);

await cp("dist", `${PYTHON}/dist`, { recursive: true });
await copyFile("package.json", `${PYTHON}/package.json`);
