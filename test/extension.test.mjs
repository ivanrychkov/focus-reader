// E2E: загружаем расширение в настоящий Chromium и проверяем поведение на странице.
// SCREENSHOTS=1 npm test — заодно обновит docs/screenshots/.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const extPath = join(root, "extension");
const shots = process.env.SCREENSHOTS ? join(root, "docs", "screenshots") : null;

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Тест</title></head>
<body style="font:18px Georgia;max-width:640px;margin:40px auto;color:#222">
<h1>Как читать длинные тексты</h1>
<p id="ru">Синдром дефицита внимания мешает удерживать взгляд на строке. Выделение начала слов подсвечивает начало каждого слова, и глаз быстрее за него цепляется.</p>
<p id="en">Reading long articles is hard when your attention keeps drifting away from the text.</p>
<p>Линейка чтения затемняет всё, кроме полосы под курсором, поэтому строка не теряется.</p>
<pre id="pre">const code = "не трогать";</pre>
<!-- код без <pre>/<code>: как на GitHub, в Monaco и в документации -->
<table id="gh"><tr><td class="blob-num">1</td><td id="gh-line" class="blob-code blob-code-inner" style="font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">function readLongText(article) { return article }</td></tr></table>
<div class="monaco-editor"><div class="view-line"><span id="monaco-line">const reading = attention.keeps.drifting</span></div></div>
<p id="inline-p">Запустите команду <span id="mono-span" style="font-family: 'JetBrains Mono', monospace">install package quickly</span> в терминале.</p>
<textarea id="ta">поле ввода</textarea>
<div id="ce" contenteditable="true">редактируемый блок</div>
<div id="ce2" contenteditable="true"><p id="ce2p">Абзац внутри редактора письма</p></div>
<div id="tb" role="textbox" aria-multiline="true"><p>Поле, похожее на редактор</p></div>
<div id="late-editor"><p id="late-editor-p">Редактор включится позже</p></div>
<script>setTimeout(() => document.getElementById("late-editor").setAttribute("contenteditable", "true"), 1500);</script>
<div id="dyn"></div>
<style>
  .btn { display: flex; align-items: center; justify-content: center; gap: 0; font-weight: 600; }
  .safe { display: flex; gap: 12px; }
  .safe span { display: inline-block; margin-left: 14px; padding: 0 6px; }
  .safe b, .card b { display: block; color: red; }
  .card > * + * { margin-top: 20px; }
</style>
<a id="btn" class="btn" href="#">Скачать бесплатно (1ГБ)</a>
<div id="safe" class="safe"><svg width="10" height="10"></svg><div id="safe-text">Угрозы не найдены.</div><a href="#">Подробнее…</a></div>
<div id="card" class="card">Версия программы</div>
<script>setTimeout(() => { dyn.innerHTML = '<p id="late">Динамически добавленный абзац.</p>'; }, 300);</script>
</body></html>`;

let server, ctx, sw, userDataDir, baseUrl;

before(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(PAGE);
  });
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  userDataDir = await mkdtemp(join(tmpdir(), "focus-reader-"));
  ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium", // в новом headless расширения работают
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
  });
  [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
});

after(async () => {
  await ctx?.close();
  server?.close();
  if (userDataDir) await rm(userDataDir, { recursive: true, force: true });
});

const setSettings = (patch) => sw.evaluate((p) => chrome.storage.sync.set({ schema: 3, ...p }), patch);
const setRaw = (raw) => sw.evaluate((p) => chrome.storage.sync.set(p), raw);
const resetSettings = () => sw.evaluate(() => chrome.storage.sync.clear());

async function openPage(path = "/") {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(baseUrl + path);
  await page.waitForFunction(() => document.querySelectorAll("fr-w").length > 0, null, { timeout: 5000 }).catch(() => {});
  return { page, errors };
}

test("выделяет начало слов на русском и английском", async () => {
  await resetSettings();
  const { page, errors } = await openPage();
  const ru = await page.$eval("#ru fr-w", (w) => [w.querySelector("fr-h").textContent, w.querySelector("fr-t").textContent]);
  assert.deepEqual(ru, ["Син", "дром"]);
  const en = await page.$eval("#en fr-w", (w) => w.querySelector("fr-h").textContent);
  assert.equal(en, "Rea");
  // текст страницы не меняется
  assert.match(await page.$eval("#ru", (e) => e.textContent), /^Синдром дефицита внимания/);
  assert.deepEqual(errors, []);
  await page.close();
});

test("код не форматируется, даже если он размечен не через <pre>/<code>", async () => {
  await resetSettings();
  await setSettings({ featureDefaults: { words: true, spacing: true }, lineHeight: 2.4 });
  const { page } = await openPage();
  await page.waitForSelector("#inline-p fr-w");
  for (const sel of ["#gh", "#monaco-line", "#mono-span"]) {
    assert.equal(await page.$$eval(`${sel} fr-w`, (x) => x.length), 0, sel);
  }
  // обычный текст вокруг моноширинного фрагмента по-прежнему выделяется
  assert.equal(await page.$eval("#inline-p fr-h", (e) => e.textContent), "Запу");
  // и строки кода не получают увеличенных интервалов
  const lh = await page.$eval("#gh-line", (e) => parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize));
  assert.ok(Number.isNaN(lh) || lh < 2, `интервалы в коде: ${lh}`);
  await page.close();
});

test("не трогает код, поля ввода и редактируемые блоки", async () => {
  await resetSettings();
  const { page } = await openPage();
  for (const sel of ["#pre", "#ce"]) assert.equal(await page.$$eval(`${sel} fr-w`, (x) => x.length), 0, sel);
  assert.equal(await page.$eval("#ta", (e) => e.value), "поле ввода");
  await page.close();
});

test("не ломает вёрстку: flex-кнопки и агрессивные стили сайта", async () => {
  await resetSettings();
  const page = await ctx.newPage();
  await page.goto(baseUrl);
  const measure = () => page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
    return { btn: r("#btn"), safe: r("#safe-text"), card: r("#card"), btnText: document.querySelector("#btn").innerText };
  });
  // эталон — та же страница без расширения
  await setSettings({ featureDefaults: { words: false } });
  await page.waitForFunction(() => !document.querySelector("fr-w"));
  const plain = await measure();
  await setSettings({ featureDefaults: { words: true } });
  await page.waitForSelector("#btn fr-w");
  await page.waitForSelector("#safe-text fr-w");
  const styled = await measure();
  assert.equal(styled.btnText, plain.btnText, "пробелы в flex-кнопке не должны пропадать");
  // жирное начало слова немного расширяет текст, но не ломает строку
  for (const k of ["btn", "safe", "card"]) {
    assert.equal(styled[k][1], plain[k][1], `${k}: высота блока изменилась (перенос/разрыв строки)`);
    assert.ok(Math.abs(styled[k][0] - plain[k][0]) <= plain[k][0] * 0.15 + 4, `${k}: ширина ${plain[k][0]} → ${styled[k][0]}`);
  }
    await page.close();
});

test("поля ввода не форматируются ни выделением, ни интервалами", async () => {
  await resetSettings();
  await setSettings({ featureDefaults: { words: true, spacing: true }, lineHeight: 2.4 });
  const { page } = await openPage();
  await page.waitForFunction(() => document.documentElement.classList.contains("fr-spacing"));
  // редактор, который стал редактируемым после того, как страница уже обработана
  await page.waitForFunction(() => document.getElementById("late-editor").isContentEditable);
  await page.waitForFunction(() => !document.querySelector("#late-editor fr-g"), null, { timeout: 3000 });
  for (const sel of ["#ce2", "#tb", "#late-editor"]) {
    assert.equal(await page.$$eval(`${sel} fr-g`, (x) => x.length), 0, `${sel}: выделение`);
  }
  // интервалы применяются к обычному тексту, но не к редакторам
  const lh = (sel) => page.$eval(sel, (e) => parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize));
  assert.ok(Math.abs((await lh("#ru")) - 2.4) < 0.02, "обычный текст");
  for (const sel of ["#ce2p", "#tb p", "#late-editor-p"]) {
    const v = await lh(sel); // "normal" даёт NaN — это и есть исходная высота строки
    assert.ok(Number.isNaN(v) || v < 2, `${sel}: интервалы (${v})`);
  }
  assert.equal(await page.$eval("#late-editor", (e) => e.textContent), "Редактор включится позже");
  await page.close();
});

test("обрабатывает текст, добавленный после загрузки", async () => {
  await resetSettings();
  const { page } = await openPage();
  await page.waitForSelector("#late fr-w", { timeout: 5000 });
  await page.close();
});

test("линейка и интервалы включаются, а выключение откатывает всё", async () => {
  await resetSettings();
  const { page } = await openPage();
  await setSettings({ featureDefaults: { ruler: true, spacing: true } });
  await page.mouse.move(640, 250);
  await page.waitForSelector("#fr-ruler-band");
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("fr-spacing")));
  if (shots) await page.screenshot({ path: join(shots, "page.png") });

  await setSettings({ sites: { "127.0.0.1": { words: false, ruler: false, spacing: false } } });
  await page.waitForFunction(() => !document.querySelector("fr-w") && !document.getElementById("fr-ruler-band"));
  assert.equal(await page.$eval("#ru", (e) => e.innerHTML.startsWith("Синдром дефицита")), true);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("fr-spacing")), false);
  await page.close();
});

test("высота строки и расстояние между словами настраиваются", async () => {
  await resetSettings();
  const { page } = await openPage();
  const style = () => page.$eval("#en", (e) => { const s = getComputedStyle(e); return [parseFloat(s.lineHeight) / parseFloat(s.fontSize), parseFloat(s.wordSpacing) / parseFloat(s.fontSize)]; });
  await setSettings({ featureDefaults: { spacing: true }, lineHeight: 2.2, wordSpacing: 0.3 });
  await page.waitForFunction(() => document.documentElement.classList.contains("fr-spacing"));
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--fr-line-height").trim() === "2.2");
  const [lh, ws] = await style();
  assert.ok(Math.abs(lh - 2.2) < 0.02, `line-height ${lh}`);
  assert.ok(Math.abs(ws - 0.3) < 0.02, `word-spacing ${ws}`);
  await page.close();
});

const pageState = (page) => page.evaluate(() => ({
  words: !!document.querySelector("fr-w"),
  ruler: !!document.getElementById("fr-ruler-band"),
  spacing: document.documentElement.classList.contains("fr-spacing"),
}));

async function openAt(origin) {
  const page = await ctx.newPage();
  await page.goto(baseUrl.replace("127.0.0.1", origin));
  await page.waitForTimeout(800);
  return page;
}

test("функции на сайте независимы, и включение на одном сайте не протекает на другой", async () => {
  await resetSettings();
  await setSettings({ sites: { "127.0.0.1": { words: false, ruler: true } } });
  const here = await openAt("127.0.0.1");
  assert.deepEqual(await pageState(here), { words: false, ruler: true, spacing: false });
  const other = await openAt("localhost");
  assert.deepEqual(await pageState(other), { words: true, ruler: false, spacing: false });
  await here.close();
  await other.close();
});

test("настройки версии 1.x подхватываются без переустановки", async () => {
  await resetSettings();
  await setRaw({ enabled: true, ruler: true, siteOverrides: { "127.0.0.1": false } });
  const off = await openAt("127.0.0.1");
  assert.deepEqual(await pageState(off), { words: false, ruler: false, spacing: false });
  const on = await openAt("localhost");
  assert.deepEqual(await pageState(on), { words: true, ruler: true, spacing: false });
  await off.close();
  await on.close();
});

test("настройка конкретного сайта важнее общей", async () => {
  await resetSettings();
  await setSettings({ featureDefaults: { words: false }, sites: { "127.0.0.1": { words: true } } });
  const { page } = await openPage();
  assert.ok((await page.$$("fr-w")).length > 0);
  await page.close();
});

test("сила выделения применяется на лету", async () => {
  await resetSettings();
  const { page } = await openPage();
  await setSettings({ strength: 0.7 });
  await page.waitForFunction(() => document.querySelector("#ru fr-h")?.textContent === "Синдр");
  await page.close();
});

test("окно настроек открывается без ошибок", async () => {
  await resetSettings();
  await setSettings({ featureDefaults: { ruler: true } });
  const id = new URL(sw.url()).host;
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 380, height: 300 });
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.waitForSelector("#preview .fr-h");
  assert.equal(await page.isChecked("#wordsAll"), true);
  assert.equal(await page.isChecked("#rulerAll"), true);
  assert.equal(await page.isChecked("#spacingAll"), false);
  // клавиши в окне — ровно те, что Chrome назначил на самом деле
  const shown = await page.evaluate(() => new Promise((resolve) => chrome.commands.getAll((cmds) => {
    const map = { "toggle-site": "words", "toggle-ruler": "ruler", "toggle-spacing": "spacing" };
    resolve(cmds.filter((c) => map[c.name]).map((c) => {
      const el = document.getElementById("key-" + map[c.name]);
      return { real: c.shortcut || "", shown: el.hidden ? "" : el.textContent };
    }));
  })));
  assert.equal(shown.length, 3);
  for (const k of shown) assert.equal(k.shown, k.real);
  console.log("# назначенные клавиши:", JSON.stringify(shown.map((k) => k.real)));
  // Chrome ограничивает окно расширения 600px по высоте — иначе появится прокрутка
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  assert.ok(height <= 500, `окно настроек слишком высокое: ${height}px`);
  assert.deepEqual(errors, []);
  if (shots) await page.screenshot({ path: join(shots, "popup.png"), fullPage: true });
  await page.close();
});
