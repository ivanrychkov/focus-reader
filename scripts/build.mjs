// Собирает dist/focus-reader-<version>.zip из папки extension/: npm run build
import { zipSync } from "fflate";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "extension");
const manifest = JSON.parse(await readFile(join(src, "manifest.json"), "utf8"));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
if (manifest.version !== pkg.version) {
  console.error(`Версии не совпадают: manifest ${manifest.version}, package.json ${pkg.version}. Запустите npm run sync-version.`);
  process.exit(1);
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    out.push(...(e.isDirectory() ? await walk(p) : [p]));
  }
  return out;
}

const files = {};
for (const f of (await walk(src)).sort()) {
  files[relative(src, f).split(sep).join("/")] = [await readFile(f), { mtime: new Date("2020-01-01") }];
}
await mkdir(join(root, "dist"), { recursive: true });
const out = join(root, "dist", `focus-reader-${manifest.version}.zip`);
await writeFile(out, zipSync(files, { level: 9 }));
console.log(`${relative(root, out)} (${Object.keys(files).length} файлов)`);
