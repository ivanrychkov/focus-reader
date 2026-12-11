// Переносит версию из package.json в manifest.json (вызывается npm version)
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { version } = JSON.parse(await readFile(root + "package.json", "utf8"));
const path = root + "extension/manifest.json";
const manifest = JSON.parse(await readFile(path, "utf8"));
manifest.version = version;
await writeFile(path, JSON.stringify(manifest, null, 2) + "\n");
console.log(`manifest.json → ${version}`);
