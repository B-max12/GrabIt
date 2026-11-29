// Pre-builds grabit-host and stages it where tauri's externalBin expects it:
// src-tauri/binaries/grabit-host-<target-triple>[.exe]
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const triple = execSync("rustc -vV", { cwd: root })
  .toString()
  .match(/host: (\S+)/)?.[1];
if (!triple) throw new Error("Could not determine the Rust host triple.");

execSync("cargo build --release --bin grabit-host --manifest-path src-tauri/Cargo.toml", {
  cwd: root,
  stdio: "inherit",
});

const ext = process.platform === "win32" ? ".exe" : "";
mkdirSync(join(root, "src-tauri/binaries"), { recursive: true });
copyFileSync(
  join(root, `src-tauri/target/release/grabit-host${ext}`),
  join(root, `src-tauri/binaries/grabit-host-${triple}${ext}`)
);
console.log(`Staged grabit-host for ${triple}`);
