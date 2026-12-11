import { test } from "node:test";
import assert from "node:assert/strict";
import { loadShared } from "./load-shared.mjs";

const { FR_DEFAULTS, frFixationLength, frSplitText, frIsSiteEnabled, frSetDefaultEnabled } = loadShared();

const render = (parts) =>
  parts.map((p) => (typeof p === "string" ? p : `[${p.head}]${p.tail}`)).join("");

test("короткие слова выделяются одной буквой", () => {
  assert.equal(frFixationLength(2, 0.45), 1);
  assert.equal(frFixationLength(3, 0.45), 1);
});

test("в длинном слове всегда остаётся невыделенный хвост", () => {
  for (let len = 4; len < 30; len++) {
    for (const s of [0.25, 0.45, 0.7]) {
      const k = frFixationLength(len, s);
      assert.ok(k >= 1 && k < len, `len=${len} strength=${s} k=${k}`);
    }
  }
});

test("кириллица и латиница", () => {
  assert.equal(render(frSplitText("Синдром дефицита", 0.45, 2)), "[Син]дром [дефи]цита");
  assert.equal(render(frSplitText("Reading is hard", 0.45, 2)), "[Rea]ding [i]s [ha]rd");
});

test("пунктуация и пробелы сохраняются один в один", () => {
  const text = "  Привет, мир!  — «Как дела?»\n\tOK…";
  const parts = frSplitText(text, 0.45, 2);
  const joined = parts.map((p) => (typeof p === "string" ? p : p.head + p.tail)).join("");
  assert.equal(joined, text);
});

test("слова с дефисом и апострофом — одно слово", () => {
  assert.equal(render(frSplitText("кто-нибудь don't", 0.45, 2)), "[кто-н]ибудь [do]n't");
});

test("слишком короткие слова и текст без букв не трогаем", () => {
  assert.equal(frSplitText("а и я", 0.45, 2), null);
  assert.equal(frSplitText("123 — 456!", 0.45, 2), null);
});

test("эмодзи и составные символы не разрываются", () => {
  const parts = frSplitText("café 😀 naïve", 0.45, 2);
  const joined = parts.map((p) => (typeof p === "string" ? p : p.head + p.tail)).join("");
  assert.equal(joined, "café 😀 naïve");
});

test("персональная настройка сайта важнее общей", () => {
  const s = { ...FR_DEFAULTS, enabled: true, siteOverrides: { "mail.example.com": false } };
  assert.equal(frIsSiteEnabled(s, "mail.example.com"), false);
  assert.equal(frIsSiteEnabled(s, "wiki.example.com"), true);
  assert.equal(frIsSiteEnabled({ ...s, enabled: false }, "wiki.example.com"), false);
  assert.equal(frIsSiteEnabled({ ...s, siteOverrides: { constructor: true } }, "toString"), true);
});

test("«По умолчанию везде» не меняет переключатель текущего сайта", () => {
  for (const startDefault of [true, false]) {
    let s = { ...FR_DEFAULTS, enabled: startDefault, siteOverrides: {} };
    const before = frIsSiteEnabled(s, "news.example.com");
    for (const next of [!startDefault, startDefault, !startDefault]) {
      s = { ...s, ...frSetDefaultEnabled(s, "news.example.com", next) };
      assert.equal(s.enabled, next);
      assert.equal(frIsSiteEnabled(s, "news.example.com"), before);
    }
  }
});

test("«По умолчанию везде» действует на остальные сайты и не трогает их настройки", () => {
  const s = { ...FR_DEFAULTS, enabled: true, siteOverrides: { "mail.example.com": false } };
  const next = { ...s, ...frSetDefaultEnabled(s, "news.example.com", false) };
  assert.equal(frIsSiteEnabled(next, "other.example.com"), false);
  assert.equal(next.siteOverrides["mail.example.com"], false);
  // без сайта (служебная страница) меняется только общая настройка
  assert.equal(JSON.stringify(frSetDefaultEnabled(s, "", false)), JSON.stringify({ enabled: false }));
});
