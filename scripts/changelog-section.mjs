// Печатает раздел CHANGELOG.md для указанной версии (для текста релиза).
import { readFile } from "node:fs/promises";

const version = process.argv[2];
const text = await readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8");
const re = new RegExp(`^## \\[?${version.replace(/\./g, "\\.")}\\]?.*$`, "m");
const m = re.exec(text);
if (!m) {
  console.log(`Focus Reader ${version}`);
} else {
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^## /m);
  console.log((next === -1 ? rest : rest.slice(0, next)).trim());
}
