// Copies the CircuitJS sources our engine needs into vendor/circuitjs.
// Usage: node scripts/vendor-circuitjs.mjs /path/to/circuitjs1
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync, symlinkSync, existsSync, unlinkSync, lstatSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const src = resolve(process.argv[2] ?? "");
if (!existsSync(join(src, "ts/SimulationManager.ts"))) throw new Error("Pass the path to a circuitjs1 checkout");
const root = resolve(import.meta.dirname, "..");
const out = join(root, "vendor/circuitjs");
rmSync(out, { recursive: true, force: true });
mkdirSync(dirname(out), { recursive: true });
symlinkSync(src, out); // resolve the entry against the checkout, then copy what it used
let inputs;
try {
  const r = await build({ entryPoints: [join(root, "src/engine/circuitjs-entry.js")], bundle: true, write: false,
    metafile: true, format: "esm", absWorkingDir: root, logLevel: "error" });
  inputs = Object.keys(r.metafile.inputs).map(p => resolve(root, p));
} finally { if (lstatSync(out).isSymbolicLink()) unlinkSync(out); }
let n = 0;
for (const f of inputs) {
  const rel = relative(src, f);
  if (rel.startsWith("..") || rel.includes("node_modules")) continue;
  mkdirSync(dirname(join(out, rel)), { recursive: true });
  cpSync(f, join(out, rel)); n++;
}
cpSync(join(src, "COPYING.txt"), join(out, "COPYING.txt"));
const rev = execSync("git rev-parse HEAD", { cwd: src }).toString().trim();
const date = execSync("git log -1 --format=%cs", { cwd: src }).toString().trim();
writeFileSync(join(out, "VERSION.md"), `# CircuitJS1 (engine sources only)

Unmodified files from https://github.com/pfalstad/circuitjs1
Commit: ${rev} (${date})
Copyright (C) Paul Falstad, Iain Sharp and contributors. GPL version 2 or later, see COPYING.txt.

Do not edit these files. To update, run \`node scripts/vendor-circuitjs.mjs <checkout>\`, then \`npm test\`.
`);
console.log(`Copied ${n} files at ${rev.slice(0, 7)}`);
