import { DEFAULT_SETTINGS, getSettings, saveSettings } from '../lib/defaults.js';
import { analyzeText } from '../lib/analyze.js';

const fields = [
  'apiBaseUrl',
  'apiKey',
  'model',
  'outputLanguage',
  'maxChars',
  'enabled',
  'scope',
  'autoAnalyzeOnHover',
  'hoverDelayMs',
  'showPanel',
  'styleKey',
  'styleTrue',
  'styleFalse',
  'styleUncertain',
  'styleJunk',
  'junkAction'
];

const form = document.getElementById('form');
const saveMsg = document.getElementById('saveMsg');
const testBtn = document.getElementById('testBtn');

init();

async function init() {
  const settings = await getSettings();
  for (const key of fields) {
    const el = document.getElementById(key);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = settings[key] !== false && !!settings[key];
    else el.value = settings[key] ?? DEFAULT_SETTINGS[key] ?? '';
  }

  // checkbox defaults that are true
  for (const key of [
    'enabled',
    'autoAnalyzeOnHover',
    'showPanel',
    'styleKey',
    'styleTrue',
    'styleFalse',
    'styleUncertain',
    'styleJunk'
  ]) {
    const el = document.getElementById(key);
    if (el && settings[key] === undefined) el.checked = true;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const partial = readForm();
    await saveSettings(partial);
    setMsg('已保存', 'ok');
  });

  testBtn.addEventListener('click', async () => {
    const partial = readForm();
    setMsg('正在测试…', '');
    try {
      const result = await analyzeText({
        ...partial,
        text: '地球是太阳系中的一颗行星。有人说喝醋可以治愈所有癌症，这是科学事实。',
        pageTitle: '连接测试',
        pageUrl: 'https://example.com/test'
      });
      setMsg(`连接成功：${result.summary.slice(0, 80)}…`, 'ok');
    } catch (error) {
      setMsg(error.message || String(error), 'err');
    }
  });
}

function readForm() {
  const data = {};
  for (const key of fields) {
    const el = document.getElementById(key);
    if (!el) continue;
    if (el.type === 'checkbox') data[key] = el.checked;
    else if (el.type === 'number') data[key] = Number(el.value);
    else data[key] = el.value.trim();
  }
  return data;
}

function setMsg(text, kind) {
  saveMsg.textContent = text;
  saveMsg.className = `msg ${kind || ''}`.trim();
}
