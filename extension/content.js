(() => {
  if (window.__focusReaderLoaded) return;
  window.__focusReaderLoaded = true;

  const HOST = location.hostname;
  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
    "CODE", "PRE", "KBD", "SAMP", "VAR", "SVG", "MATH", "CANVAS", "IFRAME",
    "TEMPLATE", "TITLE", "HEAD"
  ]);
  const HAS_LETTER = /\p{L}/u;

  let wordsOn = false;
  let observer = null;
  let pending = new Set();
  let flushTimer = null;

  // ---------- Выделение начала слов ----------

  // Поля ввода и редакторы никогда не форматируем: разметка внутри редактора
  // мешает набирать текст и может попасть в само письмо или документ.
  const TEXTBOX_ROLES = new Set(["textbox", "searchbox", "combobox"]);
  function isEditable(el) {
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute("contenteditable");
    if (ce !== null && ce !== undefined && ce !== "false") return true;
    return TEXTBOX_ROLES.has(el.getAttribute && el.getAttribute("role"));
  }

  function editableRoot(el) {
    let root = null;
    for (let n = el; n && n.nodeType === Node.ELEMENT_NODE; n = n.parentElement) if (isEditable(n)) root = n;
    return root;
  }

  function unwrapIn(root) {
    const parents = new Set();
    root.querySelectorAll("fr-g").forEach((g) => {
      const p = g.parentNode;
      if (!p) return;
      p.replaceChild(document.createTextNode(g.textContent), g);
      parents.add(p);
    });
    parents.forEach((p) => p.normalize());
  }

  // Элемент стал редактируемым уже после обработки страницы — снимаем разметку.
  function onFocusIn(e) {
    const root = e.target instanceof Element && editableRoot(e.target);
    if (root) unwrapIn(root);
  }

  // Код: кроме <pre>/<code>, сайты показывают его обычными div и таблицами
  // (GitHub, Monaco, CodeMirror). Узнаём его по моноширинному шрифту
  // и по классам известных редакторов кода.
  const CODE_CONTAINERS = ".monaco-editor, .CodeMirror, .cm-editor, .ace_editor, .blob-code, .react-code-text, .highlight, .hljs";
  const MONO_FONT = /monospace|mono\b|courier|consolas|menlo|monaco|lucida console|source code|fira code|cascadia|inconsolata/i;
  const monoCache = new WeakMap();
  function isMonospace(el) {
    if (monoCache.has(el)) return monoCache.get(el);
    const first = (getComputedStyle(el).fontFamily || "").split(",")[0];
    const mono = MONO_FONT.test(first) || /^\s*monospace\s*$/i.test(first);
    monoCache.set(el, mono);
    return mono;
  }

  function shouldSkipParent(el) {
    // шрифт наследуется, поэтому достаточно проверить ближайшего родителя текста
    if (isMonospace(el)) return true;
    if (el.closest && el.closest(CODE_CONTAINERS)) return true;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (SKIP_TAGS.has(n.tagName)) return true;
      if (n.tagName === "FR-G") return true;
      if (isEditable(n)) return true;
      if (n.hasAttribute && n.hasAttribute("data-fr-skip")) return true;
      if (n.getAttribute && n.getAttribute("aria-hidden") === "true") return true;
    }
    return false;
  }

  function transformTextNode(node) {
    const text = node.nodeValue;
    if (!text || !HAS_LETTER.test(text)) return;
    const parent = node.parentElement;
    if (!parent || shouldSkipParent(parent)) return;

    const parts = frSplitText(text, settings.strength, settings.minWordLen);
    if (!parts) return;
    // Весь текстовый узел заворачиваем в один <fr-g>: в flex/grid-контейнере
    // он становится одним элементом, как и исходный текст, и пробелы не теряются.
    // Свои теги вместо span/b — чтобы стили сайта для span/b их не задевали.
    const group = document.createElement("fr-g");
    for (const part of parts) {
      if (typeof part === "string") { group.appendChild(document.createTextNode(part)); continue; }
      const w = document.createElement("fr-w");
      const h = document.createElement("fr-h");
      h.textContent = part.head;
      const t = document.createElement("fr-t");
      t.textContent = part.tail;
      w.append(h, t);
      group.appendChild(w);
    }
    parent.replaceChild(group, node);
  }

  function collectTextNodes(root) {
    const out = [];
    if (root.nodeType === Node.TEXT_NODE) { out.push(root); return out; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return out;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        return HAS_LETTER.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    let n;
    while ((n = walker.nextNode())) out.push(n);
    return out;
  }

  // Обрабатываем порциями, чтобы не подвешивать тяжёлые страницы
  function processInChunks(nodes) {
    let i = 0;
    const step = (deadline) => {
      if (!wordsOn) return;
      const start = performance.now();
      while (i < nodes.length) {
        const n = nodes[i++];
        if (n.isConnected) transformTextNode(n);
        const timeLeft = deadline && deadline.timeRemaining ? deadline.timeRemaining() > 2 : performance.now() - start < 12;
        if (!timeLeft) break;
      }
      if (i < nodes.length) schedule(step);
    };
    schedule(step);
  }

  function schedule(fn) {
    if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout: 200 });
    else setTimeout(fn, 16);
  }

  function applyWords() {
    if (wordsOn) return;
    wordsOn = true;
    document.documentElement.style.setProperty("--fr-tail-opacity", settings.tailOpacity);
    processInChunks(collectTextNodes(document.body));
    observer = new MutationObserver((mutations) => {
      for (const mu of mutations) {
        if (mu.type === "attributes") {
          if (isEditable(mu.target)) unwrapIn(mu.target);
          continue;
        }
        if (mu.type === "characterData") pending.add(mu.target);
        for (const n of mu.addedNodes) {
          if (n.nodeName === "FR-G") continue;
          pending.add(n);
        }
      }
      if (!flushTimer) flushTimer = setTimeout(flushPending, 250);
    });
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ["contenteditable", "role"]
    });
    document.addEventListener("focusin", onFocusIn, true);
  }

  function flushPending() {
    flushTimer = null;
    const roots = [...pending];
    pending.clear();
    const nodes = [];
    for (const r of roots) if (r.isConnected) nodes.push(...collectTextNodes(r));
    if (nodes.length) processInChunks(nodes);
  }

  function removeWords() {
    if (!wordsOn) return;
    wordsOn = false;
    if (observer) observer.disconnect();
    observer = null;
    pending.clear();
    document.removeEventListener("focusin", onFocusIn, true);
    unwrapIn(document);
  }

  function refreshWords() {
    // перестраиваем при смене силы выделения
    if (wordsOn) { removeWords(); applyWords(); }
  }

  // ---------- Линейка чтения ----------

  let rulerEls = null;
  let lastY = window.innerHeight / 3;

  function placeRuler() {
    if (!rulerEls) return;
    const h = settings.rulerHeight;
    const top = Math.max(0, lastY - h / 2);
    rulerEls.top.style.height = top + "px";
    rulerEls.band.style.top = top + "px";
    rulerEls.band.style.height = h + "px";
    rulerEls.bottom.style.top = top + h + "px";
    rulerEls.bottom.style.bottom = "0";
  }

  function onMouseMove(e) {
    lastY = e.clientY;
    requestAnimationFrame(placeRuler);
  }

  function onKey(e) {
    if (!rulerEls || isEditable(e.target) || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    // Alt+↑ / Alt+↓ — двигать линейку с клавиатуры
    if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      lastY += (e.key === "ArrowDown" ? 1 : -1) * settings.rulerHeight * 0.5;
      lastY = Math.max(0, Math.min(window.innerHeight, lastY));
      placeRuler();
      e.preventDefault();
    }
  }

  function enableRuler() {
    document.documentElement.style.setProperty("--fr-ruler-dim", settings.rulerDim);
    if (rulerEls) { placeRuler(); return; }
    const mk = (id) => { const d = document.createElement("div"); d.id = id; d.setAttribute("data-fr-skip", ""); document.documentElement.appendChild(d); return d; };
    rulerEls = { top: mk("fr-ruler-top"), band: mk("fr-ruler-band"), bottom: mk("fr-ruler-bottom") };
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("keydown", onKey, true);
    placeRuler();
  }

  function disableRuler() {
    if (!rulerEls) return;
    Object.values(rulerEls).forEach((el) => el.remove());
    rulerEls = null;
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("keydown", onKey, true);
  }

  // ---------- Применение настроек ----------

  function apply(prev) {
    const root = document.documentElement;
    root.style.setProperty("--fr-tail-opacity", settings.tailOpacity);
    root.style.setProperty("--fr-line-height", settings.lineHeight);
    root.style.setProperty("--fr-word-spacing", settings.wordSpacing + "em");

    if (frFeatureOn(settings, HOST, "words")) {
      if (prev && wordsOn && (prev.strength !== settings.strength || prev.minWordLen !== settings.minWordLen)) refreshWords();
      else applyWords();
    } else {
      removeWords();
    }
    if (frFeatureOn(settings, HOST, "ruler")) enableRuler(); else disableRuler();
    root.classList.toggle("fr-spacing", frFeatureOn(settings, HOST, "spacing"));
  }

  let settings = frLoad({});
  function reload() {
    chrome.storage.sync.get(null, (raw) => {
      const prev = settings;
      settings = frLoad(raw);
      apply(prev);
    });
  }
  reload();
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "sync") reload(); });
})();
