// Общий код для content script, popup и service worker.

// Три независимые функции. У каждой — значение «везде по умолчанию»
// и, при желании, своё значение для конкретного сайта.
var FR_FEATURES = ["words", "ruler", "spacing"];

var FR_DEFAULTS = {
  schema: 3,
  featureDefaults: { words: true, ruler: false, spacing: false },
  sites: {},            // { "example.com": { words: false, ruler: true } }

  strength: 0.45,       // какая доля слова выделяется жирным
  tailOpacity: 0.7,     // яркость невыделенной части слова
  minWordLen: 2,        // слова короче не трогаем
  rulerHeight: 70,      // высота светлой полосы, px
  rulerDim: 0.45,       // насколько затемнять остальное
  lineHeight: 1.8,      // высота строки в режиме «Просторный текст»
  wordSpacing: 0.12     // доп. расстояние между словами, em
};

// Ключи старой схемы (1.x): enabled, ruler, spacing — общие флаги,
// siteOverrides — { host: true/false } для всего расширения сразу.
var FR_LEGACY_KEYS = ["enabled", "ruler", "spacing", "siteOverrides"];

var hasOwn = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };

// Превращает то, что лежит в chrome.storage, в полные настройки новой схемы.
// Старые настройки переносятся так, чтобы на каждом сайте всё работало как раньше.
function frLoad(raw) {
  raw = raw || {};
  var s = {};
  for (var k in FR_DEFAULTS) s[k] = hasOwn(raw, k) ? raw[k] : FR_DEFAULTS[k];
  s.featureDefaults = Object.assign({}, FR_DEFAULTS.featureDefaults, raw.featureDefaults);
  s.sites = Object.assign({}, raw.sites);

  if (raw.schema === 2) {
    // 1.2.x называла выделение начала слов ключом "bionic"
    var renameKey = function (o) {
      var c = Object.assign({}, o);
      if (hasOwn(c, "bionic")) { c.words = !!c.bionic; delete c.bionic; }
      return c;
    };
    s.featureDefaults = renameKey(s.featureDefaults);
    for (var h in s.sites) if (hasOwn(s.sites, h)) s.sites[h] = renameKey(s.sites[h]);
  } else if (raw.schema !== 3) {
    if (hasOwn(raw, "enabled")) s.featureDefaults.words = !!raw.enabled;
    if (hasOwn(raw, "ruler")) s.featureDefaults.ruler = !!raw.ruler;
    if (hasOwn(raw, "spacing")) s.featureDefaults.spacing = !!raw.spacing;
    var old = raw.siteOverrides || {};
    for (var host in old) {
      if (!hasOwn(old, host)) continue;
      // раньше «выключено на сайте» гасило всё; «включено» — включало выделение
      var site = Object.assign({}, s.sites[host]);
      if (old[host]) site.words = true;
      else { site.words = false; site.ruler = false; site.spacing = false; }
      s.sites[host] = site;
    }
  }
  s.schema = FR_DEFAULTS.schema;
  return s;
}

// Включена ли функция на сайте: своя настройка сайта важнее общей.
function frFeatureOn(settings, host, feature) {
  var site = host && hasOwn(settings.sites, host) ? settings.sites[host] : null;
  if (site && hasOwn(site, feature)) return !!site[feature];
  return !!(settings.featureDefaults || {})[feature];
}

// Изменения для переключателя «на этом сайте».
function frSetSiteFeature(settings, host, feature, value) {
  var sites = Object.assign({}, settings.sites);
  sites[host] = Object.assign({}, sites[host]);
  sites[host][feature] = !!value;
  return { sites: sites };
}

// Изменения для «везде по умолчанию». Текущий сайт запоминает своё состояние,
// чтобы его переключатель не менялся вместе с общим.
function frSetDefaultFeature(settings, host, feature, value) {
  var defaults = Object.assign({}, settings.featureDefaults);
  defaults[feature] = !!value;
  var patch = { featureDefaults: defaults };
  var site = hasOwn(settings.sites, host) ? settings.sites[host] : null;
  if (host && !(site && hasOwn(site, feature))) {
    patch.sites = frSetSiteFeature(settings, host, feature, frFeatureOn(settings, host, feature)).sites;
  }
  return patch;
}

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

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    FR_FEATURES, FR_DEFAULTS, FR_LEGACY_KEYS, FR_WORD_RE,
    frLoad, frFeatureOn, frSetSiteFeature, frSetDefaultFeature, frFixationLength, frSplitText
  };
}
