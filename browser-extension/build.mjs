import { build } from "esbuild";
import { cpSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const argTarget = process.argv[2];
const storeMode = process.argv.includes("--store");
const targets =
  argTarget === "firefox" ? ["firefox"] : argTarget === "chrome" ? ["chrome"] : ["chrome", "firefox"];

const pythonCmd = process.platform === "win32" ? "python" : "python3";

function zipDirectory(srcDir, dstZip) {
  execFileSync(
    pythonCmd,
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
      srcDir,
      dstZip,
    ],
    { stdio: "inherit" }
  );
}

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
    zipDirectory(outDir, zipPath);
  }

  if (storeMode) {
    const storeDir = resolve("dist-store");
    rmSync(storeDir, { recursive: true, force: true });
    mkdirSync(storeDir, { recursive: true });

    for (const target of targets) {
      const stageDir = join(storeDir, `stage-${target}`);
      cpSync(resolve(`dist-${target}`), stageDir, { recursive: true });
      const manifestPath = join(stageDir, "manifest.json");
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (target === "chrome") {
        // Chrome Web Store rejects uploads containing a hardcoded "key" field
        delete manifest.key;
      }
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
      const version = manifest.version || "2.8.0";
      const outName =
        target === "chrome"
          ? `grabit-chrome-webstore-v${version}.zip`
          : `grabit-firefox-amo-v${version}.zip`;
      zipDirectory(stageDir, join(storeDir, outName));
      rmSync(stageDir, { recursive: true, force: true });
    }

    // Also package clean source archive required by Mozilla AMO for bundled TypeScript extensions
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const srcZip = join(storeDir, `grabit-firefox-amo-source-v${pkg.version || "2.9.0"}.zip`);
    execFileSync(
      pythonCmd,
      [
        "-c",
        `import os, sys, zipfile
src_dir, dst_zip = sys.argv[1], sys.argv[2]
skip = {'node_modules', 'dist', 'dist-chrome', 'dist-firefox', 'dist-store', '.git'}
with zipfile.ZipFile(dst_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = [d for d in sorted(dirs) if d not in skip]
        for f in sorted(files):
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src_dir)
            zf.write(full, rel)`,
        resolve("."),
        srcZip,
      ],
      { stdio: "inherit" }
    );
    console.log(`Packaged Store submissions -> ${storeDir}`);
  }

  console.log(`Built Grabit extensions (${targets.join(", ")}) -> dist-* & src-tauri/resources/ext-*.zip`);
}

await buildBundle();
