import { getSettings } from '../lib/defaults.js';
import { analyzeText } from '../lib/analyze.js';

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(null, (current) => {
    if (current.enabled === undefined) {
      chrome.storage.sync.set({ enabled: true, scope: 'hover' });
    }
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ANALYZE_TEXT') {
    handleAnalyze(message.payload)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (message?.type === 'GET_SETTINGS') {
    getSettings()
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (message?.type === 'PING') {
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

async function handleAnalyze(payload = {}) {
  const settings = await getSettings();
  const text = String(payload.text || '').slice(0, settings.maxChars || 6000);

  return analyzeText({
    apiBaseUrl: settings.apiBaseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    text,
    pageUrl: payload.pageUrl || '',
    pageTitle: payload.pageTitle || '',
    outputLanguage: settings.outputLanguage
  });
}
