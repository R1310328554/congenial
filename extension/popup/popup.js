import { getSettings, saveSettings } from '../lib/defaults.js';

const els = {
  enabled: document.getElementById('enabled'),
  scope: document.getElementById('scope'),
  autoAnalyzeOnHover: document.getElementById('autoAnalyzeOnHover'),
  analyzeBtn: document.getElementById('analyzeBtn'),
  clearBtn: document.getElementById('clearBtn'),
  openOptions: document.getElementById('openOptions'),
  apiHint: document.getElementById('apiHint')
};

init();

async function init() {
  const settings = await getSettings();
  els.enabled.checked = settings.enabled !== false;
  els.scope.value = settings.scope || 'hover';
  els.autoAnalyzeOnHover.checked = settings.autoAnalyzeOnHover !== false;
  els.apiHint.hidden = !!settings.apiKey?.trim();

  els.enabled.addEventListener('change', () => saveSettings({ enabled: els.enabled.checked }));
  els.scope.addEventListener('change', () => saveSettings({ scope: els.scope.value }));
  els.autoAnalyzeOnHover.addEventListener('change', () =>
    saveSettings({ autoAnalyzeOnHover: els.autoAnalyzeOnHover.checked })
  );

  els.openOptions.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  els.analyzeBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    await saveSettings({ scope: 'page' });
    els.scope.value = 'page';
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'VFA_ANALYZE', scope: 'page' });
    } catch {
      // Content script may not be injected yet (e.g. freshly installed).
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js']
      });
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content/content.css']
      });
      await chrome.tabs.sendMessage(tab.id, { type: 'VFA_ANALYZE', scope: 'page' });
    }
    window.close();
  });

  els.clearBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'VFA_CLEAR' });
    } catch {
      /* ignore */
    }
    window.close();
  });
}
