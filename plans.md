# Web Recorder 轻量开发需求

## 目标

开发一个本地优先的通用网页行为录制工具，记录用户在浏览器中的检索、点击、输入、提交、复制等关键行为，并导出为结构化记录、可复现脚本和 agent 可读上下文包。后续 LLM agent 可以读取这些记录，理解人类操作路径，并生成或执行相似任务。

典型场景：

- 在 Google Scholar、DBLP、arXiv 等网站检索论文。
- 打开结果页、筛选、复制引用或 BibTeX。
- 保存完整行为轨迹，后续复现为自动化脚本。

## 技术选型

MVP 采用 Chrome/Edge 浏览器扩展。

原因：

- 能直接记录真实浏览器中的跨网站交互。
- 安装和调试成本低，不需要先做桌面软件。
- 可以导出 Playwright 脚本，后续自然衔接自动化和 LLM agent。
- 本地存储即可满足早期验证，避免后端和账号系统复杂度。

后续可演进方向：

- 浏览器扩展负责录制，本地 Node/Python 服务负责整理、回放和 LLM 调用。
- 打包为 Electron/Tauri 桌面应用，集成浏览器、录制列表、回放队列和模型配置。

## MVP 范围

### 必须支持

- 开始录制、停止录制、清空记录。
- 记录页面访问、点击、输入、表单提交、文本选择、复制、键盘快捷键、滚动。
- 记录每个事件的时间、URL、标题、CSS 选择器、元素文本、元素属性和视口信息。
- 本地保存录制事件。
- 导出 JSON 文件。
- 导出基础 Playwright JavaScript 脚本，作为复现起点。
- 导出 Agent Context Pack，包含任务目标、摘要、选择器统计和 MCP 提示。
- 支持任务名称、目标、标签、参考路径、备注。
- 支持关闭输入值采集，密码字段默认脱敏。

### 暂不支持

- 自动处理登录、验证码、双因素认证。
- 稳定识别 shadow DOM 或复杂 canvas 内操作。
- 直接调用 LLM 执行回放。
- 保证所有动态网站都能一键无误回放。

## 数据结构

单条事件示例：

```json
{
  "id": "evt_abc123",
  "type": "click",
  "timestamp": 1780123456789,
  "url": "https://example.com/search?q=paper",
  "title": "Example Search",
  "selector": "button.search",
  "text": "Search",
  "value": "",
  "key": "",
  "meta": {
    "tag": "BUTTON",
    "role": "",
    "ariaLabel": "",
    "viewport": { "width": 1280, "height": 720 }
  }
}
```

## 复现策略

导出的 Playwright 脚本采用保守策略：

- `navigation` 事件使用 `page.goto(url)`。
- `click` 事件优先使用 CSS selector 点击。
- `input` / `change` 事件使用 `fill`。
- `submit` 事件记录为注释，避免误触复杂提交。
- `copy`、`selection`、`scroll` 先记录为注释或基础动作。

脚本目标不是完美自动化，而是为人和 LLM 提供可读、可修改的行为骨架。

## 使用方式

1. 打开 Chrome 或 Edge 的扩展管理页。
2. 启用开发者模式。
3. 选择“加载已解压的扩展程序”。
4. 选择本仓库的 `extension` 目录。
5. 点击扩展图标，选择 `Start` 开始录制。
6. 在网页中完成操作后，回到扩展弹窗点击 `Stop`。
7. 选择导出 JSON 或 Playwright 脚本。

## 文件结构

```text
extension/
  manifest.json
  background.js
  content.js
  popup.html
  popup.css
  popup.js
```

## 后续迭代建议

- 增加录制列表和命名能力。
- 增加事件编辑器，允许删除噪声事件、补充备注。
- 增加 selector 稳定性评分，优先使用 `data-*`、ARIA、文本定位。
- 支持导出 Python Playwright。
- 接入 LLM，将记录总结为“任务意图 + 可复用步骤”。
- 增加回放报告，标记失败步骤和当前 DOM 诊断信息。
- 将 MCP 原型扩展为可管理多个录制文件、生成回放草稿和搜索历史案例的本地服务。
- 垂直功能作为独立扩展或本地插件模块维护，避免通用录制器核心耦合具体业务。
