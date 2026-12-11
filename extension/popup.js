const $ = (id) => document.getElementById(id);
const PREVIEW = "Мозг читает быстрее, когда видит начало слова.";
let host = "";
let s = { ...FR_DEFAULTS };

const fmt = {
  strength: (v) => Math.round(v * 100) + "%",
  tailOpacity: (v) => Math.round(v * 100) + "%",
  rulerHeight: (v) => v + " px",
  rulerDim: (v) => Math.round(v * 100) + "%",
  lineHeight: (v) => v.toFixed(1),
  wordSpacing: (v) => "+" + Math.round(v * 100) + "%",
};

function renderPreview() {
  const p = $("preview");
  p.textContent = "";
  for (const part of frSplitText(PREVIEW, s.strength, s.minWordLen) || [PREVIEW]) {
    if (typeof part === "string") { p.append(part); continue; }
    const b = document.createElement("b"); b.className = "fr-h"; b.textContent = part.head;
    const t = document.createElement("span"); t.style.opacity = s.tailOpacity; t.textContent = part.tail;
    p.append(b, t);
  }
}

function render() {
  $("host").textContent = host || "эта страница недоступна для расширений";
  $("site").checked = frIsSiteEnabled(s, host);
  $("site").disabled = !host;
  $("enabled").checked = s.enabled;
  $("ruler").checked = s.ruler;
  $("spacing").checked = s.spacing;
  for (const k of Object.keys(fmt)) { $(k).value = s[k]; $(k + "V").textContent = fmt[k](s[k]); }
  renderPreview();
}

function save(patch) {
  Object.assign(s, patch);
  chrome.storage.sync.set(patch);
  render();
}

$("site").addEventListener("change", (e) => save({ siteOverrides: { ...s.siteOverrides, [host]: e.target.checked } }));
$("enabled").addEventListener("change", (e) => save(frSetDefaultEnabled(s, host, e.target.checked)));
$("ruler").addEventListener("change", (e) => save({ ruler: e.target.checked }));
$("spacing").addEventListener("change", (e) => save({ spacing: e.target.checked }));
for (const k of Object.keys(fmt)) {
  $(k).addEventListener("input", (e) => { s[k] = Number(e.target.value); $(k + "V").textContent = fmt[k](s[k]); renderPreview(); });
  $(k).addEventListener("change", (e) => save({ [k]: Number(e.target.value) }));
}

$("shortcuts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  try {
    const u = new URL(tab.url);
    if (/^https?:|^file:/.test(u.protocol)) host = u.hostname || "file";
  } catch {}
  chrome.storage.sync.get(FR_DEFAULTS, (st) => { s = { ...FR_DEFAULTS, ...st }; render(); });
});
