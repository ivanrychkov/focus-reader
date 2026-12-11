// shared.js — обычный скрипт для браузера, поэтому грузим его через vm.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export function loadShared() {
  const code = readFileSync(new URL("../extension/shared.js", import.meta.url), "utf8");
  const ctx = { module: { exports: {} } };
  vm.runInNewContext(code, ctx);
  return ctx.module.exports;
}
