import { build } from "esbuild";
import { cpSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const argTarget = process.argv[2];
const targets =
  argTarget === "firefox" ? ["firefox"] : argTarget === "chrome" ? ["chrome"] : ["chrome", "firefox"];

async function buildBundle() {
  for (const target of targets) {
    const outDir = `dist-${target}`;
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(join(outDir, "icons"), { recursive: true });

    await build({
      entryPoints: {
        background: "src/background/index.ts",
        content: "src/content/index.ts",
        popup: "src/popup/popup.ts",
        options: "src/options/options.ts",
      },
      outdir: outDir,
      bundle: true,
      format: "iife",
      target: ["chrome110"],
      minify: true,
    });

    const manifest = JSON.parse(readFileSync(`manifest.${target}.json`, "utf8"));
    writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

    for (const file of ["popup.html", "popup.css", "options.html", "options.css"]) {
      copyFileSync(join("src", file.includes("options") ? "options" : "popup", file), join(outDir, file));
    }

    for (const icon of ["icon-16.png", "icon-48.png", "icon-128.png"]) {
      copyFileSync(join("icons", icon), join(outDir, "icons", icon));
    }
  }

  // Keep `dist/` mirroring Chrome build for backwards compatibility
  if (targets.includes("chrome")) {
    rmSync("dist", { recursive: true, force: true });
    cpSync("dist-chrome", "dist", { recursive: true });
  }

  // Package into ../src-tauri/resources/ext-{chrome,firefox}.zip using Python zipfile
  const resourcesDir = resolve("..", "src-tauri", "resources");
  mkdirSync(resourcesDir, { recursive: true });

  for (const target of targets) {
    const outDir = resolve(`dist-${target}`);
    const zipPath = join(resourcesDir, `ext-${target}.zip`);
    execFileSync(
      "python3",
      [
        "-c",
        `import os, sys, zipfile
src_dir, dst_zip = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(src_dir):
        for f in sorted(files):
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src_dir)
            zf.write(full, rel)`,
        outDir,
        zipPath,
      ],
      { stdio: "inherit" }
    );
  }

  console.log(`Built Grabit extensions (${targets.join(", ")}) -> dist-* & src-tauri/resources/ext-*.zip`);
}

await buildBundle();
