import { test } from "node:test";
import assert from "node:assert/strict";
import { loadShared } from "./load-shared.mjs";

const { FR_DEFAULTS, FR_FEATURES, frLoad, frFeatureOn, frSetSiteFeature, frSetDefaultFeature, frFixationLength, frSplitText } = loadShared();
const plain = (x) => JSON.parse(JSON.stringify(x));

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

test("по умолчанию включено только выделение начала слов", () => {
  const s = frLoad({});
  assert.equal(frFeatureOn(s, "a.com", "words"), true);
  assert.equal(frFeatureOn(s, "a.com", "ruler"), false);
  assert.equal(frFeatureOn(s, "a.com", "spacing"), false);
});

test("функции включаются на сайте независимо друг от друга", () => {
  let s = frLoad({});
  s = { ...s, ...frSetSiteFeature(s, "a.com", "ruler", true) };
  s = { ...s, ...frSetSiteFeature(s, "a.com", "words", false) };
  assert.equal(frFeatureOn(s, "a.com", "ruler"), true);
  assert.equal(frFeatureOn(s, "a.com", "words"), false);
  assert.equal(frFeatureOn(s, "a.com", "spacing"), false);
});

test("включение на одном сайте не протекает на другие", () => {
  let s = frLoad({});
  s = { ...s, ...frSetSiteFeature(s, "a.com", "ruler", true) };
  assert.equal(frFeatureOn(s, "google.com", "ruler"), false);
});

test("«везде» не меняет переключатель текущего сайта, но действует на остальные", () => {
  for (const f of FR_FEATURES) {
    let s = frLoad({});
    const before = frFeatureOn(s, "a.com", f);
    for (const v of [!before, before, !before]) {
      s = { ...s, ...frSetDefaultFeature(s, "a.com", f, v) };
      assert.equal(frFeatureOn(s, "a.com", f), before, f);
      assert.equal(frFeatureOn(s, "other.com", f), v, f);
    }
  }
});

test("«везде» без сайта (служебная страница) меняет только общую настройку", () => {
  const s = frLoad({});
  assert.deepEqual(plain(frSetDefaultFeature(s, "", "ruler", true)), { featureDefaults: { words: true, ruler: true, spacing: false } });
});

test("настройки 1.x переносятся без изменений поведения", () => {
  const s = frLoad({ enabled: false, ruler: true, spacing: false, strength: 0.6,
    siteOverrides: { "wiki.org": true, "mail.com": false } });
  assert.equal(s.schema, 3);
  assert.equal(s.strength, 0.6);
  // wiki.org: раньше включено — выделение и общая линейка
  assert.deepEqual([frFeatureOn(s, "wiki.org", "words"), frFeatureOn(s, "wiki.org", "ruler")], [true, true]);
  // mail.com: раньше выключено целиком
  assert.deepEqual([...FR_FEATURES].map((f) => frFeatureOn(s, "mail.com", f)), [false, false, false]);
  // прочие сайты: общий выключатель был off — выделения нет, линейка была общей
  assert.equal(frFeatureOn(s, "x.com", "words"), false);
  assert.equal(frFeatureOn(s, "x.com", "ruler"), true);
});

test("уже перенесённые настройки не переносятся повторно", () => {
  const s = frLoad({ schema: 3, enabled: false, featureDefaults: { words: true }, sites: { "a.com": { ruler: true } } });
  assert.equal(frFeatureOn(s, "x.com", "words"), true);
  assert.equal(frFeatureOn(s, "a.com", "ruler"), true);
  assert.equal(frFeatureOn(s, "toString", "words"), true);
});

test("настройки 1.2.x (ключ bionic) переносятся под новым именем", () => {
  const s = frLoad({ schema: 2, featureDefaults: { bionic: false, ruler: true }, sites: { "a.com": { bionic: true }, "b.com": { ruler: false } } });
  assert.equal(s.schema, 3);
  assert.equal(frFeatureOn(s, "x.com", "words"), false);
  assert.equal(frFeatureOn(s, "x.com", "ruler"), true);
  assert.equal(frFeatureOn(s, "a.com", "words"), true);
  assert.equal(frFeatureOn(s, "b.com", "ruler"), false);
  assert.ok(!JSON.stringify(s).includes("bionic"));
});
