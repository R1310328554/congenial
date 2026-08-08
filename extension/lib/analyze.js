import { buildAnalysisPrompt } from './prompts.js';

/**
 * 调用 OpenAI 兼容 Chat Completions API 做观点分析。
 * @param {object} params
 * @param {string} params.apiBaseUrl
 * @param {string} params.apiKey
 * @param {string} params.model
 * @param {string} params.text
 * @param {string} [params.pageUrl]
 * @param {string} [params.pageTitle]
 * @param {string} [params.outputLanguage]
 */
export async function analyzeText(params) {
  const {
    apiBaseUrl,
    apiKey,
    model,
    text,
    pageUrl = '',
    pageTitle = '',
    outputLanguage = 'zh-CN'
  } = params;

  if (!apiKey?.trim()) {
    throw new Error('请先在扩展设置中填写 API Key');
  }
  if (!text?.trim()) {
    throw new Error('没有可分析的文本');
  }

  const base = apiBaseUrl.replace(/\/$/, '');
  const { system, user } = buildAnalysisPrompt({
    text,
    pageUrl,
    pageTitle,
    language: outputLanguage
  });

  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ]
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`API 请求失败 (${response.status}): ${errText.slice(0, 300)}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('模型未返回内容');
  }

  return normalizeResult(parseJsonLoose(content));
}

function parseJsonLoose(raw) {
  const trimmed = String(raw).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    throw new Error('无法解析模型返回的 JSON');
  }
}

function normalizeResult(result) {
  const labels = new Set(['key', 'true', 'false', 'junk', 'uncertain']);
  const segments = Array.isArray(result.segments)
    ? result.segments
        .filter((s) => s && typeof s.text === 'string' && s.text.trim())
        .map((s) => ({
          text: String(s.text).trim(),
          label: labels.has(s.label) ? s.label : 'uncertain',
          reason: String(s.reason || '').trim()
        }))
    : [];

  const credibility = ['high', 'medium', 'low', 'mixed'].includes(result.overallCredibility)
    ? result.overallCredibility
    : 'mixed';

  return {
    summary: String(result.summary || '').trim() || '（无摘要）',
    overallCredibility: credibility,
    keyTakeaways: Array.isArray(result.keyTakeaways)
      ? result.keyTakeaways.map((x) => String(x).trim()).filter(Boolean)
      : [],
    segments
  };
}
