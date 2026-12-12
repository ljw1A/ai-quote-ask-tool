# 项目工程指南（AGENTS.md）

## 1. 项目概览与运行约束

- **项目形态**：原生 Chrome/Edge Manifest V3 浏览器扩展（**AI Quote Annotation / AI 提问助手**），用于在支持的 AI 对话网页中针对助手回复划选片段发起独立批注追问，以及发起不污染主界面的隐藏快捷提问。
- **零构建约束**：**严禁**引入构建链、前端框架、外部 CDN 或运行时依赖，除非项目方向明确变更。所有脚本采用 IIFE 形式，通过 `globalThis.CGQA*` 协作。
- **编码规范**：所有文本文件统一使用 **UTF-8** 读写。
- **当前支持的站点与激活路由**（详见 `manifest.json` 与 `src/providers/*.js`）：
  - **ChatGPT**：`chatgpt.com` / `chat.openai.com`，仅在 `/c/*` 与 `/g/*` 路由激活（全域名注入用于监测从首页进入会话的 SPA 导航）。
  - **Gemini**：`gemini.google.com`，仅在 `/app/*` 路由激活（配置了 `requiresVisibleProviderUiDuringSubmit: true`）。
  - **DeepSeek（测试版，默认关闭）**：`chat.deepseek.com`，仅在 `/a/chat/s/*` 路由激活（公式 DOM 较脆弱，需用户在弹窗中手动开启）。
- **辅助参考文档**：
  - `PROJECT.md`：初始产品约束文档（核心交互原则）。
  - `AI_WEB_DOM_CAPTURE_PROMPTS.md`：适配新 AI 站点时用于采集网页样本 DOM 的标准提示词。

## 2. 工程标准与模块职责

### 2.1 变更原则

- **先定归属，再动手**：不要把新功能或修复写成零散补丁；修改前先明确行为归属模块、生命周期/状态模型，以及应该吸收该变更的单一抽象。
- **系统性修复优先**：优先采用系统性修改而非局部条件分支；若一个缺陷涉及多处调用点，应提炼或完善具名 helper 来表达该行为。
- **清理随提交完成**：清理工作是每个功能/修复改动的一部分；除非用户明确要求拆分，否则不要把临时兼容分支、重复状态逻辑或一次性 DOM 补丁留待后续“仅清理”提交。
- **持续同步清单**：变更行为时，同步更新最近的生命周期 helper；若新行为引入长期回归风险，须同步补充到本文档的回归清单。

### 2.2 Git 提交规范

- **中文 Commit Message**：所有 Git 提交信息必须使用**中文**，清晰准确地概括本次改动内容。
- **改完主动提醒提交**：每次完成代码或文档改动后，须主动提醒用户提交 commit，并附带建议的中文 commit message；除非用户明确要求，不擅自执行 `git commit` 或 `git push`。

### 2.3 模块职责边界

| 模块 / 文件 | 导出对象 | 职责范围与约束 |
| --- | --- | --- |
| `src/content.js` | `CGQAApp` | 页面运行时状态、线程生命周期、持久化时机、Provider 无关的发送与捕获编排，以及悬浮窗/侧边栏双模式路由与 `cgqa-sidepanel-bridge` 双向状态同步。 |
| `src/provider.js` | `CGQAProvider` | 根据当前 `location` 从 `CGQAProviders` 解析激活的站点 Provider。 |
| `src/providers/*.js` | 追加至 `CGQAProviders` | 站点注册与元数据（`chatgpt.js`、`gemini.js`、`deepseek.js`，含 `matchesLocation` 与 `matchesHost`）。新增站点在此扩展，禁止向 `src/content.js` 添加域名判断分支。 |
| `src/providers/*-dom.js` | `CGQA<Site>Dom` | 单站点 DOM 驱动：DOM 查询、选区校验、引用锚定、高亮/芯片渲染（优先委托 `CGQAQuoteHighlights`，不支持时降级 DOM 包装）、选区按钮附着、主输入框操作、助手回复提取、站点级生成中副作用与主对话隐藏。 |
| `src/provider-input-blocker.js` | `CGQAProviderInputBlocker` | 共享的生成中遮罩层，供各站点 DOM 驱动覆盖在原生输入框上防止误输入。 |
| `src/scroll-lock.js` | `CGQAScrollLock` | 共享的页面滚动位置锁定器；在面板打开或追问捕获期间锁定滚动，并自动响应插件 UI 之外的真实用户滚轮/触摸/键盘滚动手势。 |
| `src/quote-highlights.js` | `CGQAQuoteHighlights` | 非侵入式 CSS Custom Highlight API（`CSS.highlights`）引用高亮引擎：管理普通/重叠/草稿/激活四层 `Highlight`、`Range.getClientRects()` 点击命中检测，以及挂载在 `document.body` 的顶层悬浮 `提问 N` 芯片层（含自动避让与滚动容器裁剪）。 |
| `src/sidebar.js` | `CGQASidebar` | 插件聊天面板 UI 渲染与交互（支持页内悬浮追问面板与 `embedded: true` 嵌入式侧边栏复用、拖拽缩放、悬浮球列表与含面板模式切换的快捷设置浮层、通用悬浮选区按钮）。站点原生选区工具栏附着归属各自 DOM 驱动。 |
| `src/storage.js` | `CGQAStorage` | Provider 感知的本地持久化结构（`cgqa:v3:*` 会话数据、`cgqa:index:v3` 会话索引、`cgqa:settings:v1` 全局设置含 `panelMode`）及迁移/重置策略。 |
| `src/sanitize.js` | `CGQASanitize` | 助手回复共享安全 HTML 消毒与流式 Markdown 渲染（`sanitizeMessageHtml`、`renderStreamingMarkdown`）。严禁在站点模块中重复维护消毒白名单。 |
| `src/theme.js` / `src/theme.css` | `CGQATheme` | 共享主题色定义（`green`、`pink`、`blue`、`gold`、`slate`）、浅色/深色宿主同步（含 `::highlight(...)` 高亮色变量）与 CSS 变量。功能模块禁止硬编码强调色，仅通过 `src/storage.js` 持久化主题 key。 |
| `src/styles.css` | — | 页内与嵌入式面板共享视觉状态样式（含 `::highlight(cgqa-quote*)`、`.cgqa-highlight-chip-layer` 与 `.cgqa-root.is-embedded`）；禁止在缺乏 JS 状态拥有者的情况下用 CSS class 技巧编码业务逻辑。 |
| `src/background.js` | — | MV3 Service Worker，负责处理扩展级消息（`CGQA_OPEN_MANAGER`、保活用户手势的 `CGQA_OPEN_SIDEPANEL`、`CGQA_CONTENT_READY`）与按 `windowId`/`tabId` 严格隔离的侧边栏长连接桥接。 |
| `sidepanel.html` / `src/sidepanel.js` / `src/sidepanel.css` | — | 浏览器原生侧边栏视图：通过长连接按 `tabId` 同步当前会话线程列表与嵌入式 `CGQASidebar` 追问界面，复用共享主题/消毒/富内容排版，非支持站点或未激活路由展示空态引导。 |
| `popup.html` / `src/popup.js` / `src/popup.css` | — | 扩展图标弹窗菜单：打开管理页、触发“整理当前页面”、面板模式切换（页内悬浮窗/浏览器侧边栏）、站点开关、兼容选项与主题切换。 |
| `manager.html` / `src/manager.js` / `src/manager.css` | — | 独立提问管理页：仅读取结构化存储数据展示历史，不扫描 AI 网页 DOM。 |

### 2.4 `manifest.json` 加载顺序

由于扩展使用原生脚本注入而非 ES Module，`manifest.json` 中 `content_scripts.js` 的顺序代表依赖关系，调整或新增文件时必须严格保持：

1. 基础能力：`src/theme.js` → `src/storage.js` → `src/sanitize.js` → `src/provider-input-blocker.js` → `src/scroll-lock.js` → `src/quote-highlights.js`
2. 站点驱动与注册（**每个 `*-dom.js` 必须在对应 `*.js` 之前**）：`chatgpt-dom.js` → `chatgpt.js` → `gemini-dom.js` → `gemini.js` → `deepseek-dom.js` → `deepseek.js`
3. 编排与 UI：`src/provider.js` → `src/sidebar.js` → `src/content.js`
4. 样式：`src/theme.css` → `src/styles.css`

> **新增 AI 站点检查点**：除新增 `src/providers/<id>-dom.js` 与 `src/providers/<id>.js` 并更新 `manifest.json`（`matches` 与 `js`）外，还需同步更新 `src/storage.js`（`PROVIDER_IDS` / `DEFAULT_PROVIDER_ENABLED`）、`src/popup.js`（`PROVIDERS`）和 `src/manager.js`（`PROVIDER_ORDER` / `PROVIDER_LABELS`）。

## 3. Provider 适配原则

- **复用业务流，不强行统一 DOM 机制**：保持 `src/content.js`、`src/storage.js`、`src/sidebar.js`、`src/manager.js` 与 `src/sanitize.js` 完全 Provider 无关。
- **延迟抽象**：在至少两个 Provider 证明行为真正一致之前，不要强行把引用偏移计算、DOM 标记渲染、输入框提交、助手回复提取或主对话隐藏抽成跨站点公共层。
- **隔离演进**：新增站点时编写独立注册文件与 DOM 驱动；除非 Provider 契约本身需要演进，否则避免修改 ChatGPT DOM 驱动。
- **体验优先**：如果某站点需要不同的划选或标记策略以保证更好体验（例如 DeepSeek 的保守公式策略），应在其自身 DOM 驱动内实现，而不是削弱 ChatGPT 路径。

## 4. 观察器与运行时生命周期

- **禁止常驻广域 `MutationObserver`**：正常运行时不得在 `document.body` 或其他宽泛子树上挂载永久 `MutationObserver`。
- **按需监听**：
  - SPA 导航：依赖 URL / History 事件；
  - 延迟渲染消息恢复：使用有界恢复定时器；
  - 回答捕获：仅在等待生成结果期间挂载短生命周期的 pending-response 观察器。
- **明确清理归属**：每个定时器、轮询、`MutationObserver`、事件监听与被补丁的浏览器 API 都必须有明确拥有者，并在 `destroy()` 中彻底回收。
- **扩展上下文失效为终态**：扩展 API 丢失或显式触发 context invalidation 均视为当前页面运行时的终态——必须立即销毁 UI、监听器、定时器与页面标记，且忽略已销毁运行时滞后返回的异步结果。

## 5. 引用标记生命周期

- **首次渲染基于实时选区**：新建引用标记时应尽可能直接使用用户的实时 `Selection`/`Range` 渲染，不要推迟到锚点恢复阶段。
- **草稿线程（Draft Thread）**：尚未发送任何问题的新打开追问属于草稿线程：
  - 立即渲染草稿标记，并与正式标记保持视觉一致；
  - 用户未发送即关闭或放弃面板时，立即移除草稿标记；
  - 发送第一条问题后，将草稿标记晋升为正式持久化标记。
- **非侵入式高亮优先与优雅降级**：在支持 CSS Custom Highlight API（`CSS.highlights` + `Highlight`）的 Chrome/Edge 环境中，普通正文、行内代码以及公式表面（包含 DeepSeek 完整公式选区）优先通过 `CGQAQuoteHighlights` 以只读 `Range` 渲染四层高亮（`cgqa-quote` / `cgqa-quote-overlap` / `cgqa-quote-draft` / `cgqa-quote-active`），并将 `提问 N` 芯片挂载于 `document.body` 顶层 `.cgqa-highlight-chip-layer`，严禁拆分宿主正文文本节点或向正文内插入包裹 `<span>`。代码块与表格继续沿用块级引用栏；不支持 `CSS.highlights` 的环境自动优雅降级回传统 DOM 包装（且 DeepSeek 公式保持安全无侵入策略）。
- **标记与芯片解耦**：非侵入模式下芯片位于独立悬浮层；降级 DOM 模式下行内引用芯片必须是 `.cgqa-quote-mark` 之后的**兄弟节点**，严禁作为子节点嵌套在其内部——文本标记只负责高亮样式，芯片只负责按钮样式。
- **保守增量恢复**：常规 DOM 变化恢复只应补全缺失的持久化标记；避免每次变化都清空并重绘全部标记，以免把完好的实时标记降级为脆弱的锚点恢复。
- **允许全量清空的时机**：仅限初始化、会话切换、运行时销毁或显式删除操作；清理时须同步移除全部 `Range`、`CSS.highlights` 注册项、`.cgqa-highlight-chip-layer` 及滚动/缩放监听。

## 6. 捕获与渲染规则

### 6.1 助手回复边界与思考过滤

- **过滤瞬态状态文案**：助手捕获必须忽略 `正在思考`、`思考中`、`Thinking` 及类似单行状态标签。
- **捕获完整最终回答**：须包含首个 Markdown 容器之外的正文、结构化卡片与表格；按显式思考/推理边界切分，不得仅因存在渲染包装层就丢弃回复片段。等待捕获时必须观察当前回复边界，确保后续追加的兄弟区域可被感知。
- **防止插件内容泄漏**：插件注入的标记、芯片、按钮、控件以及主对话中的隐藏提示/追踪 token（如 `CGQA_PROMPT:`）严禁泄漏到捕获文本或消毒后的 HTML 中。

### 6.2 富内容归一化与消毒

- **显式白名单**：侧栏渲染 Markdown 派生的助手回复时保留安全 HTML 结构，并在 `src/sanitize.js` 中显式维护标签/属性白名单。
- **便携语义契约**：Provider 驱动须在消毒前将宿主富内容归一化为便携语义 HTML 与显式 `cgqa-rich-*` 类名集合（`cgqa-rich-card`、`cgqa-rich-row`、`cgqa-rich-grid`、`cgqa-rich-list`、`cgqa-rich-title`、`cgqa-rich-text`、`cgqa-rich-media`、`cgqa-rich-placeholder`、`cgqa-rich-math`、`cgqa-rich-citation`、`cgqa-rich-widget*`）。保留普通折叠块（`details`/`summary`）、内容卡片、图片与原生 MathML，区分真实推理/控制区与普通交互内容；严禁透传宿主 class、内联 style、脚本或 SVG 外部引用。
- **交互式演示组件（`learning_block`）**：ChatGPT 的 `[data-client-defined-widget='learning_block']` / `[data-learning-block='true']`（如排序过程演示等动态可视化）在消毒前须先经离屏布局测量（支持 `.cgqa-main-turn-hidden` 隐藏回合）与 CSS Color 4 颜色归一转为便携矢量 `<svg>` 卡片（`.cgqa-rich-widget`，保留说明文字、控制状态摘要与无文本节点的声明式控件描述 `.cgqa-rich-widget-controls`/`.cgqa-rich-widget-control`/`.cgqa-rich-widget-option`，排除共享/反馈/测量/无障碍辅助节点；严禁向消毒白名单开放 `<input>`/`<button>`）。悬浮窗与浏览器侧边栏统一由 `CGQASidebar` 在卡片底部将声明式描述升级为真实可交互控件（滑块/数值步进、分段单选、双列操作按钮，复制正文时自动排除；离线管理页保持静态状态胶囊），并通过 `interactWidget` / `widgetUpdate` 双向桥接遥控主页面实时 React 组件（滑块支持受控输入框 → Radix 键盘 → `setPointerCapture` 保护指针轨道三段式驱动，`Play` 播放态启动有界帧同步流并在暂停/结束/切线程/关面板/销毁时自动暂停宿主并释放离屏测量租约），同时保留顶栏「交互演示」纯 CSS 聚光灯大屏展开模式（禁止跨容器移动 React 节点）。
- **网页引用芯片**：在通用卡片与媒体提取之前，先将宿主原生网页引用归一化为内联来源芯片（`cgqa-rich-citation`），保留来源名称与计数，且仅采纳引用本身或其显式关联来源浮层中的真实 HTTP(S) 链接。
- **代码块归一**：在剥离宿主样式前先解析 Provider 代码块，将原生代码与编辑器渲染代码统一归一为 `pre > code`，完整保留逻辑行、缩进、空行与 Tab，并排除头部栏、行号槽与操作按钮。仅当原生代码工具栏紧邻且唯一对应单个代码载荷时，才允许借其识别未识别的代码外壳，严禁吞并周围正文或相邻编辑器。捕获与块级引用栏必须共用同一代码块边界，同时锚点偏移继续留在原始 DOM 文本坐标系中；普通行内代码必须保持行内形态。

### 6.3 媒体、纯图生成与身份绑定

- **纯媒体回答与变更检测**：纯媒体回复须同时提供可读描述与可渲染快照；流式活跃度与稳定窗口判断必须同时对比 HTML 与纯文本；流式检查点与中断回复须保留消毒后的富 HTML。
- **图像生成信号与快照固化**：当前助手回复中的图像生成停止控件与显式生图状态属于正向生成信号（上传/语音控件与普通正文文案不属于）。已加载的临时对象 URL（`blob:`）与内嵌 SVG 图像在消毒/持久化前必须转为便携栅格像素快照，不得私自拉取私有图像接口，也不得放宽消毒器的 URL 安全策略。
- **纯图消息身份推断**：当缺少常规助手标记时，原生生图控件（如 `已生成图像 1`）可在其自身消息单元内标识一条纯图助手消息；一旦存在用户气泡或冲突角色立即取消该推断，任意普通图片绝不授予助手身份。
- **持久身份与虚拟化兼容**：在主对话条目上持久化已确认的原生 prompt/reply 身份标识。主对话 prompt 被虚拟化后，刷新操作可依赖稳定的 message/turn 身份继续定位，但严禁持久化全局数组下标作为身份。实时等待捕获仅可在观测到对应原生 prompt 之后、且中间无穿插用户消息的有界扫描范围内，关联唯一出现的助手回复。历史遗留的无绑定生图失败记录，刷新时必须通过显式预览选择界面由用户确认来源后再保存替换回复。

### 6.4 生成态判定、超时与清理

- **正向生成信号优先**：只要 Provider 报告正向生成信号，即使文本长时间停顿也不得自动判定完成；结束前须重新读取最新候选内容，若发生变化则重置稳定观察窗口。
- **基于非活跃度超时**：响应超时衡量的是“既无可用候选又无正向生成信号”的无活动时长，而非整条回答的总耗时。
- **提交确认与统一收尾**：提交确认（submission acknowledgement）一旦成立即锁存；完成、手动停止与失败必须共用同一条由 tracker 持有的清理路径，且滞后的异步回调绝不得干扰替换后的新运行时。

## 7. UI 规范

- **内联图标**：所有插件图标均使用内联 SVG，不依赖外部图标 CDN。
- **主题变量驱动**：焦点、悬停、激活与强调态统一使用 `src/theme.css` 的主题变量；避免浏览器默认蓝色 focus 轮廓与零散硬编码强调色。
- **原生融合且行为隔离**：悬浮追问面板与附着式追问按钮在视觉上应贴近宿主页面（尤其是 ChatGPT），但事件与状态必须与宿主自身控件完全隔离。

## 8. 测试与诊断工具（`tools/`）

### 8.1 自动化回归脚本（仅开发期使用）

`tools/` 下包含 6 个基于 Node + 外部 Playwright 的浏览器受控回归测试（不向扩展增加依赖），支持以下环境变量：

- `CGQA_PLAYWRIGHT_MODULE`：已有 Playwright 模块路径（默认 `"playwright"`）。
- `CGQA_BROWSER_PATH`：可选的本机 Chromium/Chrome/Edge 可执行文件路径（未设置时使用 Playwright 默认浏览器）。

```powershell
# PowerShell 运行示例（按需设置环境变量）
$env:CGQA_PLAYWRIGHT_MODULE = "<path-to-playwright>"
$env:CGQA_BROWSER_PATH = "<optional-path-to-chromium.exe>"

node tools/chatgpt-dom-regression.cjs
node tools/chatgpt-code-block-regression.cjs
node tools/chatgpt-rich-capture-regression.cjs
node tools/rich-rendering-regression.cjs
node tools/quote-highlights-regression.cjs
node tools/sidepanel-regression.cjs
```

| 脚本 | 验证重点 |
| --- | --- |
| `tools/chatgpt-dom-regression.cjs` | ChatGPT 新/旧消息边界、DIL/`MarkdownRoot-*` 选区与正文解析、隐藏旧工作区排除、选区工具栏附着、非侵入式高亮运行时生命周期、图片/流式/刷新/上下文失效等核心回归。 |
| `tools/chatgpt-code-block-regression.cjs` | 原生 `pre`、块级 `code`、CodeMirror/DIL 行容器、带工具栏的未识别外壳代码块捕获与空行/缩进/Tab 保留及块级引用栏边界。 |
| `tools/chatgpt-rich-capture-regression.cjs` | 普通 `details/summary` 与显式思考边界区分、可点击内容卡片、网页引用芯片、ChatGPT `learning_block` 交互演示矢量捕获/控件提取/三段式滑块遥控驱动与聚光灯交互、纯媒体/SVG/Canvas/MathML 捕获及控件排除。 |
| `tools/rich-rendering-regression.cjs` | `src/sanitize.js` 白名单消毒、恶意脚本/危险协议/SVG 外部引用拦截、流式 Markdown 渲染以及侧栏与管理页富内容排版。 |
| `tools/quote-highlights-regression.cjs` | ChatGPT DIL / Gemini / DeepSeek（含完整公式只读高亮）零 DOM 侵入高亮、5 套主题浅/深色 `::highlight(...)` 对比度与重叠分层、点击命中与拖拽/多击防误触、滚动裁剪清理及 `CSS.highlights` 缺失时的优雅降级。 |
| `tools/sidepanel-regression.cjs` | 弹窗与悬浮球快捷设置面板模式切换持久化、同步用户手势 `chrome.sidePanel.open({ tabId })` 及失败降级、嵌入式 `sidepanel.html` 全流程（草稿/隐藏提问/流式富内容/停止/刷新/重生成/回复风格/删除/拒绝发送草稿保留/深色同步/主输入框保持可见并在生成时启用遮罩）、多标签页严格隔离与非支持/禁用页面空态，以及关闭侧边栏释放草稿与滚动锁。 |

### 8.2 只读 DevTools 诊断探针

以下脚本直接粘贴至目标 AI 页面的浏览器 DevTools Console 执行；均为只读诊断，不发网络请求、不写存储，且不打印聊天正文或会话 ID：

- `tools/chatgpt-selection-probe.js`：采集 ChatGPT 划选节点的祖先链元数据与选择器命中情况（60 秒自动结束，可调用 `window.CGQAChatGPTSelectionProbe.stop()` 提前停止）。
- `tools/chatgpt-image-probe.js`：采集 ChatGPT 大尺寸图像节点祖先结构、数据源类型（`blob`/`data`/`URL`）及隐藏提示气泡数量。
- `tools/scroll-container-probe.js`：实时定位 AI 网页的实际滚动容器（调用 `window.CGQAScrollProbe.stop()` 停止）。
- `tools/chatgpt-selection-repair-plan.md`：ChatGPT DIL 渲染器划选修复的实测 DOM 证据与排查记录。

## 9. 回归验证清单

提交涉及划选、标记渲染、发送、捕获、富内容消毒或面板交互的改动前，须通过上述自动化回归脚本或手工测试核对对应分组：

### 9.1 选区、消息边界与标记生命周期

- 划选普通正文并点击 `提问`，文本高亮与行内 `提问 N` 芯片立即出现；在无原生选区工具栏的文档/卡片类助手输出中划选时，悬浮 `提问` 按钮正常显示。
- 当旧版 `data-message-author-role` 消失、正文类名变化或 `section`/`article` 结构共存时，ChatGPT 的选区、捕获与锚点恢复对助手正文保持一致；兜底解析排除思考/状态文本与控件，同时保留段落、代码与表格结构。
- ChatGPT 正确区分“未识别的回复边界”与“真正的跨回复选区”；旧角色属性缺失时可用已知说话人/视觉角色标记识别回合，共享布局容器绝不得合并用户与助手消息或不同助手回复。
- 新版 `MarkdownRoot-*` / `DilResponseRoot-*` 使用稳定前缀匹配，同一 Markdown 正文内的多个渲染片段保持为同一可选/可捕获正文；通用 Markdown 样式本身不授予助手身份。
- 新版消息单元在完全缺失旧角色与 `data-testid` 属性时可正常工作：通过当前语义标记识别助手与用户正文，在 selection ID 到达前后保持消息身份连续，并用同一消息边界完成引用恢复；prompt-token 匹配可读用户气泡文本，而助手捕获必须排除用户气泡。
- 宿主保留的隐藏旧工作区不得提供消息、锚点匹配、输入框、滚动容器或生成控件；当前活跃工作区中被插件隐藏的回复仍可捕获，主页面输入框在打开悬浮窗或侧边栏时始终保持可见（仅在插件追问生成期间由共享输入遮罩锁定防误输入）。
- 已连接但透明、被裁剪、离屏或不可交互的 ChatGPT 原生选区工具栏不得抑制悬浮按钮；选区清理须取消有界附着重试并撤回对工具栏的样式修改。
- 未发送即关闭草稿面板时草稿标记消失；发送首条问题后草稿标记保留、晋升为正式标记并更新芯片计数；刷新页面后持久化标记保守恢复且无重复芯片。
- 划选整行或列表项时，在支持 `CSS.highlights` 的环境中零 DOM 侵入渲染高亮（不拆分文本节点、不向宿主正文插入 `.cgqa-quote-mark`）并通过顶层 `.cgqa-highlight-chip-layer` 渲染可点击且随滚动自动裁剪的 `提问 N` 芯片；重叠选区通过 `cgqa-quote-overlap` 分层高亮并在点击重叠处展示线程选择菜单；在已有高亮内拖拽划选/复制文本或多击不得误打开原线程；行内代码使用非侵入高亮，代码块/表格保持块级引用栏；DeepSeek 完整公式选区在支持 `CSS.highlights` 时启用只读高亮（不修改 `.katex` DOM）；不支持 `CSS.highlights` 时优雅降级为传统 DOM 包装且芯片位于最外层 `.cgqa-quote-mark` 之后的兄弟节点。
- 5 套主题色在浅色与深色宿主页面（含 `html.dark` 与 `body.dark`）下均为 `::highlight(cgqa-quote*)` 提供可区分且高对比度的高亮配色；草稿放弃、删除线程、会话切换、扩展上下文失效及 `destroy()` 均彻底清空 `CSS.highlights` 注册项与芯片层。
- 删除线程时，对应文本标记与兄弟芯片同步移除，且已隐藏的主对话临时提示词保持隐藏不被暴露。
- Gemini 与 DeepSeek 刷新后从代码块/表格/公式第 0 字符开始的引用可正确恢复，ChatGPT 分段索引偏移时回退扫描同回合其余正文分段；Gemini 多账号路径 `/u/<n>/app/*` 正常激活。

### 9.2 代码块与纯文本图谱

- 从原生 `pre`、块级样式 `code` 及 CodeMirror/DIL 行容器捕获纯文本关系图：流式、终态与历史记录中完整保留换行、空格、空行与 Tab，保持等宽显示并在代码块内横向滚动长行；与正文混排的行内代码不得被误转成代码块；两个相邻编辑器在恢复后各自维持独立内容与引用栏。
- 捕获带有语言标签和原生复制/展开头部栏的未识别外壳中的预格式化行内 `code`：排除头部栏、保留全部图形行，即便中间存在惰性包装节点，引用栏也指向同一外壳；带复制按钮的普通正文与相邻独立代码外壳保持隔离。

### 9.3 富内容、网页引用与纯图片生成

- 使用思考模型时，侧栏不将 `正在思考` 等状态文本捕获为最终答案。
- 捕获包含 Markdown 引言、兄弟结构化卡片、标题、表格、普通 `details`/`summary`、可点击内容卡片、纯 `div`/`span` 兄弟块与结语的复合回答：流式、终态与手动刷新均保留完整终答与安全 HTML，并排除显式推理区及复制/分享控件。
- 捕获段落中的旧版及 DIL 网页引用：在流式、终态与历史记录中保持来源图标、名称与计数内联；有真实链接时新标签打开，未展开且无链接时保留可读标签。
- 捕获无周围文字的纯图片、静态 SVG 与 Canvas：保留安全图片与 SVG 绘图属性，提取可读 Canvas 像素或显式回退占位，通过原生 MathML 渲染 KaTeX 且无重复公式文本；重复消毒与管理页渲染保持结构一致。
- 无正文纯图像生成超过 2 分钟：原生图像停止控件或当前回复生图状态维持捕获存活；完成后面板显示图像且不含编辑/分享浮层；临时对象 URL 固化为可保存快照；同一原生节点替换图像后支持刷新，撤销原 URL 后重开历史仍可正常显示；完成与销毁释放捕获资源。
- 捕获按钮标注为 `已生成图像 1` 且缺少助手正文/selection 标记的纯图搜索消息单元：保留原生消息 ID 与安全像素，绝不误捕用户气泡内的同类图片；提示被虚拟化后仍可刷新保留图像；旧失败记录无已确认回复身份时，刷新展示图片预览且仅在用户选定后保存，Escape、外部点击、拖拽/缩放、面板重建/切换/关闭与销毁须清理选择器监听并拒绝已脱离回调。
- 短富文本流式输出后若仅更新图片或 SVG 属性，即使不再有新文本，最后一次节流更新仍能送达面板；同一线程流式/终态更新保留折叠面板展开状态；面板重建/关闭/销毁须清理延迟渲染定时器。
- ChatGPT `learning_block` 交互演示（冒泡排序、快速排序、归并排序等）：捕获产物包含无文本泄漏的声明式控件描述（滑块/单选/操作按钮），旧版无控件描述或退化 `\text{...}` 卡片打开时自动静默升级；在页内悬浮窗与浏览器侧边栏中可直接拖动滑块、切换单选、点击 `Step`/`Shuffle`/`Play`/`Pause` 原地遥控隐藏或可见主页面回合，且通过零间隙预热离屏测量租约（4 秒空闲释放）、单飞最新优先队列、缓存有效滑块驱动策略与延迟全量消毒保证拖动顺滑不丢帧、不重建滑块 DOM、不闪回侧边栏列表且复制正文不混入按钮文案；`Play` 播放支持原生 `MutationObserver` 高频采样并在宿主于隐藏/失焦标签页拒播或停滞时无缝切入步进自动播放（按钮切为 `Pause`），关闭侧边栏/悬浮窗、切换线程或销毁运行时须自动暂停宿主演示并释放 `.cgqa-offscreen-measure-host`；点击顶栏「交互演示」走零全页重绘的快速回合定位，仅解除真正束缚 `position: fixed` 的 `contain`/`content-visibility`/`clip-path`/`transform`/`translate`/`rotate`/`scale`/`will-change` 祖先属性（严禁向 `.thread-scroll-container` 注入 `overflow: visible` 导致 `scrollTop` 归零与虚拟列表卸载），采用 `100vw×100vh` `::before` 轻量化遮罩替代超大 `100vmax` 阴影并在宿主虚拟列表卸载节点时自动关闭清理；离线管理页不渲染失效按钮并保留状态摘要胶囊。

### 9.4 生成控制、超时、刷新与上下文失效

- 活跃生成超过 2 分钟（含无正文停顿）可正常完成全部捕获；真正空闲或无响应时超时退出并释放资源；已确认提交的 prompt 被虚拟化移除后不得误报新提交失败；销毁期间的停止或保存不得影响替换后的新捕获。
- 在面板打开且捕获进行中使扩展上下文失效：缺少存储 API 与显式失效均静默清理且不产生浏览器报错，滞后的设置回调不干扰新运行时。
- Provider 仍报告生成中但正文停顿超过 6 秒后再追加新区域时，面板维持生成态、捕获新增区域，并在生成结束且内容稳定后落盘保存；手动停止仍保存部分回答并释放定时器与观察器。
- 发送追问时可自动滚动到底部一次，但流式输出期间不得持续强行下拉，允许用户自由滚动查看上方内容。
- 生成期间发送按钮显示方形停止图标，内容溢出时生成中显示省略圆点、完成后显示向下箭头；点击方形停止按钮可中止宿主回复并保存部分回答，不遗留生成中状态。
- 点击助手回复的环形箭头重新抓取当前页面对应回复（按保存正文反查兜底时严禁劫持并隐藏前一条为普通用户消息的正常主对话回复）；点击星形按钮基于前一条用户问题重新生成指定消息（非末条重生成不得覆盖或错绑至末条消息）。
- 空白新会话页（`/app`、`/c`、`/g/<slug>`）首次隐藏提问后宿主分配会话 ID 时，原地晋升会话 ID 并迁移存储记录，不中止捕获也不关闭面板。
- 视口滚动容器回退（`document.scrollingElement`/`<html>`）、提交时的合成点击、操作悬浮球/浮层/遮罩以及后台标签页恢复均不得破坏滚动锁；回复完成后若面板仍打开继续维持滚动锁定。
- 三端停止按钮检测排除所有插件 UI（含 `.cgqa-dock-menu`）与非生成控件，单次点击停止并过滤 `正在思考` 瞬态文案；思考控件与原生生成控件使用独立隐藏类互不覆盖；输入遮罩遵守 `[hidden]` 且离屏隐藏。
- 插件发送到主对话的临时提问与回复默认采用 CSS 隐藏（`cgqa:settings:v1` 中 `showPluginMainChatMessages` 默认 `false`；用户可通过弹窗「页面显示」、悬浮球右键快捷设置或浏览器侧边栏顶栏眼睛图标一键开启「在主页面显示插件提问」以即时查看原生页面结果，开启期间滚动/整理/新发送均不重藏，关闭后即时重新隐藏并跨弹窗/侧边栏/标签页实时同步）；隐藏时同时写入 `.cgqa-main-turn-hidden` 与 `data-cgqa-hidden-turn="true"`（抵御 React `className` 覆写）而非自动移除 DOM，且在慢网延迟加载、虚拟列表快速滚动重挂载（通过绑定于有界滚动容器的 650ms 短生命周期滚动观察器在浏览器绘制前微任务立即隐藏，空闲自动断开，零常驻观察器）、逆序向上滚动单侧回复挂载（会话级隐藏签名记忆）、宿主「显示更多 ∨」折叠截断 `<tracking_token>`、标签页切回及已删除/无追踪记录的历史插件回合下仍能稳定隐藏（同时联动隐藏 ChatGPT `codex-web` 同回合或紧邻平铺兄弟的 `思考了 Xs`、纯图标操作栏、日期分隔行与单回合外层 flex 包装 `[data-cgqa-hidden-turn-shell="true"]`——测量/聚光灯期间经 `:has(...)` 自动切换为 `display: contents` 不阻塞离屏测量，并通过 `[data-cgqa-hidden-track-trim]` 自动裁剪 `talvt` 虚拟列表轨道因隐藏槽位下限与 `margin-top` 累加造成的底部幽灵留白，在会话中部存在未挂载回合时自动退让以保留完整滚动高度；绝不误藏普通正文中提及 `CGQA_PROMPT:` 或单句说明的正常消息，普通无插件会话走零扫描快路径，且 `destroy()` / `syncHiddenMainTurns([])` 干净恢复）；关闭面板、切换线程、发送后续追问或刷新页面/更新扩展后，点击任意历史回复的「重新获取」仍可用最新解析逻辑重新抓取；若当前页面 DOM 中确实未找到对应原生回复，须明确提示未找到原始回复而非误导为无更新内容。
- 捕获结果不得包含插件芯片、隐藏提示词或追踪 token。

### 9.5 悬浮面板、引用预览与悬浮球浮层

- 引用或快捷提问面板以默认尺寸打开，拖动四边与四角可缩放、拖动顶栏可移动，最小尺寸与视口边界确保控件始终可用；缩放后在发送、流式、刷新与完成期间保持当前尺寸，关闭重开或切换线程恢复默认尺寸，缩小浏览器视口时面板保持在可视区内。
- 拖拽或缩放中途关闭、重建或销毁面板时，指针捕获与交互监听器完全释放，不影响新面板。
- 引用预览位于消息滚动区首项并随回复滚动；长引用默认折叠两行，展开/收起状态在同一线程更新中保留，重开或切换线程重置；顶栏 `查看引用` 按钮打开完整引用预览且不改变当前滚动位置，外部点击、Escape、切换/关闭面板与销毁须清理临时监听，缩放时浮层保持在面板内；快捷提问面板不展示引用控件。
- 浅色与深色模式下悬浮面板背景均须不透明，避免底层网页正文透出。
- 点击悬浮球仅展示当前会话的引用线程与隐藏提问（不创建草稿），点击条目可切换/打开对应面板，右键快捷设置可发起隐藏提问；列表正确显示空态/加载态、当前草稿/生成态，以及以首条问题为预览的已保存隐藏提问；删除与会话切换不遗留陈旧条目。
- 悬浮球列表与快捷设置共用同一浮层生命周期：切换点击、外部点击、Escape、拖拽、缩放、会话切换与销毁均须关闭浮层并清理监听与指针捕获。

### 9.6 存储索引、管理页与全局设置

- 保存或删除线程时同步更新管理页依赖的存储会话索引（`cgqa:index:v3`）；存储写操作串行化，避免并发设置丢更新与流式保存复活已删线程；管理页在空索引时不得重复写入触发死循环，快速切换会话具备异步过期校验。
- 管理页仅读取结构化存储数据，不得通过扫描宿主网页 DOM 重建提问历史。
- 切换侧栏回复风格全局持久化，仅作用于后续生成的提示词，不改动已有线程历史。

### 9.7 浏览器原生侧边栏模式（`sidePanel`）与多标签隔离

- 弹窗（`popup.html`）与悬浮球右键快捷设置均提供「面板模式」切换项（`页内悬浮窗` / `浏览器侧边栏`），持久化到 `cgqa:settings:v1`（默认 `floating` 保持向后兼容）。
- 侧边栏模式下，划选提问、点击高亮/芯片、悬浮球快捷设置或弹窗切换均在同步用户手势内触发 `chrome.sidePanel.open({ tabId })`；若浏览器拒绝自动打开，须优雅回退到页内悬浮窗并给出提示，不阻塞用户。
- 浏览器侧边栏复用 `CGQASidebar` 嵌入式模式、`src/theme.css`、`src/styles.css` 与 `src/sanitize.js`，完整支持线程列表、新建草稿、隐藏提问、流式增量富内容/代码块/网页引用渲染、停止生成、重新获取（含图片预览选择）、重新生成、删除线程、回复风格切换、宿主深浅色同步，以及发送被主对话忙碌拒绝时恢复输入框并保留用户已输入草稿。
- 多标签页按 `tabId` 严格隔离，切换标签页时丢弃旧标签页滞后事件，原标签页释放页面滚动锁；切换到非支持站点、非会话路由或已关闭站点时展示清晰空态引导且无任何控制台报错；打开或关闭侧边栏时主页面输入框始终保持可见，关闭侧边栏通过 `SIDEPANEL_CLOSING` 立即同步丢弃未发送草稿并释放页面滚动锁。
- 侧边栏长连接支持保活心跳（`SIDEPANEL_PING`/`SIDEPANEL_PONG`）、`bridge-disconnected` 2 秒重连宽限窗口与 `SIDEPANEL_ATTACH`（`resumeThreadId`）无缝恢复：MV3 Service Worker 休眠重启、长连接 5 分钟超限断开或 `rebind` 时，侧边栏不得闪回提问列表页、不得清空已输入草稿，也不得提前关闭当前活跃线程；若真实断连超过宽限期无重连，须自动回收草稿与页面滚动锁。

### 9.8 长会话性能与增量同步

- 在三站验证批量恢复引用。一次恢复共享当轮 DOM 索引，已有标记与芯片不重复创建或改写，正文局部替换、芯片丢失时只修复受影响项。滚动与面板更新合并布局，销毁时取消待执行帧。
- 用含 100 条消息的会话验证等待首字、流式输出、完成与手动刷新。已确认回复只提取对应节点，普通回复不测量其他回合的演示。多个可用候选暂不绑定，节点复用、旧工作区仍连接、原生提问被卸载或稍后获得消息 ID 时须重新校验身份并能正常完成。
- ChatGPT 滚动时在绘制前隐藏新挂载的插件问答及相邻控件，复用为普通消息的节点和包装层恢复可见。轨道测量每帧合并，空闲、切换显示设置和销毁时清理。重复同步停止按钮不读普通按钮样式、不改写未变化的隐藏状态。
- 浮窗与侧边栏连续输出时保留输入框、历史消息、折叠与滚动状态。侧边栏不随每段输出重复传完整会话，主题与列表仍可独立更新。断线丢失发送确认后，重连只清除已接受的输入，拒绝发送保留草稿，旧线程/消息的延迟更新不得覆盖当前内容。
- 同一路由点击和回车不重复读取设置。慢存储下先显示发送状态，首次保存完成才向宿主提交，等待保存时停止不得补发。流式检查点不堆积、不重复改写无变化的索引，完成、删除和重新生成后拒绝旧检查点。管理页按变更键刷新列表与当前详情并复用未变化卡片。
- 交互演示验证连续播放、无变化时降低采样频率、再次变化时恢复更新，以及停止、切换线程和关闭面板时取消采样并释放租约。计时只记录耗时与计数，禁止输出用户聊天正文。
