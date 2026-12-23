import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

// Content scripts are classic scripts, so each entry is a single self-contained file.
await build({
  entryPoints: {
    worker: "src/background/worker.ts",
    inject: "src/content/inject.ts",
    popup: "src/popup/popup.ts",
  },
  outdir: "dist",
  bundle: true,
  format: "esm",
  target: "chrome120",
  minify: false,
  logLevel: "info",
});
await cp("manifest.json", "dist/manifest.json");
await cp("popup.html", "dist/popup.html");
for (const size of [16, 48, 128]) {
  await cp(`icons/icon-${size}.png`, `dist/icons/icon-${size}.png`);
}
