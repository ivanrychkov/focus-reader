importScripts("shared.js");

chrome.commands.onCommand.addListener(async (command) => {
  const s = await chrome.storage.sync.get(FR_DEFAULTS);
  if (command === "toggle-spacing") {
    await chrome.storage.sync.set({ spacing: !s.spacing });
    return;
  }
  if (command === "toggle-ruler") {
    await chrome.storage.sync.set({ ruler: !s.ruler });
    return;
  }
  if (command === "toggle-site") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url) return;
    let host;
    try { host = new URL(tab.url).hostname; } catch { return; }
    if (!host) return;
    const overrides = { ...s.siteOverrides, [host]: !frIsSiteEnabled(s, host) };
    await chrome.storage.sync.set({ siteOverrides: overrides });
  }
});
