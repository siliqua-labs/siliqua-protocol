// Builds the npm package of the agent into dist/: node build-package.mjs
// Node does not strip types inside node_modules, so the package ships JavaScript.
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = JSON.parse(readFileSync("package.json", "utf8"));
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");

// Only what the two entry points import, directly or indirectly.
const files = ["agent.ts", "mcp.ts"];
for (const file of files) {
  const code = stripTypeScriptTypes(readFileSync(file, "utf8"));
  for (const [, name] of code.matchAll(/from "\.\/([\w-]+\.ts)"/g))
    if (!files.includes(name)) files.push(name);
  writeFileSync(
    `dist/${file.replace(/ts$/, "js")}`,
    code.replace(/(from "\.\/[\w-]+)\.ts"/g, '$1.js"'),
  );
}

writeFileSync(
  "dist/bin.js",
  `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === "mcp") await import("./mcp.js");
else
  try {
    await (await import("./agent.js")).runCli(args);
  } catch (error) {
    // People read this in a terminal: the reason, without the stack trace.
    console.error(\`Error: \${error instanceof Error ? error.message : error}\`);
    process.exitCode = 1;
  }
`,
);
writeFileSync(
  "dist/package.json",
  `${JSON.stringify(
    {
      name: "siliqua-carat",
      version: "0.3.1",
      description:
        "Let an AI agent rent GPUs through Carat, paid in USDG from its own wallet",
      type: "module",
      bin: { "siliqua-carat": "bin.js" },
      engines: { node: ">=22" },
      dependencies: source.dependencies,
    },
    null,
    2,
  )}\n`,
);
copyFileSync("../docs/brief/carat/agent-guide-draft.md", "dist/README.md");
console.log(files.join(" "));
