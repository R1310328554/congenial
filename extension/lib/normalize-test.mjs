/**
 * 轻量自检：不依赖浏览器环境。
 * 运行：node extension/lib/normalize-test.mjs
 */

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

const sample = normalizeResult({
  summary: '测试摘要',
  overallCredibility: 'mixed',
  keyTakeaways: ['重点A', ''],
  segments: [
    { text: '地球围绕太阳公转', label: 'key', reason: '科学共识' },
    { text: '喝醋治愈癌症', label: 'false', reason: '无证据' },
    { text: '量子共振治疗仪', label: 'junk' },
    { text: '坏标签', label: 'nope' }
  ]
});

console.assert(sample.segments.length === 4, 'segments length');
console.assert(sample.segments[0].label === 'key', 'key label');
console.assert(sample.segments[3].label === 'uncertain', 'fallback label');
console.assert(sample.keyTakeaways.length === 1, 'takeaways trim');
console.log('normalize-test: ok');
