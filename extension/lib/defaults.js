/** @typedef {'hover' | 'page' | 'selection'} AnalysisScope */

export const DEFAULT_SETTINGS = {
  enabled: true,
  /** @type {AnalysisScope} */
  scope: 'hover',
  /** 鼠标停留多久后自动分析当前段落（毫秒） */
  hoverDelayMs: 900,
  /** 悬停模式下是否自动分析；关闭后需快捷键/按钮触发 */
  autoAnalyzeOnHover: true,
  /** 分析语言 */
  outputLanguage: 'zh-CN',
  /** OpenAI 兼容接口 */
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  /** 单次送入模型的最大字符数 */
  maxChars: 6000,
  /** 标注样式开关 */
  styleKey: true,
  styleTrue: true,
  styleFalse: true,
  styleJunk: true,
  styleUncertain: true,
  /** 垃圾信息处理：dim | hide | mark */
  junkAction: 'dim',
  /** 是否在页面显示结果面板 */
  showPanel: true,
  /** 快捷键提示（实际快捷键在 content 中监听） */
  hotkeyAnalyze: 'Alt+Shift+A',
  hotkeyClear: 'Alt+Shift+C'
};

export async function getSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function saveSettings(partial) {
  await chrome.storage.sync.set(partial);
}
