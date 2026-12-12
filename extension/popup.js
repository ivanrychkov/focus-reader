const $ = (id) => document.getElementById(id);
const PREVIEW = "Мозг читает быстрее, когда видит начало слова.";
let host = "";
let s = frLoad({});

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
  $("host").textContent = host ? `Переключатели — для ${host}` : "Эта страница недоступна для расширений";
  for (const f of FR_FEATURES) {
    const on = frFeatureOn(s, host, f);
    $(f).checked = on;
    $(f).disabled = !host;
    $(f + "All").checked = !!s.featureDefaults[f];
    $("card-" + f).classList.toggle("off", !on);
  }
  for (const k of Object.keys(fmt)) { $(k).value = s[k]; $(k + "V").textContent = fmt[k](s[k]); }
  renderPreview();
}

function save(patch) {
  Object.assign(s, patch);
  chrome.storage.sync.set({ ...patch, schema: FR_DEFAULTS.schema });
  render();
}

for (const f of FR_FEATURES) {
  $(f).addEventListener("change", (e) => save(frSetSiteFeature(s, host, f, e.target.checked)));
  $(f + "All").addEventListener("change", (e) => save(frSetDefaultFeature(s, host, f, e.target.checked)));
}
for (const k of Object.keys(fmt)) {
  $(k).addEventListener("input", (e) => { s[k] = Number(e.target.value); $(k + "V").textContent = fmt[k](s[k]); renderPreview(); });
  $(k).addEventListener("change", (e) => save({ [k]: Number(e.target.value) }));
}

// Показываем клавиши, которые Chrome назначил на самом деле: при обновлении
// расширения или если сочетание занято, он может их не назначить.
const COMMAND_FEATURE = { "toggle-site": "words", "toggle-ruler": "ruler", "toggle-spacing": "spacing" };
chrome.commands.getAll((commands) => {
  let missing = 0;
  for (const c of commands) {
    const f = COMMAND_FEATURE[c.name];
    if (!f) continue;
    if (c.shortcut) { $("key-" + f).textContent = c.shortcut; $("key-" + f).hidden = false; }
    else missing++;
  }
  if (missing) {
    $("keys-note").textContent = missing === 3 ? "Горячие клавиши не назначены." : "Не всем функциям назначены клавиши.";
    $("shortcuts").textContent = "Назначить";
  }
});

$("shortcuts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
  try {
    const u = new URL(tab.url);
    if (/^https?:|^file:/.test(u.protocol)) host = u.hostname || "file";
  } catch {}
  chrome.storage.sync.get(null, (raw) => {
    s = frLoad(raw);
    if (raw.schema !== FR_DEFAULTS.schema) {
      // настройки предыдущих версий — переносим (обычно это уже сделал background)
      chrome.storage.sync.set(s, () => chrome.storage.sync.remove(FR_LEGACY_KEYS));
    }
    render();
  });
});
