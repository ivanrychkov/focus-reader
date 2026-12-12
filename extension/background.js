importScripts("shared.js");

async function loadSettings() {
  return frLoad(await chrome.storage.sync.get(null));
}

// При обновлении переносим настройки старой схемы в новую.
chrome.runtime.onInstalled.addListener(async () => {
  const raw = await chrome.storage.sync.get(null);
  if (raw.schema === FR_DEFAULTS.schema) return;
  const s = frLoad(raw);
  await chrome.storage.sync.set(s);
  await chrome.storage.sync.remove(FR_LEGACY_KEYS);
});

// Горячие клавиши переключают функцию только на текущем сайте.
const COMMANDS = { "toggle-site": "words", "toggle-ruler": "ruler", "toggle-spacing": "spacing" };

chrome.commands.onCommand.addListener(async (command) => {
  const feature = COMMANDS[command];
  if (!feature) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try { host = new URL(tab.url).hostname; } catch { return; }
  if (!host) return;
  const s = await loadSettings();
  await chrome.storage.sync.set(frSetSiteFeature(s, host, feature, !frFeatureOn(s, host, feature)));
});
