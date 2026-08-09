(() => {
  'use strict';

  if (window.__VFA_LOADED__) return;
  window.__VFA_LOADED__ = true;

  const STATE = {
    settings: null,
    enabled: true,
    busy: false,
    hoverTimer: null,
    currentBlock: null,
    lastResult: null,
    lastScopeText: '',
    annotatedRoots: new WeakSet(),
    ui: null
  };

  const BLOCK_SELECTOR =
    'p, li, blockquote, pre, article, section, h1, h2, h3, h4, h5, h6, dd, dt, figcaption, td, th, .RichContent, .RichText, .content, .Post-RichText, .answer, .QuestionRichText';

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'SVG',
    'CANVAS',
    'VIDEO',
    'AUDIO',
    'IFRAME',
    'CODE'
  ]);

  init();

  async function init() {
    STATE.settings = await requestSettings();
    STATE.enabled = STATE.settings.enabled !== false;
    ensureUI();
    bindEvents();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (!STATE.settings) STATE.settings = {};
        STATE.settings[key] = newValue;
        if (key === 'enabled') {
          STATE.enabled = newValue !== false;
          updateFabVisibility();
        }
        if (key === 'showPanel' && newValue === false) {
          setPanelOpen(false);
        }
      }
    });
  }

  function requestSettings() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) {
          resolve({
            enabled: true,
            scope: 'hover',
            hoverDelayMs: 900,
            autoAnalyzeOnHover: true,
            showPanel: true,
            junkAction: 'dim',
            styleKey: true,
            styleTrue: true,
            styleFalse: true,
            styleJunk: true,
            styleUncertain: true,
            maxChars: 6000
          });
          return;
        }
        resolve(res.settings);
      });
    });
  }

  function bindEvents() {
    document.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('vfa-analyze', () => triggerManualAnalyze());
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'VFA_ANALYZE') {
        if (message.scope) {
          STATE.settings = { ...(STATE.settings || {}), scope: message.scope };
        }
        triggerManualAnalyze();
        sendResponse({ ok: true });
        return false;
      }
      if (message?.type === 'VFA_CLEAR') {
        clearAnnotations();
        setStatus('已清除标注');
        sendResponse({ ok: true });
        return false;
      }
      return false;
    });
  }

  function onMouseMove(event) {
    if (!STATE.enabled || STATE.busy) return;
    if (STATE.settings?.scope !== 'hover') return;
    if (isInsideUI(event.target)) return;

    const block = findContentBlock(event.target);
    if (!block) {
      clearHoverOutline();
      return;
    }

    if (STATE.currentBlock !== block) {
      clearHoverOutline();
      STATE.currentBlock = block;
      block.classList.add('vfa-hover-target');
    }

    if (!STATE.settings.autoAnalyzeOnHover) return;

    clearTimeout(STATE.hoverTimer);
    STATE.hoverTimer = setTimeout(() => {
      const text = extractTextFromNode(block);
      if (!text || text === STATE.lastScopeText) return;
      runAnalysis({ text, root: block, mode: 'hover' });
    }, STATE.settings.hoverDelayMs || 900);
  }

  function onKeyDown(event) {
    if (!STATE.enabled) return;
    const key = event.key?.toLowerCase();
    const mod = event.altKey && event.shiftKey;
    if (!mod) return;

    if (key === 'a') {
      event.preventDefault();
      triggerManualAnalyze();
    } else if (key === 'c') {
      event.preventDefault();
      clearAnnotations();
      setStatus('已清除标注');
    } else if (key === 'p') {
      event.preventDefault();
      setPanelOpen(!(STATE.ui?.panel?.classList.contains('is-open')));
    }
  }

  function triggerManualAnalyze() {
    const scope = STATE.settings?.scope || 'hover';
    if (scope === 'page') {
      const root = document.body;
      const text = extractMainPageText();
      runAnalysis({ text, root, mode: 'page' });
      return;
    }
    if (scope === 'selection') {
      const sel = window.getSelection();
      const text = sel?.toString()?.trim() || '';
      if (!text) {
        showError('请先选中一段文字，再进行分析');
        return;
      }
      const root = sel.anchorNode?.parentElement || document.body;
      runAnalysis({ text, root, mode: 'selection' });
      return;
    }
    // hover / default
    const block = STATE.currentBlock || findContentBlock(document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2));
    if (!block) {
      showError('未找到可分析的段落，请把鼠标移到正文上');
      return;
    }
    runAnalysis({ text: extractTextFromNode(block), root: block, mode: 'hover' });
  }

  async function runAnalysis({ text, root, mode }) {
    const cleaned = (text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 8) {
      showError('文本太短，跳过分析');
      return;
    }
    if (STATE.busy) return;

    STATE.busy = true;
    STATE.lastScopeText = cleaned;
    setBusy(true);
    setPanelOpen(true);
    setStatus(`正在分析（${modeLabel(mode)}，${cleaned.length} 字）…`);

    try {
      const result = await sendAnalyze(cleaned);
      STATE.lastResult = result;
      clearAnnotationsIn(root);
      applyAnnotations(root, result);
      renderResult(result, mode);
      setStatus(`分析完成 · 可信度 ${credibilityLabel(result.overallCredibility)}`);
    } catch (error) {
      showError(error.message || String(error));
    } finally {
      STATE.busy = false;
      setBusy(false);
    }
  }

  function sendAnalyze(text) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        {
          type: 'ANALYZE_TEXT',
          payload: {
            text,
            pageUrl: location.href,
            pageTitle: document.title
          }
        },
        (res) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!res?.ok) {
            reject(new Error(res?.error || '分析失败'));
            return;
          }
          resolve(res.result);
        }
      );
    });
  }

  function findContentBlock(el) {
    if (!el || el === document.documentElement) return null;
    if (isInsideUI(el)) return null;
    let node = el.nodeType === Node.TEXT_NODE ? el.parentElement : el;
    while (node && node !== document.body) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (SKIP_TAGS.has(node.tagName)) return null;
        if (node.matches?.(BLOCK_SELECTOR)) {
          const text = extractTextFromNode(node);
          if (text.length >= 12) return node;
        }
      }
      node = node.parentElement;
    }
    // fallback: nearest element with enough text
    node = el.nodeType === Node.TEXT_NODE ? el.parentElement : el;
    while (node && node !== document.body) {
      const text = extractTextFromNode(node);
      if (text.length >= 40 && text.length <= 2500) return node;
      node = node.parentElement;
    }
    return null;
  }

  function extractTextFromNode(node) {
    if (!node) return '';
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(textNode) {
        const parent = textNode.parentElement;
        if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest('#vfa-root, .vfa-highlight')) return NodeFilter.FILTER_REJECT;
        if (!textNode.nodeValue || !textNode.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const parts = [];
    let current;
    while ((current = walker.nextNode())) {
      parts.push(current.nodeValue);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function extractMainPageText() {
    const candidates = [
      document.querySelector('article'),
      document.querySelector('main'),
      document.querySelector('[role="main"]'),
      document.querySelector('.Post-RichText'),
      document.querySelector('.RichText'),
      document.querySelector('.answer'),
      document.body
    ].filter(Boolean);

    let best = '';
    for (const el of candidates) {
      const t = extractTextFromNode(el);
      if (t.length > best.length) best = t;
    }
    return best.slice(0, STATE.settings?.maxChars || 6000);
  }

  function applyAnnotations(root, result) {
    const settings = STATE.settings || {};
    const segments = [...(result.segments || [])].sort((a, b) => b.text.length - a.text.length);

    for (const seg of segments) {
      if (!shouldStyle(seg.label, settings)) continue;
      wrapOccurrences(root, seg.text, seg.label, seg.reason);
    }
  }

  function shouldStyle(label, settings) {
    if (label === 'key') return settings.styleKey !== false;
    if (label === 'true') return settings.styleTrue !== false;
    if (label === 'false') return settings.styleFalse !== false;
    if (label === 'junk') return settings.styleJunk !== false;
    if (label === 'uncertain') return settings.styleUncertain !== false;
    return true;
  }

  function wrapOccurrences(root, needle, label, reason) {
    if (!needle || needle.length < 2) return;
    const normalizedNeedle = needle.replace(/\s+/g, ' ').trim();
    if (!normalizedNeedle) return;

    const textNodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(textNode) {
        const parent = textNode.parentElement;
        if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest('#vfa-root')) return NodeFilter.FILTER_REJECT;
        if (parent.closest('.vfa-highlight')) return NodeFilter.FILTER_REJECT;
        if (!textNode.nodeValue) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) textNodes.push(n);
    if (!textNodes.length) return;

    // Map collapsed whitespace index -> { node, offset }
    let collapsed = '';
    const map = [];
    for (const node of textNodes) {
      const value = node.nodeValue;
      for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        const isSpace = /\s/.test(ch);
        if (isSpace) {
          if (collapsed.endsWith(' ') || collapsed.length === 0) continue;
          collapsed += ' ';
          map.push({ node, offset: i });
        } else {
          collapsed += ch;
          map.push({ node, offset: i });
        }
      }
    }
    collapsed = collapsed.trimEnd();

    let from = 0;
    let hit = 0;
    while (hit < 8) {
      const idx = collapsed.indexOf(normalizedNeedle, from);
      if (idx === -1) break;
      const startPos = map[idx];
      const endPos = map[idx + normalizedNeedle.length - 1];
      if (startPos && endPos) {
        wrapAcrossNodes(startPos, endPos, label, reason);
      }
      from = idx + Math.max(1, normalizedNeedle.length);
      hit += 1;
    }
  }

  function wrapAcrossNodes(startPos, endPos, label, reason) {
    try {
      const range = document.createRange();
      range.setStart(startPos.node, startPos.offset);
      range.setEnd(endPos.node, endPos.offset + 1);

      const span = document.createElement('span');
      span.className = `vfa-highlight vfa-${label}`;
      if (label === 'junk' && STATE.settings?.junkAction === 'hide') {
        span.classList.add('vfa-junk-hidden');
      }
      span.title = `${labelTitle(label)}${reason ? `：${reason}` : ''}`;
      span.dataset.vfaLabel = label;
      span.dataset.vfaReason = reason || '';

      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
    } catch {
      /* ignore unstable DOM ranges */
    }
  }

  function clearAnnotations() {
    document.querySelectorAll('.vfa-highlight').forEach((el) => {
      const parent = el.parentNode;
      if (!parent) return;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      parent.normalize?.();
    });
    clearHoverOutline();
    STATE.lastScopeText = '';
    STATE.lastResult = null;
  }

  function clearAnnotationsIn(root) {
    if (!root?.querySelectorAll) {
      clearAnnotations();
      return;
    }
    root.querySelectorAll('.vfa-highlight').forEach((el) => {
      const parent = el.parentNode;
      if (!parent) return;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      parent.normalize?.();
    });
  }

  function clearHoverOutline() {
    document.querySelectorAll('.vfa-hover-target').forEach((el) => el.classList.remove('vfa-hover-target'));
    STATE.currentBlock = null;
  }

  function ensureUI() {
    if (document.getElementById('vfa-root')) {
      STATE.ui = {
        root: document.getElementById('vfa-root'),
        panel: document.querySelector('#vfa-root .vfa-panel'),
        fab: document.querySelector('#vfa-root .vfa-fab'),
        body: document.querySelector('#vfa-root .vfa-panel-body'),
        status: document.querySelector('#vfa-root .vfa-status')
      };
      updateFabVisibility();
      return;
    }

    const root = document.createElement('div');
    root.id = 'vfa-root';
    root.innerHTML = `
      <button class="vfa-fab" type="button" title="观点真伪助手 (Alt+Shift+A 分析)">核</button>
      <div class="vfa-panel" role="dialog" aria-label="观点分析结果">
        <div class="vfa-panel-header">
          <div class="vfa-panel-title">观点真伪助手</div>
          <div class="vfa-panel-actions">
            <button class="vfa-btn primary" data-action="analyze" type="button">分析</button>
            <button class="vfa-btn" data-action="clear" type="button">清除</button>
            <button class="vfa-btn" data-action="close" type="button">关闭</button>
          </div>
        </div>
        <div class="vfa-panel-body">
          <p class="vfa-status">把鼠标移到段落上，或按 Alt+Shift+A 分析当前范围。</p>
          <div class="vfa-legend">
            <span class="l-key">重点/正确</span>
            <span class="l-false">错误(删除线)</span>
            <span class="l-uncertain">待核实</span>
            <span class="l-junk">垃圾信息</span>
          </div>
        </div>
      </div>
    `;
    document.documentElement.appendChild(root);

    const fab = root.querySelector('.vfa-fab');
    const panel = root.querySelector('.vfa-panel');
    const body = root.querySelector('.vfa-panel-body');
    const status = root.querySelector('.vfa-status');

    fab.addEventListener('click', () => {
      if (panel.classList.contains('is-open')) {
        triggerManualAnalyze();
      } else {
        setPanelOpen(true);
      }
    });

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (action === 'analyze') triggerManualAnalyze();
      if (action === 'clear') {
        clearAnnotations();
        setStatus('已清除标注');
      }
      if (action === 'close') setPanelOpen(false);
    });

    STATE.ui = { root, panel, fab, body, status };
    updateFabVisibility();
  }

  function updateFabVisibility() {
    if (!STATE.ui?.fab) return;
    STATE.ui.fab.style.display = STATE.enabled ? 'flex' : 'none';
    if (!STATE.enabled) setPanelOpen(false);
  }

  function setPanelOpen(open) {
    if (!STATE.ui?.panel) return;
    if (STATE.settings?.showPanel === false && open) return;
    STATE.ui.panel.classList.toggle('is-open', !!open);
  }

  function setBusy(busy) {
    STATE.ui?.fab?.classList.toggle('is-busy', !!busy);
  }

  function setStatus(text) {
    if (!STATE.ui?.body) return;
    // keep result if present; update status line
    let status = STATE.ui.body.querySelector('.vfa-status');
    if (!status) {
      status = document.createElement('p');
      status.className = 'vfa-status';
      STATE.ui.body.appendChild(status);
    }
    status.textContent = text;
    status.classList.remove('vfa-error');
  }

  function showError(message) {
    setPanelOpen(true);
    if (!STATE.ui?.body) return;
    STATE.ui.body.innerHTML = `<div class="vfa-error">${escapeHtml(message)}</div>
      <p class="vfa-status">请在扩展选项中配置 API Key / Base URL / 模型。快捷键 Alt+Shift+A 重新分析。</p>`;
  }

  function renderResult(result, mode) {
    if (!STATE.ui?.body) return;
    const takeaways = (result.keyTakeaways || [])
      .map((t) => `<li>${escapeHtml(t)}</li>`)
      .join('');
    const segs = (result.segments || [])
      .slice(0, 20)
      .map(
        (s) => `<div class="vfa-seg ${escapeHtml(s.label)}">
          <div class="vfa-seg-meta">${escapeHtml(labelTitle(s.label))}</div>
          <div class="vfa-seg-text">「${escapeHtml(s.text)}」</div>
          ${s.reason ? `<div class="vfa-seg-reason">${escapeHtml(s.reason)}</div>` : ''}
        </div>`
      )
      .join('');

    STATE.ui.body.innerHTML = `
      <span class="vfa-badge ${escapeHtml(result.overallCredibility)}">${escapeHtml(
        credibilityLabel(result.overallCredibility)
      )}</span>
      <p class="vfa-summary">${escapeHtml(result.summary)}</p>
      ${
        takeaways
          ? `<div class="vfa-section-label">重点</div><ul class="vfa-list">${takeaways}</ul>`
          : ''
      }
      ${segs ? `<div class="vfa-section-label">标注明细</div>${segs}` : ''}
      <p class="vfa-status">模式：${escapeHtml(modeLabel(mode))} · 悬停标题可看理由 · Alt+Shift+C 清除</p>
      <div class="vfa-legend">
        <span class="l-key">重点/正确</span>
        <span class="l-false">错误(删除线)</span>
        <span class="l-uncertain">待核实</span>
        <span class="l-junk">垃圾信息</span>
      </div>
    `;
  }

  function isInsideUI(el) {
    return !!(el && el.closest && el.closest('#vfa-root'));
  }

  function modeLabel(mode) {
    return { hover: '鼠标段落', page: '整页', selection: '选中文本' }[mode] || mode;
  }

  function credibilityLabel(v) {
    return (
      {
        high: '可信度：高',
        medium: '可信度：中',
        low: '可信度：低',
        mixed: '可信度：参差'
      }[v] || '可信度：未知'
    );
  }

  function labelTitle(label) {
    return (
      {
        key: '重点',
        true: '较可信',
        false: '存疑/错误',
        junk: '垃圾信息',
        uncertain: '待核实'
      }[label] || label
    );
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function debounce(fn, wait) {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  }
})();
