// Generates an RSA key, writes it into manifest.chrome.json (stabilizing the
// unpacked extension ID), and prints the ID to paste into AURELIS → Settings
// → Browser → Connect Browser.
import { generateKeyPairSync, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const { publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "der" },
});
const key = publicKey.toString("base64");
const id = [...createHash("sha256").update(publicKey).digest("hex").slice(0, 32)]
  .map((h) => String.fromCharCode(97 + parseInt(h, 16)))
  .join("");

const manifest = JSON.parse(readFileSync("manifest.chrome.json", "utf8"));
manifest.key = key;
writeFileSync("manifest.chrome.json", JSON.stringify(manifest, null, 2) + "\n");

console.log("Extension ID:", id);
console.log("Paste this ID into AURELIS → Settings → Browser → Connect Browser (Chrome/Edge).");
