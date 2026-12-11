// Общий код для content script, popup и service worker.

var FR_DEFAULTS = {
  enabled: true,        // включено на всех сайтах по умолчанию
  strength: 0.45,       // какая доля слова выделяется жирным
  tailOpacity: 0.7,     // яркость невыделенной части слова
  minWordLen: 2,        // слова короче не трогаем
  ruler: false,         // линейка чтения
  rulerHeight: 70,      // высота светлой полосы, px
  rulerDim: 0.45,       // насколько затемнять остальное
  spacing: false,       // увеличенные интервалы
  lineHeight: 1.8,      // высота строки в режиме «Просторный текст»
  wordSpacing: 0.12,    // доп. расстояние между словами, em
  siteOverrides: {}     // { "example.com": true/false }
};

// Слово: буква (любой алфавит) + буквы, диакритика, апострофы и дефисы внутри.
var FR_WORD_RE = /\p{L}[\p{L}\p{M}'’\-]*/gu;

// Сколько символов слова выделить жирным.
function frFixationLength(len, strength) {
  if (len <= 3) return 1;
  return Math.min(len - 1, Math.max(1, Math.round(len * strength)));
}

// Разбивает текст на куски: строки (как есть) и слова { head, tail }.
// Возвращает null, если выделять нечего.
function frSplitText(text, strength, minWordLen) {
  var parts = [], last = 0, changed = false, m;
  FR_WORD_RE.lastIndex = 0;
  while ((m = FR_WORD_RE.exec(text))) {
    var letters = Array.from(m[0]);
    if (letters.length < minWordLen) continue;
    if (m.index > last) parts.push(text.slice(last, m.index));
    var k = frFixationLength(letters.length, strength);
    parts.push({ head: letters.slice(0, k).join(""), tail: letters.slice(k).join("") });
    last = m.index + m[0].length;
    changed = true;
  }
  if (!changed) return null;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

// Включено ли расширение на сайте с учётом персональной настройки.
function frIsSiteEnabled(settings, host) {
  var o = settings.siteOverrides || {};
  return Object.prototype.hasOwnProperty.call(o, host) ? !!o[host] : !!settings.enabled;
}

// Изменения настроек при переключении «По умолчанию везде».
// Текущий сайт запоминает своё состояние, чтобы его переключатель не менялся
// вместе с общим: это независимые настройки.
function frSetDefaultEnabled(settings, host, enabled) {
  var patch = { enabled: !!enabled };
  var o = settings.siteOverrides || {};
  if (host && !Object.prototype.hasOwnProperty.call(o, host)) {
    var pinned = Object.assign({}, o);
    pinned[host] = frIsSiteEnabled(settings, host);
    patch.siteOverrides = pinned;
  }
  return patch;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { FR_DEFAULTS, FR_WORD_RE, frFixationLength, frSplitText, frIsSiteEnabled, frSetDefaultEnabled };
}
