# 观点真伪助手（Edge / Chrome 扩展）

浏览知乎等内容站时，用 AI 自动分析页面观点：抓重点、标较可信内容、用删除线标出错误点，并弱化垃圾信息。

> 前期仅处理文本；图片 / 视频识别留作后续扩展。

## 功能

1. **取文**：鼠标指向段落 / 整页正文 / 选中文本（可在弹窗与设置中切换）
2. **汇总**：右侧面板展示中立摘要与可信度
3. **标注**
   - 重点 / 较可信：粗体 + 红色 + 下划线
   - 错误：删除线
   - 待核实：橙色点状下划线
   - 垃圾信息：弱化或隐藏
4. **设置**：OpenAI 兼容 API（OpenAI / DeepSeek / OpenRouter 等）

## 目录

```
extension/
  manifest.json
  background/service-worker.js
  content/content.js|content.css
  popup/…
  options/…
  lib/defaults.js|prompts.js|analyze.js
  icons/
```

## 安装（Edge / Chrome）

1. 打开 `edge://extensions` 或 `chrome://extensions`
2. 开启「开发人员模式」
3. 「加载解压缩的扩展」→ 选择本仓库的 `extension/` 目录
4. 打开扩展「设置」，填写：
   - **API Base URL**（如 `https://api.openai.com/v1`）
   - **API Key**
   - **模型名**（如 `gpt-4o-mini` / `deepseek-chat`）
5. 可点「测试连接」验证

### 常用兼容接口示例

| 服务 | Base URL | 模型示例 |
|------|----------|----------|
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |

## 使用

- 右下角「核」按钮：打开面板 / 触发分析
- 弹窗：「分析当前页」「清除标注」
- 快捷键
  - `Alt+Shift+A`：按当前范围分析
  - `Alt+Shift+C`：清除标注
  - `Alt+Shift+P`：开关结果面板
- 悬停模式：鼠标停在段落上约 0.9s 后自动分析（可关）

鼠标悬停在彩色标注上，可看到 AI 给出的简短理由。

## 工作原理（简要）

```
页面文本 → Service Worker 调用 Chat Completions（JSON）
       → 返回 summary / segments(label)
       → Content Script 在 DOM 中匹配原文并包裹标注
```

模型被要求返回严格 JSON，`segments[].text` 尽量使用原文连续片段以便匹配。

## 隐私说明

- API Key 保存在浏览器 `chrome.storage.sync`
- 分析时会把**当前选中范围的文本**与页面标题/URL 发送到你配置的 API 服务商
- 扩展本身不经过第三方中转服务器

## 限制与后续

- 原文匹配依赖模型回传片段；改写过的句子可能无法高亮
- 事实核查受模型知识与幻觉限制，**不能替代权威核实**
- 计划支持：图片 OCR、视频字幕/关键帧、知乎等站点深度适配

## 本地演示页

仓库内 `extension/assets/demo.html` 可用于在未联网站点环境下检查 UI 与快捷键（仍需配置 API 才能得到真实分析）。
