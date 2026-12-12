(function () {
  "use strict";

  const MARK_SELECTOR = ".cgqa-quote-mark";
  const CHIP_SELECTOR = ".cgqa-quote-chip";
  const HIDDEN_TURN_CLASS = "cgqa-main-turn-hidden";
  const HIDDEN_TURN_ATTR = "data-cgqa-hidden-turn";
  const HIDDEN_TURN_SELECTOR = `.${HIDDEN_TURN_CLASS}, [${HIDDEN_TURN_ATTR}='true']`;
  const HIDDEN_COMPOSER_CLASS = "cgqa-composer-hidden";
  const HIDDEN_NATIVE_CONTROL_CLASS = "cgqa-native-control-hidden";
  const HIDDEN_THOUGHT_CONTROL_CLASS = "cgqa-thought-control-hidden";
  const HIDDEN_THOUGHT_CONTROL_ATTR = "data-cgqa-hidden-thought-control";
  const HIDDEN_TURN_CHROME_ATTR = "data-cgqa-hidden-turn-chrome";
  const HIDDEN_TURN_SHELL_ATTR = "data-cgqa-hidden-turn-shell";
  const HIDDEN_TRACK_TRIM_ATTR = "data-cgqa-hidden-track-trim";
  const HIDDEN_CHROME_SELECTOR = `[${HIDDEN_THOUGHT_CONTROL_ATTR}='true'], [${HIDDEN_TURN_CHROME_ATTR}='true']`;
  const HIDDEN_DECORATION_SELECTOR = `${HIDDEN_CHROME_SELECTOR}, [${HIDDEN_TURN_SHELL_ATTR}='true'], [${HIDDEN_TRACK_TRIM_ATTR}]`;
  const PLUGIN_PROMPT_TAGGED_TOKEN_RE = /<tracking_token>\s*(CGQA_PROMPT:[\w:-]+)\s*<\/tracking_token>/i;
  const PLUGIN_PROMPT_QUOTE_ENVELOPE_RE = /(?:^|\n)\s*围绕\s*提问\s*(\d+)\s*的批注提问[\s\S]{0,120}这是插件生成的临时批注追问/;
  const PLUGIN_PROMPT_QUICK_ENVELOPE_RE = /(?:^|\n)\s*隐藏提问\s*(\d+)[\s\S]{0,120}这是插件生成的临时隐藏提问/;
  const PLUGIN_PROMPT_PREAMBLE_RE = /(?:围绕\s*提问\s*\d+\s*的批注提问|隐藏提问\s*\d+|这是插件生成的临时(?:批注追问|隐藏提问))/;
  const ASSISTANT_ACTION_CONTROL_RE = /^(?:copy|copied|good response|bad response|like|dislike|upvote|downvote|thumbs? (?:up|down)|read aloud|listen|speak|voice|share|regenerate|try again|retry|switch model|more(?: actions)?|branch|edit|feedback|report|复制|已复制|赞|踩|满意|不满意|好评|差评|良好(?:的)?回复|不佳(?:的)?回复|不好(?:的)?回复|有帮助|没有帮助|朗读|播放|停止朗读|听取|语音|共享|分享|重新生成|重试|切换模型|更多(?:操作|选项)?|分支|反馈|举报)$/i;
  const ATTACHED_SELECTION_BUTTON_CLASS = "cgqa-selection-attached-button";
  const ATTACHED_SELECTION_GROUP_CLASS = "cgqa-selection-button-group";
  const OFFICIAL_SELECTION_ATTACH_TIMEOUT_MS = 900;
  const PLUGIN_UI_SELECTOR = ".cgqa-root, .cgqa-quick-ask-dock, .cgqa-dock-menu, .cgqa-selection-menu, .cgqa-provider-input-blocker, .cgqa-highlight-chip-layer, .cgqa-toast, .cgqa-widget-spotlight-bar";
  const CONVERSATION_TURN_SELECTOR = "[data-testid^='conversation-turn-']";
  const TURN_ROLE_SELECTOR = "[data-turn='assistant'], [data-turn='user']";
  const MESSAGE_ROLE_SELECTOR = "[data-message-author-role='assistant'], [data-message-author-role='user']";
  const VISUAL_ROLE_SELECTOR = ".agent-turn, .user-turn";
  const MESSAGE_UNIT_SELECTOR = "[data-chatgpt-search-message-ids]";
  const ASSISTANT_BODY_SELECTOR = "[data-markdown-text-style='assistant-message']";
  const SELECTION_MESSAGE_SELECTOR = "[data-chatgpt-selection-message-id]";
  const USER_BUBBLE_SELECTOR = "[data-user-message-bubble]";
  const GENERATED_IMAGE_CONTROL_SELECTOR = "[aria-label^='已生成图像'], [aria-label^='已生成图片'], [aria-label^='已生成的图像'], [aria-label^='Generated image' i]";
  const MODERN_ROLE_SELECTOR = `${ASSISTANT_BODY_SELECTOR}, ${SELECTION_MESSAGE_SELECTOR}, ${USER_BUBBLE_SELECTOR}`;
  const HIDDEN_UI_SELECTOR = "[aria-hidden='true']:not(.katex):not(.katex-html):not(.katex-mathml):not(math)";
  const MARKDOWN_ROOT_SELECTOR = "[class*='MarkdownRoot-']";
  const DIL_RESPONSE_ROOT_SELECTOR = "[data-dil-response], [class*='DilResponseRoot-']";
  const ROLE_BOUNDARY_SELECTOR = `${TURN_ROLE_SELECTOR}, ${MESSAGE_ROLE_SELECTOR}, ${VISUAL_ROLE_SELECTOR}, ${MODERN_ROLE_SELECTOR}`;
  const BODY_BLOCK_SELECTOR = "p, h1, h2, h3, h4, h5, h6, ul, ol, pre, table, blockquote";
  const CODE_BLOCK_SHELL_SELECTOR = "pre, .cm-editor, .cm-content, [data-d-component='code-block'], [data-d-component='codeblock'], [data-testid='code-block'], [class^='CodeBlock-'], [class*=' CodeBlock-']";
  const CODE_BLOCK_PAYLOAD_SELECTOR = ".cm-content, code, [data-d-component='code-content']";
  const CODE_BLOCK_CANDIDATE_SELECTOR = `${CODE_BLOCK_SHELL_SELECTOR}, code, [data-d-component='code']`;
  const MEDIA_SELECTOR = "img, svg, canvas";
  const WEB_CITATION_SELECTOR = "[data-testid='webpage-citation-pill'], a[data-testid='chatgpt-citation']";
  const CITATION_TRIGGER_SELECTOR = "[data-d-component='popover-trigger']";
  const CITATION_BADGE_SELECTOR = "[data-d-component='badge']";
  const CITATION_POPOVER_SELECTOR = "[data-d-component='popover-content'], [role='tooltip'], [role='dialog'], [popover]";
  const CITATION_POPOVER_WRAPPER_SELECTOR = `${CITATION_POPOVER_SELECTOR}, [data-radix-popper-content-wrapper], [data-side], [data-state='open']`;
  const CITATION_PROBE_HOST_CLASS = "cgqa-citation-probe-host";
  const CITATION_PROBING_CLASS = "cgqa-citation-probing";
  const OFFSCREEN_MEASURE_HOST_CLASS = "cgqa-offscreen-measure-host";
  const OFFSCREEN_MEASURE_WIDGET_CLASS = "cgqa-offscreen-measure-widget";
  const LEARNING_BLOCK_HOST_SELECTOR = "[data-client-defined-widget='learning_block']";
  const LEARNING_BLOCK_EXPLICIT_SELECTOR = [
    LEARNING_BLOCK_HOST_SELECTOR,
    "[data-learning-block]:not([data-learning-block='false'])",
    "[data-conversation-component='learning']",
    "[data-conversation-learning-type]"
  ].join(", ");
  const LEARNING_BLOCK_STRUCTURAL_MARKER_SELECTOR = [
    ".learning-block-wide-playback",
    "[data-learning-block-wide-width]",
    "[data-sort-bar-visualization]"
  ].join(", ");
  const LEARNING_BLOCK_WIDGET_SELECTOR = LEARNING_BLOCK_EXPLICIT_SELECTOR;
  const WIDGET_SPOTLIGHT_TARGET_CLASS = "cgqa-widget-spotlight-target";
  const WIDGET_SPOTLIGHT_TURN_CLASS = "cgqa-widget-spotlight-turn";
  const WIDGET_SPOTLIGHT_ELEVATED_CLASS = "cgqa-widget-spotlight-elevated";
  const WIDGET_SPOTLIGHT_REL_CLASS = "cgqa-widget-spotlight-rel";
  const WIDGET_SPOTLIGHT_UNCONTAIN_CLASS = "cgqa-widget-spotlight-uncontain";
  const WIDGET_SPOTLIGHT_UNTRANSFORM_CLASS = "cgqa-widget-spotlight-untransform";
  const WIDGET_SPOTLIGHT_OPEN_CLASS = "cgqa-widget-spotlight-open";
  const WIDGET_SPOTLIGHT_BAR_CLASS = "cgqa-widget-spotlight-bar";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const MAX_WIDGET_SVG_SHAPES = 800;
  const LEARNING_BLOCK_LABELS = {
    BUBBLE_SORT: "冒泡排序",
    QUICKSORT: "快速排序",
    QUICK_SORT: "快速排序",
    MERGE_SORT: "归并排序",
    INSERTION_SORT: "插入排序",
    SELECTION_SORT: "选择排序",
    HEAP_SORT: "堆排序",
    SHELL_SORT: "希尔排序",
    COUNTING_SORT: "计数排序",
    RADIX_SORT: "基数排序",
    BUCKET_SORT: "桶排序",
    TIMSORT: "Timsort 排序",
    BINARY_SEARCH: "二分查找",
    BFS: "广度优先搜索",
    DFS: "深度优先搜索",
    DIJKSTRA: "Dijkstra 算法",
    TOPOLOGICAL_SORT: "拓扑排序",
    A_STAR: "A* 搜索"
  };
  const PROSE_INLINE_HOST_SELECTOR = "p, li, dd, dt, td, th, blockquote, h1, h2, h3, h4, h5, h6, [data-d-component='text']";
  const CITATION_FORBIDDEN_DESCENDANT_SELECTOR = "p, h1, h2, h3, h4, h5, h6, ul, ol, pre, table, blockquote, details, figure, canvas, math, .katex, .cm-editor, [data-d-component='code-block'], [data-d-component='codeblock']";
  const EXPLICIT_CITATION_SELECTOR = `${WEB_CITATION_SELECTOR}, [data-testid*='citation' i], [data-d-component*='citation' i]`;
  const CITATION_CANDIDATE_SELECTOR = [
    EXPLICIT_CITATION_SELECTOR,
    CITATION_TRIGGER_SELECTOR,
    CITATION_BADGE_SELECTOR,
    "[data-d-inline]",
    "a[href]",
    "button",
    "[role='button']",
    "[aria-haspopup]",
    "[aria-controls]",
    "[aria-describedby]",
    "[popovertarget]",
    "[data-state]",
    "span[data-d-component='box']",
    "p span, p div, li span, li div, td span, td div, th span, th div, dd span, dd div, blockquote span, blockquote div, [data-d-component='text'] span, [data-d-component='text'] div, div span"
  ].join(", ");
  const INLINE_PHRASING_SELECTOR = "span, a, em, strong, b, i, small, sub, sup, code, label, mark";
  const imageSnapshots = new WeakMap();
  const learningBlockSnapshots = new WeakMap();
  const hydratedLearningBlocks = new WeakSet();
  const offscreenMeasureHostLeases = new WeakMap();
  const hiddenTurnChromeNodes = new WeakMap();
  const rememberedHiddenSignatures = new Set();
  let hiddenTrackFrame = 0;
  const normalizedColorCache = new Map();
  let colorProbeContext = null;
  let activeWidgetSpotlight = null;
  const activeCitationChecks = new Set();
  const THOUGHT_SECTION_SELECTOR = "[data-testid*='thinking' i], [data-testid*='reasoning' i], [data-testid*='thought' i]";
  const STRUCTURED_BODY_SELECTOR = ["text", "title", "box", "row", "grid", "list", "table", "blockquote"]
    .map((component) => `[data-d-component='${component}']`).join(",");
  const RICH_COMPONENT_CLASSES = { box: "card", row: "row", grid: "grid", list: "list", title: "title", text: "text" };
  const BODY_SEED_SELECTOR = `${BODY_BLOCK_SELECTOR}, ${STRUCTURED_BODY_SELECTOR}, ${CODE_BLOCK_SHELL_SELECTOR}, ${LEARNING_BLOCK_WIDGET_SELECTOR}, details, figure, dl, math, .katex, ${MEDIA_SELECTOR}`;
  const USER_TURN_NODE_SELECTOR = "[data-message-author-role='user'], [data-turn='user'], [data-user-message-bubble]";
  const NON_CONTENT_SELECTOR = [
    PLUGIN_UI_SELECTOR, "[role='toolbar']", "[role='menu']",
    "[role='status']", "[role='alert']", "input", "textarea", "select", "script", "style",
    "[hidden]", HIDDEN_UI_SELECTOR,
    ".sr-only:not(.katex-mathml)", THOUGHT_SECTION_SELECTOR,
    "[aria-label='回复操作']", "[aria-label='你的消息操作']",
    "[data-testid*='copy']", "[data-testid*='feedback']", "[data-testid*='share']",
    USER_TURN_NODE_SELECTOR
  ].join(",");
  const ASSISTANT_CONTENT_ROOT_SELECTOR = [
    ASSISTANT_BODY_SELECTOR,
    MARKDOWN_ROOT_SELECTOR,
    DIL_RESPONSE_ROOT_SELECTOR,
    ".markdown.prose",
    ".markdown-new-styling",
    ".markdown",
    ".prose:not(.markdown)",
    "[data-testid*='canvas' i] [data-testid*='content' i]",
    "[data-testid*='artifact' i] [data-testid*='content' i]",
    "[data-testid*='textdoc' i]",
    "[data-testid*='document-content' i]"
  ].join(",");
  const SURFACE_SELECTOR = ".katex, math";
  const COMPLEX_SELECTOR = `${SURFACE_SELECTOR}, table, ${CODE_BLOCK_SHELL_SELECTOR}`;
  const SURFACE_MARK_CLASS = "cgqa-quote-mark-surface";
  const BLOCK_REFERENCE_BAR_CLASS = "cgqa-block-reference-bar";
  const BLOCK_REFERENCE_CHIP_CLASS = "cgqa-block-reference-chip";
  const BLOCK_REFERENCE_MORE_CLASS = "cgqa-block-reference-more";
  const BLOCK_REFERENCE_VISIBLE_LIMIT = 2;
  const TURN_SELECTOR = `${ROLE_BOUNDARY_SELECTOR}, ${CONVERSATION_TURN_SELECTOR}, ${MESSAGE_UNIT_SELECTOR}`;
  const PROMPT_EDITOR_SELECTOR = [
    "form[data-chatgpt-composer] [data-composer-markdown][contenteditable='true'][role='textbox']",
    "#prompt-textarea[contenteditable='true'][role='textbox']",
    "textarea[name='prompt-textarea']"
  ].join(",");
  const inputBlocker = CGQAProviderInputBlocker.create({
    getTarget: () => getComposerContainer(),
    isTargetHidden: (target) => target.classList.contains(HIDDEN_COMPOSER_CLASS)
  });
  function getConversationId() {
    const chatMatch = location.pathname.match(/^\/c\/([^/?#]+)/);
    if (chatMatch) {
      return chatMatch[1];
    }

    const gMatch = location.pathname.match(/^\/g\/(.+)/);
    if (gMatch) {
      return `g/${gMatch[1].replace(/\/$/, "")}`;
    }

    return "new-chat";
  }

  function getTurn(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.TEXT_NODE) {
      return null;
    }
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!element || !isInActivePageBranch(element)) {
      return null;
    }

    const boundary = element.closest(TURN_SELECTOR);
    return boundary ? getTurnContainerForMessageNode(boundary) : null;
  }

  function getAssistantTurn(node) {
    const turn = getTurn(node);
    if (!turn) {
      return null;
    }
    return getTurnRole(turn) === "assistant" ? turn : null;
  }

  function getOwnTurnRole(node) {
    const role = node.getAttribute("data-message-author-role") || node.getAttribute("data-turn");
    if (role === "assistant" || role === "user") {
      return role;
    }
    if (node.matches(USER_BUBBLE_SELECTOR)) {
      return "user";
    }
    if (node.matches(`${ASSISTANT_BODY_SELECTOR}, ${SELECTION_MESSAGE_SELECTOR}`)) {
      return "assistant";
    }
    if (node.classList.contains("agent-turn")) {
      return "assistant";
    }
    if (node.classList.contains("user-turn")) {
      return "user";
    }
    if (node.matches(MESSAGE_UNIT_SELECTOR) && (isGeneratedImageResponse(node) || isLearningBlockResponse(node))) {
      return "assistant";
    }
    if (!node.matches(CONVERSATION_TURN_SELECTOR)) {
      return "";
    }
    const labels = [node.getAttribute("aria-label") || "", ...node.querySelectorAll(":scope > .sr-only, :scope > header .sr-only")]
      .map((label) => typeof label === "string" ? label : label.textContent || "");
    const roles = new Set(labels.map((label) => {
      if (/^\s*(chatgpt|assistant)\s*((said|says|说|说道)\s*)?[:：]?\s*$/i.test(label)) {
        return "assistant";
      }
      return /^\s*(you|你|您)\s*((said|says|说|说道)\s*)?[:：]?\s*$/i.test(label) ? "user" : "";
    }).filter(Boolean));
    if (roles.size === 1) {
      return [...roles][0];
    }
    return roles.size === 0 && isLearningBlockResponse(node) ? "assistant" : "";
  }

  function getTurnRole(turn) {
    if (!turn) {
      return "";
    }
    const explicitRole = getOwnTurnRole(turn);
    if (explicitRole) {
      return explicitRole;
    }
    const roles = getDescendantTurnRoles(turn);
    return roles.size === 1 ? [...roles][0] : "";
  }

  function getDescendantTurnRoles(turn) {
    return new Set([...turn.querySelectorAll(TURN_SELECTOR)]
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR)).map(getOwnTurnRole).filter(Boolean));
  }

  function getMessageNodeByRole(turn, role) {
    return getMessageNodesByRole(turn, role)[0] || null;
  }

  function getMessageNode(turn) {
    return getMessageNodeByRole(turn, "assistant");
  }

  function getMessageNodesByRole(turn, role) {
    if (!turn || !role || getTurnRole(turn) !== role) {
      return [];
    }
    // Modern body/selection markers may cover just the introduction. The
    // canonical message unit owns the whole reply, including sibling cards.
    if (role === "assistant" && turn.matches(MESSAGE_UNIT_SELECTOR)) {
      return [turn];
    }
    const roleSelector = `[data-message-author-role='${role}'], ${role === "assistant"
      ? `${ASSISTANT_BODY_SELECTOR}, ${SELECTION_MESSAGE_SELECTOR}` : USER_BUBBLE_SELECTOR}`;
    if (turn.matches(roleSelector)) {
      return [turn];
    }
    const messages = [...turn.querySelectorAll(roleSelector)]
      .filter((message) => !message.closest(PLUGIN_UI_SELECTOR));
    if (messages.length) {
      let resolved = messages.filter((message) => !messages.some((other) => other !== message && other.contains(message)));
      if (role === "assistant") {
        const turnWidgets = getTurnLearningBlocks(turn).filter(({ shell }) => !shell.closest(USER_TURN_NODE_SELECTOR));
        if (turnWidgets.length) {
          resolved = resolved.map((message) => {
            const enclosing = turnWidgets.find(({ shell }) => shell !== message && shell.contains(message));
            return enclosing ? enclosing.shell : message;
          });
          for (const { shell } of turnWidgets) {
            if (!resolved.some((message) => message === shell || message.contains(shell))) {
              resolved.push(shell);
            }
          }
          resolved = uniqueElements(resolved)
            .filter((node, _idx, arr) => !arr.some((other) => other !== node && other.contains(node)));
        }
      }
      return resolved;
    }
    // A semantically identified turn can be the message boundary when the
    // inner author-role wrapper has disappeared. Body resolution stays scoped.
    return [turn];
  }

  function getAssistantContentRoots(turn) {
    const roots = getMessageNodesByRole(turn, "assistant").flatMap(getAssistantContentRootCandidates);
    const uniqueRoots = sortElementsByDocumentOrder(uniqueElements(roots)).filter(isUsableAssistantContentRoot);
    return uniqueRoots.filter((root) => !uniqueRoots.some((other) => other !== root && other.contains(root)));
  }

  function getAssistantContentRootCandidates(message) {
    if (!message || !message.querySelectorAll) {
      return [];
    }
    const messageWidgets = getTurnLearningBlocks(message);
    const promoteWidgetRoot = (node) => {
      const enclosing = messageWidgets.find(({ shell }) => shell !== node && shell.contains(node));
      return enclosing ? enclosing.shell : node;
    };
    const candidates = [];
    if (message.matches && message.matches(ASSISTANT_CONTENT_ROOT_SELECTOR)) {
      candidates.push(message);
    }
    candidates.push(...message.querySelectorAll(ASSISTANT_CONTENT_ROOT_SELECTOR));
    const segments = uniqueElements(candidates.map(promoteWidgetRoot))
      .filter((root) => !getThoughtBoundaryNodes(root).length);
    const coveredRoots = segments.filter((root) => !segments.some((other) => other !== root && other.contains(root)))
      .filter(isUsableAssistantContentRoot);
    // Resolve all readable regions, including structured content alongside a
    // recognized Markdown body. A nested renderer must not hide its siblings.
    return uniqueElements([...coveredRoots, ...getFallbackAssistantContentRoots(message, coveredRoots, messageWidgets)])
      .filter((root) => isUsableAssistantContentRoot(root) && !getThoughtBoundaryNodes(root).length);
  }

  function getFallbackAssistantContentRoots(message, coveredRoots, messageWidgets = getTurnLearningBlocks(message)) {
    const cleanContainers = new WeakMap();
    const promoteWidgetSeed = (node) => {
      const enclosing = messageWidgets.find(({ shell }) => shell === node || shell.contains(node));
      return enclosing ? enclosing.shell : node;
    };
    // Raw text is a valid body seed only inside this already identified
    // assistant message. New card renderers often use plain div/span nodes.
    const seeds = [
      ...messageWidgets.map((entry) => entry.shell),
      ...queryElements(message, BODY_SEED_SELECTOR)
    ];
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue.trim() && !isInsideNonContent(node.parentElement)) {
        seeds.push(node.parentElement);
      }
    }
    const uncoveredBlocks = uniqueElements(seeds.map(promoteWidgetSeed))
      .filter((block) => !coveredRoots.some((root) => root.contains(block)) && isUsableAssistantContentRoot(block));
    return uncoveredBlocks.map((block) => {
      let root = block;
      while (root !== message && root.parentElement && message.contains(root.parentElement)) {
        const parent = root.parentElement;
        if (!cleanContainers.has(parent)) {
          cleanContainers.set(parent, isCleanAssistantBody(parent));
        }
        if (!cleanContainers.get(parent)) {
          break;
        }
        const children = [...parent.children].filter((node) => !isPluginQuoteControl(node));
        if (root !== block && children.length === 1 && children[0] === root) {
          break;
        }
        root = parent;
      }
      return root;
    });
  }

  function isPluginQuoteControl(node) {
    return Boolean(node.closest(`${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}`));
  }

  function isGeneratedImageControl(node) {
    return node.matches("button, [role='button']")
      && /^(?:已生成(?:的)?(?:图像|图片)|generated image)(?:\s*\d+)?$/i.test((node.getAttribute("aria-label") || "").trim())
      && Boolean(node.querySelector("img"));
  }

  function isGeneratedImageResponse(unit) {
    const userBoundary = `${USER_BUBBLE_SELECTOR}, [data-message-author-role='user'], [data-turn='user'], .user-turn`;
    if (unit.closest(userBoundary) || unit.querySelector(userBoundary)) {
      return false;
    }
    return queryElements(unit, GENERATED_IMAGE_CONTROL_SELECTOR).some((node) =>
      node.closest(MESSAGE_UNIT_SELECTOR) === unit && !node.closest(PLUGIN_UI_SELECTOR) && isGeneratedImageControl(node));
  }

  function isLearningBlockResponse(unit) {
    const userBoundary = `${USER_BUBBLE_SELECTOR}, [data-message-author-role='user'], [data-turn='user'], .user-turn`;
    if (unit.closest(userBoundary) || unit.querySelector(userBoundary)) {
      return false;
    }
    const ownerSelector = unit.matches(MESSAGE_UNIT_SELECTOR) ? MESSAGE_UNIT_SELECTOR : CONVERSATION_TURN_SELECTOR;
    return getTurnLearningBlocks(unit).some(({ shell }) =>
      shell.closest(ownerSelector) === unit && !shell.closest(PLUGIN_UI_SELECTOR));
  }

  function isContentCardControl(node) {
    if (!node.matches("button, [role='button']") || isThoughtControl(node)) {
      return false;
    }
    if (isWebCitation(node)) {
      return true;
    }
    const ariaLabel = (node.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    const textLabel = (node.textContent || "").replace(/\s+/g, " ").trim();
    const label = `${ariaLabel} ${textLabel}`.trim();
    if (/^(copy|share|like|dislike|retry|regenerate|read aloud|复制|分享|赞|踩|重试|重新生成|朗读)(\s|$|answer|response|link|code|回答|回复)/i.test(label)
      || !node.querySelector("a[href]") && [ariaLabel, textLabel].filter(Boolean).length > 0
        && [ariaLabel, textLabel].filter(Boolean).every((part) => /^(?:sources?|citations?|来源|参考来源|引用来源)$/i.test(part))) {
      return false;
    }
    return node.matches(STRUCTURED_BODY_SELECTOR)
      || Boolean(node.querySelector(`${BODY_BLOCK_SELECTOR}, ${STRUCTURED_BODY_SELECTOR}, figure, details, img, canvas`))
      || [...node.querySelectorAll("div, span")].filter((part) => !part.childElementCount && part.textContent.trim()).length > 1;
  }

  function isThoughtSection(node) {
    return node.matches(THOUGHT_SECTION_SELECTOR)
      || node.matches("details") && Boolean(node.querySelector(":scope > summary") && isThoughtControl(node.querySelector(":scope > summary")))
      || node.matches("button, [role='button']") && isThoughtControl(node);
  }

  function isNonContentElement(node, options = {}) {
    if (options.allowUserContent && node.matches(USER_TURN_NODE_SELECTOR)) {
      return false;
    }
    return node.matches(NON_CONTENT_SELECTOR) || isPluginQuoteControl(node) || isThoughtSection(node)
      || node.matches("button, [role='button']") && !isContentCardControl(node);
  }

  function isInsideNonContent(node) {
    for (let current = node; current; current = current.parentElement) {
      if (isNonContentElement(current)) {
        return true;
      }
    }
    return false;
  }

  function isCleanAssistantBody(root) {
    if (isNonContentElement(root)
      || [...root.querySelectorAll(`${NON_CONTENT_SELECTOR}, button, [role='button'], details`)].some((node) => !isPluginQuoteControl(node) && isNonContentElement(node))
      || [...root.querySelectorAll(BODY_SEED_SELECTOR)].some((node) => isTransientAssistantContent(node))) {
      return false;
    }
    return true;
  }

  function isTransientAssistantLabel(text) {
    const compact = text.replace(/\s+/g, "").toLowerCase();
    return /^(thinking|reasoning|正在思考|思考中)[.。…]*$/.test(compact)
      || /^chatgpt(说|says)?[:：]?$/.test(compact)
      || /^thoughtfor(?:(?:acoupleof|afew)?seconds?|(?:\d+(?:hours?|h|minutes?|mins?|m|seconds?|secs?|s))+)?$/.test(compact)
      || /^(?:已思考|思考了)(?:(?:\d+(?:小时|h|分钟|分|min|m|秒|s))+|片刻|几秒|一会儿?)?$/.test(compact);
  }

  function isTransientAssistantContent(root, text = getReadableText(root)) {
    return !root.matches("pre, code, table") && !resolveCodeBlock(root)
      && !root.querySelector(`code, table, ${CODE_BLOCK_SHELL_SELECTOR}`)
      && isTransientAssistantLabel(text);
  }

  function isUsableAssistantContentRoot(root) {
    if (!root || isInsideNonContent(root)) {
      return false;
    }
    const text = getReadableText(root).trim();
    return Boolean(text && !isTransientAssistantContent(root, text));
  }

  function getMessageNodeForContentRoot(contentRoot) {
    const turn = contentRoot && getAssistantTurn(contentRoot);
    return turn ? getMessageNodesByRole(turn, "assistant").find((message) => message === contentRoot || message.contains(contentRoot)) || null : null;
  }

  function getMessageIdFromNode(message) {
    if (!message) {
      return "";
    }
    const readId = (node) => node.getAttribute("data-chatgpt-selection-message-id") || node.getAttribute("data-message-id") || "";
    const ownId = readId(message);
    if (ownId) {
      return ownId;
    }
    const ids = new Set([...message.querySelectorAll(`${SELECTION_MESSAGE_SELECTOR}, [data-message-id]`)]
      .filter((node) => !isInsideNonContent(node)).map(readId).filter(Boolean));
    if (ids.size) {
      return ids.size === 1 ? [...ids][0] : "";
    }
    // Completed replies carry a selection ID; during streaming only the
    // enclosing message unit may have identity. Never guess among several IDs.
    const unit = message.closest(MESSAGE_UNIT_SELECTOR);
    const searchIds = new Set((unit?.getAttribute("data-chatgpt-search-message-ids") || "").trim().split(/\s+/).filter(Boolean));
    return searchIds.size === 1 ? [...searchIds][0] : "";
  }

  function getContentRootContainingNode(turn, node) {
    return getAssistantContentRoots(turn).find((contentRoot) => isInContentRoot(contentRoot, node)) || null;
  }

  function getContentRootIndex(turn, contentRoot) {
    return getAssistantContentRoots(turn).indexOf(contentRoot);
  }

  function getMessageId(turn) {
    const message = getMessageNode(turn);
    return getMessageIdFromNode(message);
  }

  function getTurnId(turn) {
    return turn ? turn.getAttribute("data-turn-id") || turn.getAttribute("data-turn-key") || turn.getAttribute("data-testid") || "" : "";
  }

  function isInContentRoot(contentRoot, node) {
    if (!contentRoot || !node) {
      return false;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      return contentRoot.contains(node);
    }
    return contentRoot === node || contentRoot.contains(node);
  }

  function isInsideComplexContent(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return Boolean(element && (element.closest(COMPLEX_SELECTOR) || resolveCodeBlock(element)));
  }

  function getSharedBlockReferenceTarget(markdown, range) {
    const startBlock = getBlockReferenceTarget(markdown, range.startContainer);
    const endBlock = getBlockReferenceTarget(markdown, range.endContainer);
    if (!startBlock || !endBlock || startBlock !== endBlock || !markdown.contains(startBlock)) {
      return null;
    }
    return startBlock;
  }

  function getBlockReferenceTarget(markdown, node) {
    const element = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!element) {
      return null;
    }
    const table = element.closest("table");
    if (table) {
      return getMarkdownDirectChild(markdown, table) || table;
    }

    return resolveCodeBlock(element, markdown)?.shell || null;
  }

  function getMarkdownDirectChild(markdown, node) {
    if (!markdown || !node || !markdown.contains(node)) {
      return null;
    }

    let current = node;
    while (current && current.parentElement && current.parentElement !== markdown) {
      current = current.parentElement;
    }
    return current && current.parentElement === markdown ? current : null;
  }

  function getInlineCodeAncestor(node) {
    const element = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    const code = element && element.closest("code");
    return code && !resolveCodeBlock(code) ? code : null;
  }

  function getCodeBlockPayload(shell) {
    if (shell.matches("code, .cm-content")) {
      return shell;
    }
    const bodies = [...shell.querySelectorAll(CODE_BLOCK_PAYLOAD_SELECTOR)]
      .filter((node) => !isInsideNonContent(node));
    const outerBodies = bodies.filter((node) => !bodies.some((other) => other !== node && other.contains(node)));
    return outerBodies.length > 1 ? null : outerBodies[0] || shell;
  }

  function isCodeBlockHeader(node) {
    if (node.nodeType !== Node.ELEMENT_NODE || !node.matches("div, span, header")
      || node.querySelector(`${CODE_BLOCK_PAYLOAD_SELECTOR}, ${BODY_BLOCK_SELECTOR}, a, details, figure, img, canvas, math`)) {
      return false;
    }
    const controls = [...node.querySelectorAll("button, [role='button']")];
    const hasCopyControl = controls.some((control) => /\bcopy\b|复制|拷贝/i.test([
      control.getAttribute("aria-label"), control.getAttribute("title"),
      control.getAttribute("data-testid"), control.textContent
    ].filter(Boolean).join(" ")));
    // A language label and decorative icons next to native code controls are
    // chrome. Paragraphs, links and nondecorative media remain answer content.
    return hasCopyControl && [...node.querySelectorAll("svg")].every((icon) =>
      icon.closest("button, [role='button']") || icon.getAttribute("aria-hidden") === "true"
        || icon.getAttribute("role") === "presentation");
  }

  function getCodeBlockHeaderShell(payload, scope) {
    let branch = payload;
    for (let parent = branch.parentElement; parent && (!scope || scope.contains(parent));
      parent = branch.parentElement) {
      if (parent === scope || !parent.matches("div, span, section")
        || parent.matches(`${ASSISTANT_CONTENT_ROOT_SELECTOR}, ${TURN_SELECTOR}`)
        || getCodeBlockPayload(parent) !== payload) {
        break;
      }
      const siblings = [...parent.childNodes].filter((node) => node !== branch
        && (node.nodeType !== Node.TEXT_NODE || node.nodeValue.trim()));
      if (siblings.length) {
        const allPreceding = siblings.every((sibling) =>
          Boolean(sibling.compareDocumentPosition(branch) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (!allPreceding) {
          return null;
        }
        if (siblings.length === 1 && isCodeBlockHeader(siblings[0])) {
          return parent;
        }
        if (siblings.length === 2
          && siblings.some(isCodeBlockHeader)
          && siblings.every((sibling) => isCodeBlockHeader(sibling) || isCodeBlockLanguageHeader(sibling))) {
          return parent;
        }
        return null;
      }
      branch = parent;
    }
    return null;
  }

  function isStandaloneCodeBlock(node) {
    if (!node.matches("code, [data-d-component='code']")) {
      return false;
    }
    const style = node.isConnected ? getComputedStyle(node) : node.style;
    if (/^(block|flow-root|flex|grid|table)$/.test(style.display)) {
      return true;
    }
    // A language class or a newline in an ordinary inline code span alone
    // must not turn prose into a block. Standalone preformatted code may still
    // use an inline element in the host renderer.
    const parent = node.parentElement;
    if (!parent || parent.matches("p, li, a, span, h1, h2, h3, h4, h5, h6, summary")) {
      return false;
    }
    const hasSurroundingContent = [...parent.childNodes].some((sibling) => sibling !== node
      && (sibling.nodeType === Node.TEXT_NODE ? sibling.nodeValue.trim()
        : sibling.nodeType === Node.ELEMENT_NODE && !isNonContentElement(sibling)
          && (sibling.textContent.trim() || sibling.matches(MEDIA_SELECTOR))));
    if (hasSurroundingContent) {
      return false;
    }
    return Boolean(node.querySelector("br, .cm-line, div, p")) || /^(pre|pre-wrap|break-spaces)$/.test(style.whiteSpace)
      || node.matches("code") && /\r|\n/.test(node.textContent || "");
  }

  function resolveCodeBlock(node, scope) {
    const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!element || !element.closest) {
      return null;
    }
    const inScope = (target) => target && (!scope || target === scope || scope.contains(target));
    let shell = element.closest(CODE_BLOCK_SHELL_SELECTOR);
    let payload = inScope(shell) ? getCodeBlockPayload(shell) : null;
    if (!payload) {
      for (shell = element.closest("code, [data-d-component='code']"); inScope(shell);
        shell = shell.parentElement?.closest("code, [data-d-component='code']")) {
        const candidate = getCodeBlockPayload(shell);
        const headerShell = candidate && getCodeBlockHeaderShell(candidate, scope);
        if (candidate && (headerShell || isStandaloneCodeBlock(shell))) {
          payload = candidate;
          shell = headerShell || shell;
          break;
        }
      }
      if (!payload) {
        return null;
      }
    }
    // Include a known header/editor shell only when it owns this same code
    // payload. Never promote to a layout containing several separate blocks.
    for (let parent = shell.parentElement?.closest(CODE_BLOCK_SHELL_SELECTOR);
      inScope(parent) && getCodeBlockPayload(parent) === payload;
      parent = shell.parentElement?.closest(CODE_BLOCK_SHELL_SELECTOR)) {
      shell = parent;
    }
    const headerShell = getCodeBlockHeaderShell(payload, scope);
    if (headerShell?.contains(shell)) {
      shell = headerShell;
    }
    return { shell, payload };
  }

  function getCodeBlockContexts(root, learningBlocks = []) {
    const contexts = queryElements(root, CODE_BLOCK_CANDIDATE_SELECTOR)
      .filter((node) => !node.closest(LEARNING_BLOCK_WIDGET_SELECTOR)
        && !learningBlocks.some(({ shell }) => shell === node || shell.contains(node)))
      .map((node) => resolveCodeBlock(node, root))
      .filter((context) => context && !isInsideNonContent(context.shell) && !isInsideNonContent(context.payload));
    const unique = [...new Map(contexts.map((context) => [context.shell, context])).values()];
    return unique.filter((context) => !unique.some((other) => other !== context && other.shell.contains(context.shell)));
  }

  function isCodeLineNode(node, sources) {
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(".cm-line, div, p, [data-code-line]")) {
      return true;
    }
    const source = sources.get(node);
    return node.matches("span") && source?.isConnected && getComputedStyle(source).display === "block";
  }

  function readCodeBlockText(node, sources) {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.nodeValue || "").replace(/\r\n?/g, "\n");
    }
    if (node.nodeType !== Node.ELEMENT_NODE || isNonContentElement(node)
      || node.matches(".cm-gutters, .cm-gutter, .cm-cursorLayer, .cm-selectionLayer")) {
      return "";
    }
    if (node.matches("br")) {
      return "\n";
    }
    const isLine = (child) => isCodeLineNode(child, sources);
    const children = [...node.childNodes];
    const significant = children.filter((child) => child.nodeType !== Node.TEXT_NODE || child.nodeValue.trim());
    if (significant.length && significant.every(isLine)) {
      return significant.map((line) => {
        // Editors use a single BR to keep an empty line measurable.
        return line.childNodes.length === 1 && line.firstChild.nodeName === "BR" ? "" : readCodeBlockText(line, sources);
      }).join("\n");
    }
    let text = "";
    let previousLine = false;
    for (const child of children) {
      const part = readCodeBlockText(child, sources);
      if ((previousLine || isLine(child)) && text && !text.endsWith("\n") && !part.startsWith("\n")) {
        text += "\n";
      }
      text += part;
      previousLine = isLine(child);
    }
    return text;
  }

  const CODE_LANGUAGE_ALIASES = {
    "c++": "cpp",
    "c#": "csharp",
    "f#": "fsharp",
    "objective-c": "objective-c",
    "objective c": "objective-c",
    "objc": "objective-c",
    "objective-c++": "objective-cpp",
    "objective c++": "objective-cpp",
    "obj-c++": "objective-cpp",
    "shell script": "shell",
    "visual basic": "vb",
    "vb.net": "vbnet",
    "node.js": "nodejs",
    "vue.js": "vue",
    "docker compose": "yaml",
    "protocol buffers": "protobuf",
    "plain text": "text",
    "plaintext": "text",
    "plain": "text",
    "text": "text",
    "纯文本": "text"
  };
  const CODE_HEADER_CONTROL_WORDS = new Set([
    "copy", "copy code", "copied", "code", "edit", "run", "wrap", "unwrap",
    "expand", "collapse", "download", "preview", "share", "more", "ask", "chatgpt",
    "复制", "复制代码", "已复制", "拷贝", "拷贝代码", "展开", "展开代码块", "收起", "编辑", "运行", "换行", "下载"
  ]);

  function normalizeCodeBlockLanguage(raw) {
    const cleaned = normalizeText(raw || "").replace(/\s+/g, " ").trim();
    if (!cleaned || cleaned.length > 32) {
      return "";
    }
    const lower = cleaned.toLowerCase();
    if (CODE_HEADER_CONTROL_WORDS.has(lower)) {
      return "";
    }
    if (Object.prototype.hasOwnProperty.call(CODE_LANGUAGE_ALIASES, lower)) {
      return CODE_LANGUAGE_ALIASES[lower];
    }
    // Reject arbitrary multi-word UI phrases (e.g. "Wrap lines", "Ask ChatGPT");
    // genuine multi-word language labels are handled explicitly via aliases above.
    if (!/^[a-z][a-z0-9+#._-]{0,31}$/i.test(lower)) {
      return "";
    }
    const token = lower
      .replace(/\+\+/g, "pp")
      .replace(/#/g, "sharp")
      .replace(/\.+/g, "-")
      .replace(/[^a-z0-9_-]/g, "")
      .replace(/^-+|-+$/g, "");
    if (!token || CODE_HEADER_CONTROL_WORDS.has(token) || !/^[\w-]+$/.test(token)) {
      return "";
    }
    return token;
  }

  function isCodeBlockLanguageHeader(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || !node.matches("div, span, header")
      || node.querySelector(`${CODE_BLOCK_PAYLOAD_SELECTOR}, ${BODY_BLOCK_SELECTOR}, a, button, [role='button'], details, figure, img, canvas, math`)) {
      return false;
    }
    const text = normalizeText(node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 32) {
      return false;
    }
    return Boolean(normalizeCodeBlockLanguage(text));
  }

  function readCodeHeaderLanguageCandidate(header) {
    if (!header || header.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }
    const pieces = [];
    const walk = (node) => {
      if (!node) {
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const value = normalizeText(node.nodeValue || "").trim();
        if (value) {
          pieces.push(value);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE
        || node.matches("button, [role='button'], [role='toolbar'], svg, [aria-hidden='true'], .sr-only, .cm-gutters, .cm-gutter, script, style")) {
        return;
      }
      for (const child of node.childNodes) {
        walk(child);
      }
    };
    walk(header);
    for (const piece of pieces) {
      const lang = normalizeCodeBlockLanguage(piece);
      if (lang) {
        return lang;
      }
    }
    return pieces.length > 1 ? normalizeCodeBlockLanguage(pieces.join(" ")) : "";
  }

  function findCodeBlockHeaderCandidates(shell, payload) {
    if (!shell || !payload || shell === payload) {
      return [];
    }
    const candidates = [];
    let branch = payload;
    for (let parent = branch.parentElement; parent && (parent === shell || shell.contains(parent));
      branch = parent, parent = branch.parentElement) {
      const preceding = [...parent.children].filter((child) => child !== branch
        && Boolean(child.compareDocumentPosition(branch) & Node.DOCUMENT_POSITION_FOLLOWING)
        && !child.matches(`.cm-gutters, .cm-gutter, ${PLUGIN_UI_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}`));
      for (const candidate of preceding) {
        if (isCodeBlockHeader(candidate) || isCodeBlockLanguageHeader(candidate)) {
          candidates.push(candidate);
        }
      }
      if (shell.matches(CODE_BLOCK_SHELL_SELECTOR)) {
        for (const child of preceding) {
          if (!candidates.includes(child) && child.matches("header, div, span")
            && !child.querySelector(`${CODE_BLOCK_PAYLOAD_SELECTOR}, ${BODY_BLOCK_SELECTOR}, a, details, figure, img, canvas, math`)) {
            candidates.push(child);
          }
        }
      }
      if (parent === shell) {
        break;
      }
    }
    return candidates;
  }

  function extractCodeBlockLanguage(shell, payload) {
    for (const name of [...payload.classList, ...shell.classList]) {
      if (/^language-/i.test(name)) {
        const normalized = normalizeCodeBlockLanguage(name.slice("language-".length));
        if (normalized) {
          return `language-${normalized}`;
        }
      }
    }
    const attrLang = normalizeCodeBlockLanguage(
      payload.getAttribute("data-language") || payload.getAttribute("data-lang")
      || shell.getAttribute("data-language") || shell.getAttribute("data-lang") || ""
    );
    if (attrLang) {
      return `language-${attrLang}`;
    }
    for (const header of findCodeBlockHeaderCandidates(shell, payload)) {
      const headerLang = readCodeHeaderLanguageCandidate(header);
      if (headerLang) {
        return `language-${headerLang}`;
      }
    }
    return "";
  }

  function normalizeCodeBlocks(snapshot, contexts, clones, sources) {
    contexts.forEach(({ shell, payload }) => {
      const clone = clones.get(shell);
      const body = clones.get(payload);
      if (!clone || !body || !snapshot.contains(clone)) {
        return;
      }
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      const languageClass = extractCodeBlockLanguage(shell, payload);
      if (languageClass) {
        code.className = languageClass;
      }
      code.textContent = normalizeText(readCodeBlockText(body, sources));
      pre.append(code);
      clone.replaceWith(pre);
    });
  }

  function isBadSelectionNode(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return Boolean(element && isInsideNonContent(element));
  }

  function normalizeText(text) {
    return (text || "").replace(/\u00a0/g, " ");
  }

  function getLinearText(root) {
    const walker = createTextWalker(root);
    let text = "";
    let node = walker.nextNode();
    while (node) {
      text += node.nodeValue;
      node = walker.nextNode();
    }
    return normalizeText(text);
  }

  const READABLE_DOUBLE_BREAK_TAGS = new Set([
    "p", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "blockquote", "table", "ul", "ol", "dl", "figure", "details", "hr"
  ]);
  const READABLE_SINGLE_BREAK_TAGS = new Set([
    "div", "section", "article", "header", "footer", "li", "tr", "dt", "dd", "figcaption", "summary", "caption"
  ]);

  function extractReadableSnapshotText(root) {
    let output = "";
    let hasContent = false;
    let pendingBreak = 0;

    const queueBreak = (count) => {
      if (hasContent && count > pendingBreak) {
        pendingBreak = count;
      }
    };

    const flushBreak = () => {
      if (hasContent && pendingBreak > 0) {
        output = output.replace(/[ \t]+$/, "") + "\n".repeat(pendingBreak);
      }
      pendingBreak = 0;
    };

    const walk = (node, inPre) => {
      if (!node) {
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const value = node.nodeValue || "";
        if (!value) {
          return;
        }
        if (inPre) {
          flushBreak();
          output += value;
          hasContent = true;
          return;
        }
        const normalized = value.replace(/\r\n?/g, "\n");
        if (/^\s+$/.test(normalized)) {
          if (hasContent && pendingBreak === 0 && output && !/[\s\n]$/.test(output)) {
            output += " ";
          }
          return;
        }
        flushBreak();
        const collapsed = normalized.replace(/\s+/g, " ");
        output += (!hasContent || output.endsWith("\n")) ? collapsed.replace(/^\s+/, "") : collapsed;
        hasContent = true;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return;
      }
      const tag = node.localName.toLowerCase();
      if (tag === "br") {
        if (inPre) {
          flushBreak();
          output += "\n";
          hasContent = true;
        } else {
          queueBreak(1);
        }
        return;
      }
      if (tag === "hr") {
        queueBreak(2);
        return;
      }
      if (tag === "pre") {
        queueBreak(2);
        const before = output.length;
        for (const child of node.childNodes) {
          walk(child, true);
        }
        if (output.length > before) {
          queueBreak(2);
        }
        return;
      }
      if (tag === "code" || inPre) {
        for (const child of node.childNodes) {
          walk(child, true);
        }
        return;
      }
      const isDouble = READABLE_DOUBLE_BREAK_TAGS.has(tag);
      const isSingle = !isDouble && READABLE_SINGLE_BREAK_TAGS.has(tag);
      const isCell = tag === "td" || tag === "th";
      if (isDouble) {
        queueBreak(2);
      } else if (isSingle) {
        queueBreak(1);
      }
      const before = output.length;
      for (const child of node.childNodes) {
        walk(child, false);
      }
      if (output.length > before) {
        if (isCell) {
          output = output.replace(/[ \t]+$/, "");
          if (node.nextElementSibling && (node.nextElementSibling.localName === "td" || node.nextElementSibling.localName === "th")) {
            output += "\t";
          }
        } else if (isDouble) {
          queueBreak(2);
        } else if (isSingle) {
          queueBreak(1);
        }
      }
    };

    walk(root, false);
    return normalizeText(output);
  }

  function getReadableText(root, options = {}) {
    return extractReadableSnapshotText(createContentSnapshot(root, "text", options));
  }

  function getSanitizedHtml(root, options = {}) {
    return CGQASanitize.sanitizeMessageHtml(getContentSnapshotHtml(root, options));
  }

  function getContentSnapshotHtml(root, options = {}) {
    if (!root) {
      return "";
    }
    const snapshot = createContentSnapshot(root, "html", options);
    const clone = snapshot.firstElementChild;
    return clone && snapshot.childNodes.length === 1 ? getContentRootHtml(clone) : snapshot.innerHTML;
  }

  function getContentRootHtml(root) {
    return root.matches(`${BODY_SEED_SELECTOR}, summary, figcaption, [class*='cgqa-rich-']`) ? root.outerHTML : root.innerHTML;
  }

  function createContentSnapshot(root, format, options = {}) {
    const learningBlocks = options.skipLearningBlocks ? [] : getLearningBlockContexts(root);
    const codeBlocks = getCodeBlockContexts(root, learningBlocks);
    const citations = getWebCitationContexts(root, codeBlocks, learningBlocks);
    const snapshot = document.createElement("div");
    const clone = root.cloneNode(true);
    snapshot.append(clone);
    const sources = new Map();
    const clones = new Map();
    if (format === "html" || codeBlocks.length || citations.length || learningBlocks.length) {
      const originals = queryElements(root, "*");
      queryElements(clone, "*").forEach((node, index) => {
        sources.set(node, originals[index]);
        clones.set(originals[index], node);
      });
    }
    normalizeCodeBlocks(snapshot, codeBlocks, clones, sources);
    snapshot.querySelectorAll(MARK_SELECTOR).forEach(unwrapElement);
    // Normalize citations before stripping controls/aria-hidden UI so button
    // pills and decorative aria-hidden favicons are preserved cleanly.
    normalizeWebCitations(snapshot, citations, clones, sources, format);
    // Normalize interactive learning blocks (e.g. sorting visualizations) into
    // crisp portable SVG cards before controls and host styles are stripped.
    normalizeLearningBlocks(snapshot, learningBlocks, clones, format, options);
    // The entry root can also be a user bubble read for prompt matching;
    // cleanup excludes its descendants without discarding that trusted root.
    removeNonContentNodes(clone, options);
    normalizeFormulaNodes(snapshot, format);
    normalizeMediaNodes(snapshot, sources, format);
    if (format === "html") {
      normalizeSnapshotLayout(snapshot, sources);
    }
    return snapshot;
  }

  function removeNonContentNodes(root, options = {}) {
    root.querySelectorAll(`${NON_CONTENT_SELECTOR}, ${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}, button, [role='button'], details`)
      .forEach((node) => {
        if (isNonContentElement(node, options)) {
          node.remove();
        }
      });
    root.querySelectorAll(BODY_BLOCK_SELECTOR).forEach((node) => {
      if (isTransientAssistantContent(node, normalizeText(node.textContent || ""))) {
        node.remove();
      }
    });
  }

  const CSS_NUMBER_PATTERN = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:e[+-]?\\d+)?";
  const CSS_SIMPLE_LENGTH_RE = new RegExp(`^(${CSS_NUMBER_PATTERN})(px|rem|em|pt|lh)$`, "i");

  function isExplicitFaviconImage(img) {
    if (!img || !img.matches("img")) {
      return false;
    }
    const src = img.currentSrc || img.getAttribute("src") || "";
    const alt = (img.getAttribute("alt") || "").trim();
    return img.matches("[data-d-component='favicon']")
      || /\bfavicon\b/i.test(alt)
      || /(?:^|[/?&._-])favicons?(?:[/?&._-]|$)|s2\/favicons|faviconV2|icons\.duckduckgo\.com|apple-touch-icon|android-chrome-\d+x\d+/i.test(src);
  }

  function convertCssLength(amount, unit, rootFontSize, elementFontSize, elementLineHeight = elementFontSize * 1.2) {
    switch ((unit || "").toLowerCase()) {
      case "px":
        return amount;
      case "rem":
        return amount * rootFontSize;
      case "em":
        return amount * elementFontSize;
      case "lh":
        return amount * elementLineHeight;
      case "pt":
        return amount * (96 / 72);
      default:
        return NaN;
    }
  }

  function tokenizeCssCalc(input) {
    const tokens = [];
    let index = 0;
    const len = input.length;
    while (index < len) {
      const ch = input[index];
      if (/\s/.test(ch)) {
        index += 1;
        continue;
      }
      if ("()+-*/,".includes(ch)) {
        tokens.push({ type: ch, value: ch });
        index += 1;
        continue;
      }
      const rest = input.slice(index);
      const numMatch = rest.match(new RegExp(`^(${CSS_NUMBER_PATTERN})([a-z%]+)?`, "i"));
      if (numMatch) {
        tokens.push({ type: "number", value: parseFloat(numMatch[1]), unit: (numMatch[2] || "").toLowerCase() });
        index += numMatch[0].length;
        continue;
      }
      const wordMatch = rest.match(/^[a-z_-][a-z0-9_-]*/i);
      if (wordMatch) {
        tokens.push({ type: "ident", value: wordMatch[0].toLowerCase() });
        index += wordMatch[0].length;
        continue;
      }
      return null;
    }
    return tokens;
  }

  function evaluateCssMathFunction(raw, rootFontSize, elementFontSize, elementLineHeight = elementFontSize * 1.2) {
    const tokens = tokenizeCssCalc(raw);
    if (!tokens || !tokens.length) {
      return NaN;
    }
    let cursor = 0;
    let sawLength = false;
    const peek = () => tokens[cursor] || null;
    const consume = (expectedType) => {
      const token = tokens[cursor];
      if (!token || (expectedType && token.type !== expectedType)) {
        return null;
      }
      cursor += 1;
      return token;
    };

    const parseExpr = () => {
      let value = parseTerm();
      while (Number.isFinite(value) && (peek()?.type === "+" || peek()?.type === "-")) {
        const op = consume().type;
        const right = parseTerm();
        value = op === "+" ? value + right : value - right;
      }
      return value;
    };

    const parseTerm = () => {
      let value = parseFactor();
      while (Number.isFinite(value) && (peek()?.type === "*" || peek()?.type === "/")) {
        const op = consume().type;
        const right = parseFactor();
        if (op === "/") {
          value = right === 0 ? NaN : value / right;
        } else {
          value = value * right;
        }
      }
      return value;
    };

    const parseFactor = () => {
      const token = peek();
      if (!token) {
        return NaN;
      }
      if (token.type === "+" || token.type === "-") {
        consume();
        const factor = parseFactor();
        return token.type === "-" ? -factor : factor;
      }
      if (token.type === "(") {
        consume("(");
        const value = parseExpr();
        return consume(")") ? value : NaN;
      }
      if (token.type === "ident") {
        consume();
        if (token.value === "infinity") {
          return 1e9;
        }
        if (token.value === "var" && consume("(")) {
          const propToken = consume("ident");
          if (!propToken || !propToken.value.startsWith("--")) {
            return NaN;
          }
          if (peek()?.type === ",") {
            consume(",");
            const fallback = parseExpr();
            return consume(")") ? fallback : NaN;
          }
          return NaN;
        }
        if ((token.value === "calc" || token.value === "min" || token.value === "max" || token.value === "clamp")
          && consume("(")) {
          const args = [parseExpr()];
          while (peek()?.type === ",") {
            consume(",");
            args.push(parseExpr());
          }
          if (!consume(")") || args.some((item) => !Number.isFinite(item))) {
            return NaN;
          }
          if (token.value === "calc") {
            return args.length === 1 ? args[0] : NaN;
          }
          if (token.value === "min") {
            return Math.min(...args);
          }
          if (token.value === "max") {
            return Math.max(...args);
          }
          return args.length === 3 ? Math.min(Math.max(args[1], args[0]), args[2]) : NaN;
        }
        return NaN;
      }
      if (token.type === "number") {
        consume();
        if (!token.unit) {
          return token.value;
        }
        const converted = convertCssLength(token.value, token.unit, rootFontSize, elementFontSize, elementLineHeight);
        if (Number.isFinite(converted)) {
          sawLength = true;
        }
        return converted;
      }
      return NaN;
    };

    const result = parseExpr();
    return cursor === tokens.length && sawLength && Number.isFinite(result) ? result : NaN;
  }

  function parseCssPixels(value, rootFontSize = 16, elementFontSize = rootFontSize, elementLineHeight = elementFontSize * 1.2) {
    const raw = String(value || "").trim();
    if (!raw) {
      return NaN;
    }
    if (raw === "0") {
      return 0;
    }
    const simple = raw.match(CSS_SIMPLE_LENGTH_RE);
    if (simple) {
      return convertCssLength(parseFloat(simple[1]), simple[2], rootFontSize, elementFontSize, elementLineHeight);
    }
    if (/^(?:calc|min|max|clamp|var)\(/i.test(raw)) {
      return evaluateCssMathFunction(raw, rootFontSize, elementFontSize, elementLineHeight);
    }
    return NaN;
  }

  function readFirstCssLengthToken(raw) {
    const text = String(raw || "").trim();
    if (!text) {
      return "";
    }
    let depth = 0;
    for (let index = 0; index < text.length; index += 1) {
      const ch = text[index];
      if (ch === "(") {
        depth += 1;
      } else if (ch === ")" && depth > 0) {
        depth -= 1;
      } else if (depth === 0 && (/\s/.test(ch) || ch === "/")) {
        return text.slice(0, index).trim();
      }
    }
    return text;
  }

  function getRootFontSize(node) {
    const docEl = node?.ownerDocument?.documentElement;
    if (!docEl) {
      return 16;
    }
    const parsed = parseCssPixels(getComputedStyle(docEl).fontSize, 16, 16);
    return parsed > 0 && Number.isFinite(parsed) ? parsed : 16;
  }

  function getElementFontSize(node, rootFontSize = 16) {
    if (!node) {
      return rootFontSize;
    }
    const style = node.isConnected ? getComputedStyle(node) : node.style;
    const raw = style?.fontSize;
    if (!raw) {
      return rootFontSize;
    }
    const parent = node.parentElement;
    const parentRaw = parent && parent !== node.ownerDocument?.documentElement
      ? (parent.isConnected ? getComputedStyle(parent).fontSize : parent.style?.fontSize)
      : "";
    const parentParsed = parseCssPixels(parentRaw, rootFontSize, rootFontSize);
    const parentSize = parentParsed > 0 && Number.isFinite(parentParsed) ? parentParsed : rootFontSize;
    const parsed = parseCssPixels(raw, rootFontSize, parentSize);
    return parsed > 0 && Number.isFinite(parsed) ? parsed : rootFontSize;
  }

  function getElementLineHeight(node, rootFontSize = 16, elementFontSize = rootFontSize) {
    if (!node) {
      return elementFontSize * 1.2;
    }
    const style = node.isConnected ? getComputedStyle(node) : node.style;
    const raw = String(style?.lineHeight || "").trim();
    if (!raw || raw === "normal") {
      return elementFontSize * 1.2;
    }
    if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) {
      const factor = parseFloat(raw);
      return factor > 0 && Number.isFinite(factor) ? factor * elementFontSize : elementFontSize * 1.2;
    }
    const parsed = parseCssPixels(raw, rootFontSize, elementFontSize, elementFontSize * 1.2);
    return parsed > 0 && Number.isFinite(parsed) ? parsed : elementFontSize * 1.2;
  }

  function getElementCssBoxPixels(node) {
    if (!node) {
      return null;
    }
    const rootFontSize = getRootFontSize(node);
    const elementFontSize = getElementFontSize(node, rootFontSize);
    const elementLineHeight = getElementLineHeight(node, rootFontSize, elementFontSize);
    const style = node.isConnected ? getComputedStyle(node) : node.style;
    const explicitWidth = parseCssPixels(style?.width, rootFontSize, elementFontSize, elementLineHeight);
    const explicitHeight = parseCssPixels(style?.height, rootFontSize, elementFontSize, elementLineHeight);
    const maxWidth = parseCssPixels(style?.maxWidth, rootFontSize, elementFontSize, elementLineHeight);
    const maxHeight = parseCssPixels(style?.maxHeight, rootFontSize, elementFontSize, elementLineHeight);
    // Explicit width/height can prove an element is large; max-width/max-height
    // only constrains the upper bound, so a large prose max-width (e.g. 600px)
    // must never mask a small wrapper or favicon dimensions.
    const width = explicitWidth > 0 ? explicitWidth : (maxWidth > 0 && maxWidth <= 32 ? maxWidth : 0);
    const height = explicitHeight > 0 ? explicitHeight : (maxHeight > 0 && maxHeight <= 32 ? maxHeight : 0);
    if (width > 0 || height > 0) {
      return { width, height };
    }
    return null;
  }

  function getEffectiveIconCssBox(img) {
    const own = getElementCssBoxPixels(img);
    if (own && own.width > 0 && own.height > 0) {
      return own;
    }
    const wrapper = getIconWrapperCssBoxPixels(img);
    if (!own) {
      return wrapper;
    }
    if (!wrapper) {
      return own;
    }
    return {
      width: own.width || wrapper.width,
      height: own.height || wrapper.height
    };
  }

  function getIconWrapperCssBoxPixels(img) {
    let parent = img?.parentElement;
    let partialBox = null;
    for (let depth = 0; parent && depth < 5; depth += 1, parent = parent.parentElement) {
      if (!parent.matches("span, div")
        || parent.matches(`${PROSE_INLINE_HOST_SELECTOR}, button, [role='button'], a, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)
        || parent.textContent.trim()) {
        break;
      }
      const imgCount = parent.querySelectorAll("img").length;
      if (imgCount > 1) {
        const box = getElementCssBoxPixels(parent);
        if (imgCount <= 4 && box && box.height > 0 && box.height <= 32
          && (!(box.width > 0) || box.width <= 32 * imgCount)) {
          return { width: box.height, height: box.height };
        }
        break;
      }
      const box = getElementCssBoxPixels(parent);
      if (box && box.width > 0 && box.height > 0) {
        return box;
      }
      if (box && !partialBox) {
        partialBox = box;
      }
    }
    return partialBox;
  }

  function getSmallIconPixelSize(img) {
    const rect = img.isConnected ? img.getBoundingClientRect() : null;
    if (rect && rect.width > 0 && rect.height > 0) {
      if (rect.width <= 32 && rect.height <= 32
        && Math.max(rect.width / rect.height, rect.height / rect.width) <= 1.6) {
        return { width: Math.round(rect.width), height: Math.round(rect.height) };
      }
      return null;
    }
    const cssBox = getEffectiveIconCssBox(img);
    if (cssBox && cssBox.width > 0 && cssBox.height > 0) {
      if (cssBox.width <= 32 && cssBox.height <= 32
        && Math.max(cssBox.width / cssBox.height, cssBox.height / cssBox.width) <= 1.6) {
        return { width: Math.round(cssBox.width), height: Math.round(cssBox.height) };
      }
      return null;
    }
    const attrWidth = Number(img.getAttribute("width"));
    const attrHeight = Number(img.getAttribute("height"));
    if (attrWidth > 0 && attrHeight > 0) {
      return attrWidth <= 32 && attrHeight <= 32 ? { width: Math.round(attrWidth), height: Math.round(attrHeight) } : null;
    }
    return isExplicitFaviconImage(img) ? { width: 16, height: 16 } : null;
  }

  function isSmallCitationIcon(img) {
    if (!img || !img.matches("img")) {
      return false;
    }
    const alt = (img.getAttribute("alt") || "").trim();
    if (/^(?:已生成|生成的图|generated image)/i.test(alt)) {
      return false;
    }
    if (isExplicitFaviconImage(img)) {
      return true;
    }
    const rect = img.isConnected ? img.getBoundingClientRect() : null;
    if (rect && rect.width > 0 && rect.height > 0) {
      return rect.width <= 32 && rect.height <= 32;
    }
    const cssBox = getEffectiveIconCssBox(img);
    if (cssBox) {
      if (cssBox.width > 0 && cssBox.height > 0) {
        return cssBox.width <= 32 && cssBox.height <= 32;
      }
      if ((cssBox.width > 0 && cssBox.width <= 32) || (cssBox.height > 0 && cssBox.height <= 32)) {
        return !(cssBox.width > 32 || cssBox.height > 32);
      }
      if (cssBox.width > 32 || cssBox.height > 32) {
        return false;
      }
    }
    const attrWidth = Number(img.getAttribute("width"));
    const attrHeight = Number(img.getAttribute("height"));
    if (attrWidth > 0 && attrHeight > 0) {
      return attrWidth <= 32 && attrHeight <= 32;
    }
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      const ratio = Math.max(img.naturalWidth / img.naturalHeight, img.naturalHeight / img.naturalWidth);
      if (img.naturalWidth <= 128 && img.naturalHeight <= 128 && ratio <= 2) {
        return true;
      }
      // Hidden turns have no layout rect; square HD site/proxy favicons (e.g.
      // 192x192 or 256x256) remain valid when no larger display size is specified.
      return img.naturalWidth <= 256 && img.naturalHeight <= 256 && ratio <= 1.25;
    }
    return false;
  }

  function isSmallCitationSvg(svg) {
    if (!svg || !svg.matches("svg") || svg.closest(PLUGIN_UI_SELECTOR)) {
      return false;
    }
    const rect = svg.isConnected ? svg.getBoundingClientRect() : null;
    if (rect && rect.width > 0 && rect.height > 0) {
      return rect.width <= 24 && rect.height <= 24;
    }
    const cssBox = getElementCssBoxPixels(svg);
    if (cssBox && cssBox.width > 0 && cssBox.height > 0) {
      return cssBox.width <= 24 && cssBox.height <= 24;
    }
    const attrWidth = Number(svg.getAttribute("width"));
    const attrHeight = Number(svg.getAttribute("height"));
    if (attrWidth > 0 && attrHeight > 0) {
      return attrWidth <= 24 && attrHeight <= 24;
    }
    const viewBox = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    return viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0 && viewBox[2] <= 32 && viewBox[3] <= 32;
  }

  function isChatGPTCitationUrl(anchor) {
    if (!anchor || !anchor.matches("a[href]")) {
      return false;
    }
    const href = anchor.getAttribute("href") || "";
    return /[?&]utm_source=chatgpt\.com(?:&|$)/i.test(href);
  }

  function readCitationRawText(node) {
    if (!node) {
      return "";
    }
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue || "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE
      || node.matches(`.sr-only, [role='tooltip'], [hidden], script, style, svg, ${CITATION_POPOVER_SELECTOR}, ${PLUGIN_UI_SELECTOR}, ${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}`)) {
      return "";
    }
    let text = "";
    for (const child of node.childNodes) {
      text += readCitationRawText(child);
    }
    return text;
  }

  function formatCitationLabel(text) {
    return normalizeText(text || "").replace(/\s+/g, " ").trim().replace(/\s*(\+\d+)$/, " $1").trim();
  }

  function readCitationText(node) {
    return formatCitationLabel(readCitationRawText(node));
  }

  function isPlausibleCitationLabel(text) {
    if (!text || text.length > 64 || /[\r\n]/.test(text) || /[。！？]/.test(text)) {
      return false;
    }
    if (/^(copy|share|like|dislike|retry|regenerate|edit|read aloud|复制|分享|赞|踩|重试|重新生成|编辑|朗读|thinking|reasoning|正在思考|思考中)(\s|$)/i.test(text)
      || /^(?:sources?|citations?|来源|参考来源|引用来源)$/i.test(text)) {
      return false;
    }
    if (text.length > 28 && /[!?]|(?:\.\s)/.test(text)) {
      return false;
    }
    return true;
  }

  function hasCitationCountBadge(node) {
    const text = readCitationText(node);
    const countElement = [...node.querySelectorAll("span, div, small, sup")].find((child) => {
      return !child.childElementCount && !child.closest(PLUGIN_UI_SELECTOR)
        && /^\+\d{1,3}$/.test((child.textContent || "").trim());
    });
    if (countElement) {
      const base = text.replace(/\s*\+\d{1,3}$/, "").trim();
      return Boolean(base && base.length <= 50 && !/[\r\n]/.test(base));
    }
    const inlineMatch = text.match(/^(.{2,50}?)\s+\+\d{1,3}$/);
    if (!inlineMatch) {
      return false;
    }
    const base = inlineMatch[1].trim();
    return /[A-Za-z\u00C0-\u024F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(base)
      && isPlausibleCitationLabel(base);
  }

  function isCitationCountOnlyElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    const text = readCitationText(node);
    return /^\+\d{1,3}$/.test(text) && !node.querySelector("a[href]");
  }

  function isDecorativeCitationSibling(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(`.sr-only, [role='tooltip'], [hidden], script, style, ${CITATION_POPOVER_SELECTOR}, ${PLUGIN_UI_SELECTOR}, ${CHIP_SELECTOR}`)) {
      return true;
    }
    if (node.getAttribute("aria-hidden") === "true" && !node.querySelector("a[href]")) {
      return !readCitationText(node) || isPureCitationIconElement(node);
    }
    if (!node.textContent.trim() && !node.querySelector(`a[href], button, [role='button'], ${MEDIA_SELECTOR}`)) {
      return true;
    }
    return false;
  }

  function hasMultipleIndependentTriggers(node) {
    const triggers = [...node.querySelectorAll(`a[href], button, [role='button'], ${WEB_CITATION_SELECTOR}, ${CITATION_TRIGGER_SELECTOR}`)]
      .filter((element) => !element.closest(PLUGIN_UI_SELECTOR));
    const leaves = triggers.filter((element) => !triggers.some((other) => other !== element && element.contains(other)));
    const primaryLeaves = leaves.filter((element) => {
      if (isCitationCountOnlyElement(element)) {
        return false;
      }
      if (element.matches(".sr-only, [hidden]") || isHiddenWithinScope(element, node)) {
        return false;
      }
      return true;
    });
    return primaryLeaves.length > 1;
  }

  function isInsideNonCitationRegion(node) {
    for (let current = node; current; current = current.parentElement) {
      if (current.matches(NON_CONTENT_SELECTOR) || isPluginQuoteControl(current) || isThoughtSection(current)) {
        return true;
      }
    }
    return false;
  }

  function isCitationDisqualified(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || isInsideNonCitationRegion(node)
      || resolveCodeBlock(node) || isGeneratedImageControl(node)
      || Boolean(node.querySelector(GENERATED_IMAGE_CONTROL_SELECTOR))) {
      return true;
    }
    if (node.matches(WEB_CITATION_SELECTOR)) {
      return false;
    }
    if (node.matches(`p, li, ul, ol, pre, table, thead, tbody, tfoot, tr, td, th, blockquote, h1, h2, h3, h4, h5, h6, details, summary, figure, figcaption, article, section, main, nav, header, footer, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)) {
      return true;
    }
    return Boolean(node.querySelector(CITATION_FORBIDDEN_DESCENDANT_SELECTOR)) || hasMultipleIndependentTriggers(node);
  }

  function readSiblingProseText(node) {
    if (!node) {
      return "";
    }
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue || "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE
      || node.matches(`.sr-only, [role='tooltip'], [hidden], script, style, svg, img, canvas, ${CITATION_POPOVER_SELECTOR}, ${PLUGIN_UI_SELECTOR}, ${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}`)
      || node.matches(`button, [role='button'], [aria-haspopup], [aria-controls], [popovertarget], ${EXPLICIT_CITATION_SELECTOR}, ${CITATION_TRIGGER_SELECTOR}, ${CITATION_BADGE_SELECTOR}`)
      || isNonContentElement(node)) {
      return "";
    }
    let text = "";
    for (const child of node.childNodes) {
      text += readSiblingProseText(child);
    }
    return text;
  }

  function isInlineDisplayElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    const display = node.isConnected ? getComputedStyle(node).display : node.style?.display;
    if (display) {
      return /^(?:inline|contents|ruby)/i.test(display);
    }
    return !node.matches("div, p, section, article, aside, header, footer, main, nav, ul, ol, li, dl, figure, table, blockquote, pre, hr, h1, h2, h3, h4, h5, h6");
  }

  function isHiddenWithinScope(node, scope) {
    const scopeSpotlightHidden = Boolean(
      scope?.isConnected
      && scope.closest(`.${WIDGET_SPOTLIGHT_TURN_CLASS}`)
      && getComputedStyle(scope).visibility === "hidden"
    );
    for (let current = node; current && current !== scope; current = current.parentElement) {
      if (current.hidden || isPluginHiddenControl(current)) {
        return true;
      }
      if (current.isConnected) {
        const style = getComputedStyle(current);
        if (style.display === "none" || style.visibility === "collapse"
          || (style.visibility === "hidden" && !scopeSpotlightHidden)) {
          return true;
        }
      } else if (current.style?.display === "none" || current.style?.visibility === "hidden") {
        return true;
      }
    }
    return false;
  }

  function isSiblingProseElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (!node.matches("span, div, em, strong, b, i, u, s, mark, small, sub, sup, code, a, label, abbr, cite, q, time, [data-d-inline], [data-d-component='text']")) {
      return false;
    }
    if (!isInlineDisplayElement(node)) {
      return false;
    }
    if (node.matches(`button, [role='button'], [aria-haspopup], [aria-controls], [popovertarget], ${EXPLICIT_CITATION_SELECTOR}, ${CITATION_TRIGGER_SELECTOR}, ${CITATION_BADGE_SELECTOR}`)) {
      return false;
    }
    if (node.matches(`.sr-only, [role='tooltip'], [hidden], script, style, ${CITATION_POPOVER_SELECTOR}, ${PLUGIN_UI_SELECTOR}, ${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}`)
      || isNonContentElement(node)) {
      return false;
    }
    if (node.querySelector(CITATION_FORBIDDEN_DESCENDANT_SELECTOR)) {
      return false;
    }
    return Boolean(readSiblingProseText(node).trim());
  }

  function isBlockStackContainer(node) {
    if (!node || !node.isConnected) {
      return false;
    }
    const style = getComputedStyle(node);
    if (style.display === "grid" || style.display === "inline-grid") {
      return true;
    }
    return (style.display === "flex" || style.display === "inline-flex")
      && /^column/.test(style.flexDirection || "");
  }

  function hasSiblingProseText(node) {
    let current = node;
    for (let depth = 0; current && current.parentElement && depth < 6; depth += 1) {
      const parent = current.parentElement;
      if (parent.closest(PLUGIN_UI_SELECTOR) || parent.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, body, main, article, section`)) {
        break;
      }
      if (!isBlockStackContainer(parent)) {
        const hasProseText = [...parent.childNodes].some((child) => {
          if (child === current) {
            return false;
          }
          if (child.nodeType === Node.TEXT_NODE) {
            return Boolean(child.nodeValue.trim());
          }
          return isSiblingProseElement(child);
        });
        if (hasProseText) {
          return true;
        }
      }
      current = parent;
    }
    return false;
  }

  function isInsideInlineCitationContext(node) {
    if (node.closest("table, pre") && !node.closest("td, th")) {
      return false;
    }
    const host = node.parentElement?.closest(PROSE_INLINE_HOST_SELECTOR);
    if (host && !host.closest(PLUGIN_UI_SELECTOR)) {
      return true;
    }
    return hasSiblingProseText(node);
  }

  function hasPillVisualStyle(node) {
    const rootFontSize = getRootFontSize(node);
    const elementFontSize = getElementFontSize(node, rootFontSize);
    const elementLineHeight = getElementLineHeight(node, rootFontSize, elementFontSize);
    const style = node.isConnected ? getComputedStyle(node) : node.style;
    const readRadius = (raw) => {
      const direct = parseCssPixels(raw, rootFontSize, elementFontSize, elementLineHeight);
      if (Number.isFinite(direct)) {
        return direct;
      }
      const firstPart = readFirstCssLengthToken(raw);
      return firstPart && firstPart !== String(raw || "").trim()
        ? parseCssPixels(firstPart, rootFontSize, elementFontSize, elementLineHeight)
        : NaN;
    };
    const radius = readRadius(style?.borderTopLeftRadius) || readRadius(style?.borderRadius);
    if (!(radius >= 8)) {
      return false;
    }
    return !style?.display || /^(?:inline|flex)/.test(style.display);
  }

  function isInteractiveCitationContainer(node) {
    return node.matches(`button, [role='button'], [aria-haspopup], [aria-controls], [aria-describedby], [popovertarget], [data-state], ${CITATION_TRIGGER_SELECTOR}, ${CITATION_BADGE_SELECTOR}, [data-d-inline], span[data-d-component='box']`);
  }

  function isWebCitation(node) {
    if (!node || activeCitationChecks.has(node)) {
      return false;
    }
    activeCitationChecks.add(node);
    try {
      return isWebCitationInternal(node);
    } finally {
      activeCitationChecks.delete(node);
    }
  }

  function isWebCitationInternal(node) {
    if (isCitationDisqualified(node)) {
      return false;
    }
    if (node.matches(WEB_CITATION_SELECTOR)) {
      return true;
    }
    if (node.matches(CITATION_TRIGGER_SELECTOR)
      && Boolean(node.querySelector(`${CITATION_BADGE_SELECTOR} [data-d-component='favicon']`))) {
      return true;
    }
    const text = readCitationText(node);
    if (!isPlausibleCitationLabel(text)) {
      return false;
    }
    if (node.matches("[data-testid*='citation' i], [data-d-component*='citation' i]")
      && queryElements(node, "a[href]").length <= 1) {
      return true;
    }
    if (!isInsideInlineCitationContext(node)) {
      return false;
    }
    const images = [...node.querySelectorAll("img")]
      .filter((img) => !img.closest(PLUGIN_UI_SELECTOR) && !isHiddenWithinScope(img, node));
    if (images.some((img) => !isSmallCitationIcon(img))) {
      return false;
    }
    const hasAnyIconImg = images.length > 0;
    const hasExplicitFavicon = images.some(isExplicitFaviconImage);
    const hasCount = hasCitationCountBadge(node);
    const hasSmallSvg = !hasAnyIconImg && [...node.querySelectorAll("svg")]
      .filter((svg) => !svg.closest(PLUGIN_UI_SELECTOR) && !isHiddenWithinScope(svg, node)).some(isSmallCitationSvg);
    const hasChatGPTUrl = queryElements(node, "a[href]").some(isChatGPTCitationUrl);
    const isPillStyled = hasPillVisualStyle(node);

    if (isInteractiveCitationContainer(node)) {
      if (hasAnyIconImg || hasCount || hasChatGPTUrl) {
        return true;
      }
      return hasSmallSvg && node.matches(`button, [role='button'], [aria-haspopup], [aria-controls], [popovertarget], [data-state], ${CITATION_TRIGGER_SELECTOR}, ${CITATION_BADGE_SELECTOR}`);
    }
    if (node.matches("a[href]")) {
      return Boolean(
        hasChatGPTUrl && (hasAnyIconImg || hasSmallSvg || hasCount || isPillStyled)
        || isPillStyled && (hasAnyIconImg || hasCount)
        || hasExplicitFavicon
        || hasAnyIconImg && hasCount
      );
    }
    return Boolean(
      isPillStyled && (hasAnyIconImg || hasCount)
      || hasExplicitFavicon && hasCount
    );
  }

  function isPureCitationIconElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE || !node.matches("span, div, img, svg")
      || isInsideNonCitationRegion(node)
      || node.matches(`button, [role='button'], a, ${PROSE_INLINE_HOST_SELECTOR}, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)
      || node.querySelector(`button, [role='button'], a[href], ${CITATION_FORBIDDEN_DESCENDANT_SELECTOR}`)) {
      return false;
    }
    if (readCitationText(node)) {
      return false;
    }
    const images = queryElements(node, "img")
      .filter((img) => !img.closest(PLUGIN_UI_SELECTOR) && !isHiddenWithinScope(img, node));
    const svgs = queryElements(node, "svg")
      .filter((svg) => !svg.closest(PLUGIN_UI_SELECTOR) && !isHiddenWithinScope(svg, node));
    if (!images.length && !svgs.length) {
      return false;
    }
    return images.every(isSmallCitationIcon) && svgs.every(isSmallCitationSvg);
  }

  function expandCitationWrapper(node, root) {
    let target = node;
    while (target && target !== root && target.parentElement && root.contains(target.parentElement)) {
      const parent = target.parentElement;
      if (parent === root
        || !parent.matches("span, div, a, button")
        || parent.matches(`${MARK_SELECTOR}, ${PROSE_INLINE_HOST_SELECTOR}, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, ul, ol, table, tr, details, figure, article, section, main`)
        || isInsideNonCitationRegion(parent)) {
        break;
      }
      const significantChildren = [...parent.childNodes].filter((child) => {
        if (child === target) {
          return true;
        }
        if (child.nodeType === Node.TEXT_NODE) {
          return Boolean(child.nodeValue.trim());
        }
        if (child.nodeType !== Node.ELEMENT_NODE) {
          return false;
        }
        return !isDecorativeCitationSibling(child);
      });
      const others = significantChildren.filter((child) => child !== target);
      const allowCountSibling = !hasCitationCountBadge(target) || parent.matches("a[href]");
      if (others.length && !others.every((child) => isPureCitationIconElement(child)
        || (allowCountSibling && isCitationCountOnlyElement(child)))) {
        break;
      }
      target = parent;
    }
    return target;
  }

  function getWebCitationContexts(root, codeBlocks = [], learningBlocks = []) {
    const candidates = queryElements(root, CITATION_CANDIDATE_SELECTOR)
      .filter((node) => !codeBlocks.some(({ shell }) => shell === node || shell.contains(node))
        && !learningBlocks.some(({ shell }) => shell === node || shell.contains(node))
        && isWebCitation(node));
    const expanded = candidates.map((source) => ({
      source,
      target: expandCitationWrapper(source, root)
    }));
    const byTarget = new Map();
    for (const entry of expanded) {
      if (!byTarget.has(entry.target)) {
        byTarget.set(entry.target, entry);
      }
    }
    const unique = [...byTarget.values()];
    return unique.filter((entry) => !unique.some((other) => other !== entry && other.target.contains(entry.target)));
  }

  function isCitationPopoverElement(panel, citation) {
    if (!panel || panel.nodeType !== Node.ELEMENT_NODE || panel.contains(citation) || panel.closest(PLUGIN_UI_SELECTOR)) {
      return false;
    }
    return panel.matches(CITATION_POPOVER_WRAPPER_SELECTOR)
      || Boolean(panel.querySelector(CITATION_POPOVER_SELECTOR));
  }

  function getCitationPopovers(citation) {
    const triggers = [citation, ...citation.querySelectorAll("[aria-controls], [aria-describedby], [popovertarget]")];
    let ancestor = citation.parentElement;
    for (let depth = 0; ancestor && depth < 3; depth += 1, ancestor = ancestor.parentElement) {
      if (ancestor.matches(`${PROSE_INLINE_HOST_SELECTOR}, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, body, main`)) {
        break;
      }
      if (ancestor.hasAttribute("aria-controls") || ancestor.hasAttribute("aria-describedby") || ancestor.hasAttribute("popovertarget")) {
        triggers.push(ancestor);
      }
    }
    const ids = triggers.flatMap((trigger) => ["aria-controls", "aria-describedby", "popovertarget"]
      .flatMap((name) => (trigger.getAttribute(name) || "").trim().split(/\s+/).filter(Boolean)));
    const byId = uniqueElements(ids.map((id) => citation.ownerDocument.getElementById(id)))
      .filter((panel) => isCitationPopoverElement(panel, citation));
    const siblings = citation.parentElement
      ? [...citation.parentElement.children].filter((child) => child !== citation
        && child.matches(CITATION_POPOVER_SELECTOR)
        && !child.contains(citation)
        && !child.closest(PLUGIN_UI_SELECTOR))
      : [];
    return uniqueElements([...byId, ...siblings]);
  }

  function isValidExternalCitationHref(href) {
    if (!/^https?:\/\//i.test(href || "")) {
      return false;
    }
    try {
      const parsed = new URL(href);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch (_error) {
      return false;
    }
  }

  function isHostChatAppUrl(href) {
    try {
      const parsed = new URL(href);
      return /(^|\.)chatgpt\.com$/i.test(parsed.hostname) || /(^|\.)chat\.openai\.com$/i.test(parsed.hostname);
    } catch (_error) {
      return false;
    }
  }

  function formatCitationLinkItem(href, rawTitle) {
    let domain = "";
    try {
      domain = new URL(href).hostname.replace(/^www\./i, "");
    } catch (_error) {
      domain = "";
    }
    const title = normalizeText(rawTitle || "").replace(/\s+/g, " ").trim() || domain || href;
    return { href, title, domain };
  }

  function collectAnchorsLinks(regions, options = {}) {
    const excludeHostApp = Boolean(options.excludeHostApp);
    const excludeAnchors = options.excludeAnchors || null;
    const links = [];
    const seen = new Set();

    function pushLink(href, title) {
      if (!isValidExternalCitationHref(href) || seen.has(href)) {
        return;
      }
      if (excludeHostApp && isHostChatAppUrl(href)) {
        return;
      }
      seen.add(href);
      links.push(formatCitationLinkItem(href, title));
    }

    for (const region of regions) {
      if (!region || region.nodeType !== Node.ELEMENT_NODE) {
        continue;
      }
      for (const anchor of queryElements(region, "a[href]")) {
        if ((excludeAnchors && excludeAnchors.has(anchor)) || isPluginQuoteControl(anchor) || anchor.closest(PLUGIN_UI_SELECTOR)) {
          continue;
        }
        const raw = (anchor.getAttribute("href") || "").trim();
        const href = raw.startsWith("#") ? "" : resolveSnapshotUrl(raw, anchor.baseURI);
        const title = anchor.getAttribute("title") || anchor.getAttribute("aria-label") || anchor.textContent || "";
        pushLink(href, title);
      }
      if (!options.anchorsOnly) {
        for (const el of queryElements(region, "[data-href], [data-url], [href]:not(a):not(link):not(base)")) {
          if (isPluginQuoteControl(el) || el.closest(PLUGIN_UI_SELECTOR)) {
            continue;
          }
          const raw = (el.getAttribute("data-href") || el.getAttribute("data-url") || el.getAttribute("href") || "").trim();
          const href = raw.startsWith("#") ? "" : resolveSnapshotUrl(raw, el.baseURI);
          const title = el.getAttribute("title") || el.getAttribute("aria-label") || readCitationText(el) || "";
          pushLink(href, title);
        }
      }
    }
    return links;
  }

  function extractCitationLinks(citation, popovers) {
    const regions = [citation, ...(Array.isArray(popovers) ? popovers : [])];
    const enclosingAnchor = citation.parentElement?.closest("a[href]");
    if (enclosingAnchor && !enclosingAnchor.closest(PLUGIN_UI_SELECTOR)
      && !isPluginQuoteControl(enclosingAnchor)
      && !enclosingAnchor.querySelector(CITATION_FORBIDDEN_DESCENDANT_SELECTOR)) {
      regions.push(enclosingAnchor);
    }
    const parent = citation.parentElement;
    if (parent && parent.matches("span, div") && !parent.matches(`${PROSE_INLINE_HOST_SELECTOR}, ${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)) {
      const siblingAnchors = [...parent.children].filter((child) => child !== citation && child.matches("a[href]") && !isPluginQuoteControl(child));
      const hasProseText = [...parent.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && Boolean(child.nodeValue.trim()));
      if (!hasProseText && siblingAnchors.length === 1) {
        regions.push(siblingAnchors[0]);
      }
    }
    return collectAnchorsLinks(regions);
  }

  function getCitationHref(citation, popovers) {
    const links = extractCitationLinks(citation, popovers);
    return links.length ? links[0].href : "";
  }

  function getCitationBaseLabel(label) {
    return formatCitationLabel(label || "").replace(/\s*\+\d{1,3}$/, "").trim().toLowerCase();
  }

  function getTurnCitationEntries(turn) {
    if (!turn) {
      return [];
    }
    const entries = [];
    for (const root of getResponseContentRoots(turn)) {
      const learningBlocks = getLearningBlockContexts(root);
      const codeBlocks = getCodeBlockContexts(root, learningBlocks);
      const citations = getWebCitationContexts(root, codeBlocks, learningBlocks);
      for (const entry of citations) {
        const citation = entry.target || entry;
        const badges = [...citation.querySelectorAll(CITATION_BADGE_SELECTOR)]
          .filter((node) => !node.closest(PLUGIN_UI_SELECTOR));
        const sourceBadge = badges.length === 1 ? badges[0] : citation;
        const icons = getCitationIcons(citation, sourceBadge);
        const label = readCitationText(sourceBadge) || formatCitationLabel(icons[0]?.getAttribute("alt")) || "来源";
        entries.push({ citation, source: entry.source || citation, label });
      }
    }
    return entries;
  }

  function matchTurnCitationEntry(entries, request = {}) {
    if (!entries.length) {
      return null;
    }
    const targetLabel = formatCitationLabel(request.label || "").toLowerCase();
    const targetBase = getCitationBaseLabel(request.label || "");
    const targetIndex = Number.isInteger(request.citationIndex) ? request.citationIndex : -1;

    if (targetIndex >= 0 && targetIndex < entries.length) {
      const atIndex = entries[targetIndex];
      const atLabel = formatCitationLabel(atIndex.label).toLowerCase();
      const atBase = getCitationBaseLabel(atIndex.label);
      if (!targetLabel || atLabel === targetLabel || (targetBase && atBase === targetBase)) {
        return atIndex;
      }
    }
    if (targetLabel) {
      const exactMatches = entries.filter((entry) => formatCitationLabel(entry.label).toLowerCase() === targetLabel);
      if (exactMatches.length === 1) {
        return exactMatches[0];
      }
      if (exactMatches.length > 1 && targetIndex >= 0) {
        return exactMatches[Math.min(targetIndex, exactMatches.length - 1)];
      }
    }
    if (targetBase) {
      const baseMatches = entries.filter((entry) => getCitationBaseLabel(entry.label) === targetBase);
      if (baseMatches.length >= 1) {
        return baseMatches[0];
      }
    }
    return targetIndex >= 0 && targetIndex < entries.length ? entries[targetIndex] : null;
  }

  function rankCitationLinksForLabel(links, label) {
    const base = getCitationBaseLabel(label).replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
    if (!base || links.length <= 1) {
      return links;
    }
    return [...links].sort((a, b) => {
      const scoreOf = (item) => {
        const domainKey = (item.domain || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
        const titleKey = (item.title || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
        if (domainKey && (domainKey.includes(base) || base.includes(domainKey.split(".")[0] || ""))) {
          return 2;
        }
        if (titleKey && titleKey.includes(base)) {
          return 1;
        }
        return 0;
      };
      return scoreOf(b) - scoreOf(a);
    });
  }

  function getInteractiveCitationTrigger(entry) {
    const scope = entry.citation || entry.source;
    const selector = `a[href], button, [role='button'], ${CITATION_TRIGGER_SELECTOR}, [aria-haspopup], [aria-controls], [popovertarget]`;
    if (entry.source && entry.source.matches && entry.source.matches(selector)) {
      return entry.source;
    }
    if (scope && scope.matches && scope.matches(selector)) {
      return scope;
    }
    return scope?.querySelector(selector) || scope;
  }

  function collectProbedPopoverLinks(citation, beforePopovers, beforeAnchors) {
    const popovers = getCitationPopovers(citation);
    const popoverLinks = collectAnchorsLinks(popovers, { excludeHostApp: true, anchorsOnly: true });
    if (popoverLinks.length) {
      return { links: popoverLinks, containers: popovers };
    }
    const candidateSelector = `${CITATION_POPOVER_WRAPPER_SELECTOR}, aside, [data-testid*='source' i], [data-testid*='citation' i]`;
    const newContainers = [...document.querySelectorAll(candidateSelector)].filter((node) => {
      return !beforePopovers.has(node)
        && !node.contains(citation)
        && !citation.contains(node)
        && !node.closest(PLUGIN_UI_SELECTOR);
    });
    const newLinks = collectAnchorsLinks(newContainers, {
      excludeHostApp: true,
      excludeAnchors: beforeAnchors,
      anchorsOnly: true
    });
    if (newLinks.length) {
      return { links: newLinks, containers: newContainers };
    }
    const strayAnchors = [...document.querySelectorAll("a[href]")].filter((anchor) => {
      return !beforeAnchors.has(anchor) && !anchor.closest(PLUGIN_UI_SELECTOR) && !citation.contains(anchor);
    });
    if (strayAnchors.length) {
      const links = collectAnchorsLinks(strayAnchors, { excludeHostApp: true, anchorsOnly: true });
      if (links.length) {
        return { links, containers: newContainers };
      }
    }
    return { links: [], containers: newContainers };
  }

  function sleepMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForProbedLinks(citation, beforePopovers, beforeAnchors, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() <= deadline) {
      const result = collectProbedPopoverLinks(citation, beforePopovers, beforeAnchors);
      if (result.links.length) {
        return result;
      }
      await sleepMs(25);
    }
    return collectProbedPopoverLinks(citation, beforePopovers, beforeAnchors);
  }

  async function resolveCitationLinks(turn, request = {}) {
    if (!turn || !turn.isConnected) {
      return { ok: false, links: [] };
    }
    const entries = getTurnCitationEntries(turn);
    const matched = matchTurnCitationEntry(entries, request);
    if (!matched) {
      return { ok: false, links: [] };
    }
    const staticLinks = extractCitationLinks(matched.citation, getCitationPopovers(matched.citation));
    if (staticLinks.length) {
      return {
        ok: true,
        links: rankCitationLinksForLabel(staticLinks, matched.label).slice(0, 10)
      };
    }

    const trigger = getInteractiveCitationTrigger(matched);
    if (!trigger || !trigger.isConnected) {
      return { ok: false, links: [] };
    }

    const beforePopovers = new Set(document.querySelectorAll(`${CITATION_POPOVER_WRAPPER_SELECTOR}, aside, [data-testid*='source' i], [data-testid*='citation' i]`));
    const beforeAnchors = new Set(document.querySelectorAll("a[href]"));
    const wasHiddenTurn = isPluginHiddenTurn(turn);
    const openedContainers = [];
    let didClick = false;

    document.documentElement.classList.add(CITATION_PROBING_CLASS);
    if (wasHiddenTurn) {
      turn.classList.add(CITATION_PROBE_HOST_CLASS);
    }

    try {
      const rect = trigger.getBoundingClientRect();
      const eventInit = {
        bubbles: true,
        cancelable: true,
        clientX: Math.round(rect.left + rect.width / 2),
        clientY: Math.round(rect.top + rect.height / 2)
      };
      if (typeof PointerEvent === "function") {
        trigger.dispatchEvent(new PointerEvent("pointerover", eventInit));
        trigger.dispatchEvent(new PointerEvent("pointerenter", { ...eventInit, bubbles: false }));
      }
      trigger.dispatchEvent(new MouseEvent("mouseover", eventInit));
      trigger.dispatchEvent(new MouseEvent("mouseenter", { ...eventInit, bubbles: false }));
      if (typeof trigger.focus === "function") {
        trigger.focus({ preventScroll: true });
      }

      let probed = await waitForProbedLinks(matched.citation, beforePopovers, beforeAnchors, 200);
      openedContainers.push(...probed.containers);

      if (!probed.links.length) {
        didClick = true;
        if (typeof PointerEvent === "function") {
          trigger.dispatchEvent(new PointerEvent("pointerdown", eventInit));
        }
        trigger.dispatchEvent(new MouseEvent("mousedown", eventInit));
        if (typeof PointerEvent === "function") {
          trigger.dispatchEvent(new PointerEvent("pointerup", eventInit));
        }
        trigger.dispatchEvent(new MouseEvent("mouseup", eventInit));
        trigger.dispatchEvent(new MouseEvent("click", eventInit));

        probed = await waitForProbedLinks(matched.citation, beforePopovers, beforeAnchors, 260);
        openedContainers.push(...probed.containers);
      }

      const ranked = rankCitationLinksForLabel(probed.links, matched.label).slice(0, 10);
      return { ok: ranked.length > 0, links: ranked };
    } finally {
      try {
        if (typeof PointerEvent === "function") {
          trigger.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
          trigger.dispatchEvent(new PointerEvent("pointerleave", { bubbles: false }));
        }
        trigger.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
        trigger.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
        if (typeof trigger.blur === "function") {
          trigger.blur();
        }
        if (didClick || openedContainers.some((node) => node.isConnected)) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
          for (const container of uniqueElements(openedContainers)) {
            if (!container.isConnected) {
              continue;
            }
            const closeBtn = container.querySelector("button[aria-label*='close' i], button[aria-label*='关闭']");
            if (closeBtn && closeBtn.isConnected) {
              closeBtn.click();
            }
          }
        }
      } catch (_error) {
        // Ignore cleanup errors on detached host elements.
      }
      if (wasHiddenTurn) {
        turn.classList.remove(CITATION_PROBE_HOST_CLASS);
      }
      document.documentElement.classList.remove(CITATION_PROBING_CLASS);
    }
  }

  function getCitationIcons(citation, badge) {
    const collect = (scope) => [...scope.querySelectorAll("img")]
      .filter((img) => !img.closest(`${PLUGIN_UI_SELECTOR}, ${CITATION_POPOVER_SELECTOR}`)
        && !isHiddenWithinScope(img, scope));
    const scopeIcons = badge ? collect(badge) : [];
    const allIcons = citation && citation !== badge ? collect(citation) : scopeIcons;
    const candidates = allIcons.length > scopeIcons.length ? allIcons : scopeIcons;
    const resolved = candidates.filter((img) => Boolean(resolveSnapshotUrl(img.currentSrc || img.getAttribute("src") || "", img.baseURI)));
    return resolved.length ? resolved : candidates;
  }

  function normalizeWebCitations(snapshot, citations, clones, sources, format) {
    for (const entry of citations) {
      const citation = entry.target || entry;
      const clone = clones.get(citation);
      // In DOM order an outer pill replaces its nested native citation link.
      if (!clone || !snapshot.contains(clone)) {
        continue;
      }
      const popovers = getCitationPopovers(citation);
      popovers.forEach((panel) => clones.get(panel)?.remove());
      const badges = [...citation.querySelectorAll(CITATION_BADGE_SELECTOR)]
        .filter((node) => !node.closest(PLUGIN_UI_SELECTOR));
      const sourceBadge = badges.length === 1 ? badges[0] : citation;
      const icons = getCitationIcons(citation, sourceBadge);
      const label = readCitationText(sourceBadge) || formatCitationLabel(icons[0]?.getAttribute("alt")) || "来源";
      if (format === "text") {
        clone.replaceWith(document.createTextNode(`[${label}]`));
        continue;
      }
      const href = getCitationHref(citation, popovers);
      const insideAnchor = Boolean(clone.parentElement?.closest("a[href]"));
      const pill = document.createElement(href && !insideAnchor ? "a" : "span");
      pill.className = "cgqa-rich-citation";
      if (href && !insideAnchor) {
        pill.href = href;
        const title = citation.getAttribute("title") || entry.source?.getAttribute("title") || new URL(href).hostname;
        pill.title = title;
      }
      let appendedIcons = 0;
      for (const icon of icons) {
        if (appendedIcons >= 3) {
          break;
        }
        const src = getPortableImageSource(icon, clones.get(icon) || icon);
        if (!src) {
          continue;
        }
        const portableIcon = document.createElement("img");
        portableIcon.src = src;
        portableIcon.alt = "";
        pill.append(portableIcon);
        appendedIcons += 1;
      }
      pill.append(label);
      clone.replaceWith(pill);
    }
  }

  function formatLearningBlockLabel(learningType) {
    const raw = String(learningType || "").trim();
    if (!raw) {
      return "交互演示";
    }
    const upper = raw.toUpperCase();
    if (LEARNING_BLOCK_LABELS[upper]) {
      return LEARNING_BLOCK_LABELS[upper];
    }
    return raw
      .replace(/[_-]+/g, " ")
      .replace(/\b([a-z])/gi, (match) => match.toUpperCase())
      .trim() || "交互演示";
  }

  function isWithinScope(scope, node) {
    return Boolean(scope && node && (scope === node || scope.contains(node)));
  }

  function isButtonOnlyWrapper(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches("button, [role='button']")) {
      return true;
    }
    if (!node.querySelector("button, [role='button']")) {
      return false;
    }
    const clone = node.cloneNode(true);
    clone.querySelectorAll("button, [role='button'], script, style, svg, .sr-only, [hidden]").forEach((el) => el.remove());
    return !clone.textContent.trim() && !clone.querySelector("img, canvas, table, pre, p, h1, h2, h3, h4, h5, h6");
  }

  function hasProseOutsideWidgetPart(container, excludedChild) {
    const proseNodes = container.querySelectorAll("h1, h2, h3, h4, h5, h6, p, ul, ol, pre, table, blockquote");
    for (const node of proseNodes) {
      if (excludedChild && (node === excludedChild || excludedChild.contains(node))) {
        continue;
      }
      if (node.closest(".caption-panel, .control-panel, [data-input-selector-group]")) {
        continue;
      }
      return true;
    }
    return false;
  }

  function findStructuralLearningBlockShell(marker, scope) {
    let bestBlock = marker;
    let current = marker.parentElement;
    const hasPanelKind = (el, sel) => Boolean(el && el.querySelector(sel));
    while (current && isWithinScope(scope, current)) {
      if (current.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, main, article, section, body, ${PLUGIN_UI_SELECTOR}`)) {
        break;
      }
      if (hasProseOutsideWidgetPart(current, bestBlock)) {
        break;
      }
      const captionCount = current.querySelectorAll(".caption-panel").length;
      const controlCount = current.querySelectorAll(".control-panel").length;
      if (captionCount > 1 || controlCount > 1) {
        break;
      }
      const bestHasPanel = hasPanelKind(bestBlock, ".caption-panel, .control-panel, [data-input-selector-group]");
      const otherMarkers = [...current.querySelectorAll(LEARNING_BLOCK_STRUCTURAL_MARKER_SELECTOR)]
        .filter((other) => !other.closest(PLUGIN_UI_SELECTOR) && !bestBlock.contains(other) && !other.contains(bestBlock));
      if (otherMarkers.length > 0) {
        if (bestHasPanel) {
          break;
        }
        // A sibling widget owns its own caption/control panel under an
        // intermediate wrapper that excludes bestBlock. Sibling wide/narrow
        // stages inside ONE widget share the same caption/control panel.
        const otherOwnsPanel = otherMarkers.some((other) => {
          for (let anc = other.parentElement; anc && anc !== current; anc = anc.parentElement) {
            if (anc.contains(bestBlock)) {
              return false;
            }
            if (hasPanelKind(anc, ".caption-panel, .control-panel, [data-input-selector-group]")) {
              return true;
            }
          }
          return false;
        });
        if (otherOwnsPanel) {
          break;
        }
      }
      const addsCaption = !hasPanelKind(bestBlock, ".caption-panel") && hasPanelKind(current, ".caption-panel");
      const addsControl = !hasPanelKind(bestBlock, ".control-panel, [data-input-selector-group]")
        && hasPanelKind(current, ".control-panel, [data-input-selector-group]");
      if (addsCaption || addsControl) {
        bestBlock = current;
      }
      current = current.parentElement;
    }
    let shell = bestBlock;
    const parent = shell.parentElement;
    if (parent && isWithinScope(scope, parent)
      && !parent.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, main, article, section, body, ${PLUGIN_UI_SELECTOR}`)
      && !hasProseOutsideWidgetPart(parent, shell)) {
      const extraSiblings = [...parent.children].filter((child) => child !== shell && !isPluginQuoteControl(child));
      if (parent.hasAttribute("data-client-defined-widget")
        || (extraSiblings.length > 0 && extraSiblings.every(isButtonOnlyWrapper))) {
        shell = parent;
      }
    }
    return { shell, block: bestBlock };
  }

  function inferLearningBlockType(shell, block) {
    const attrNode = [block, shell, block?.querySelector?.("[data-conversation-learning-type]")]
      .find((node) => node && node.getAttribute && node.getAttribute("data-conversation-learning-type"));
    if (attrNode) {
      return String(attrNode.getAttribute("data-conversation-learning-type") || "").trim();
    }
    if (block?.querySelector?.("[data-quicksort-phase]")) {
      return "QUICKSORT";
    }
    const hintParts = [];
    const hintNodes = [
      block,
      block?.querySelector?.("[data-sort-bar-visualization]"),
      block?.querySelector?.("[role='img'][aria-label]"),
      block?.querySelector?.("[role='group'][aria-label]")
    ];
    for (const node of hintNodes) {
      if (!node || !node.getAttribute) {
        continue;
      }
      const aria = node.getAttribute("aria-label") || "";
      if (aria) {
        hintParts.push(aria);
      }
    }
    const hint = hintParts.join(" ");
    if (/\bbubble\s*sort\b|冒泡排序/i.test(hint)) {
      return "BUBBLE_SORT";
    }
    if (/\bquick\s*sort\b|快速排序/i.test(hint)) {
      return "QUICKSORT";
    }
    if (/\bmerge\s*sort\b|归并排序/i.test(hint)) {
      return "MERGE_SORT";
    }
    if (/\binsertion\s*sort\b|插入排序/i.test(hint)) {
      return "INSERTION_SORT";
    }
    if (/\bselection\s*sort\b|选择排序/i.test(hint)) {
      return "SELECTION_SORT";
    }
    if (/\bheap\s*sort\b|堆排序/i.test(hint)) {
      return "HEAP_SORT";
    }
    if (/\bshell\s*sort\b|希尔排序/i.test(hint)) {
      return "SHELL_SORT";
    }
    if (/\bbinary\s*search\b|二分查找/i.test(hint)) {
      return "BINARY_SEARCH";
    }
    return "";
  }

  function getTurnLearningBlocks(scope) {
    if (!scope || scope.nodeType !== Node.ELEMENT_NODE) {
      return [];
    }
    const entries = [];
    const seenShells = new Set();
    const explicitCandidates = queryElements(scope, LEARNING_BLOCK_EXPLICIT_SELECTOR)
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR));

    for (const node of explicitCandidates) {
      const explicitHost = node.closest(LEARNING_BLOCK_HOST_SELECTOR);
      let shell = explicitHost && isWithinScope(scope, explicitHost) ? explicitHost : node;
      if (!shell.matches(LEARNING_BLOCK_HOST_SELECTOR)) {
        const genericWidgetHost = shell.closest("[data-client-defined-widget]");
        if (genericWidgetHost && isWithinScope(scope, genericWidgetHost)
          && !genericWidgetHost.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)
          && !hasProseOutsideWidgetPart(genericWidgetHost, shell)) {
          shell = genericWidgetHost;
        } else {
          const parent = shell.parentElement;
          if (parent && isWithinScope(scope, parent)
            && !parent.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}, main, article, section, body, ${PLUGIN_UI_SELECTOR}`)
            && !hasProseOutsideWidgetPart(parent, shell)) {
            const extraSiblings = [...parent.children].filter((child) => child !== shell && !isPluginQuoteControl(child));
            if (extraSiblings.length > 0 && extraSiblings.every(isButtonOnlyWrapper)) {
              shell = parent;
            }
          }
        }
      }
      if (!isWithinScope(scope, shell) || seenShells.has(shell)) {
        continue;
      }
      seenShells.add(shell);
      const learningBlockAttrSelector = "[data-learning-block]:not([data-learning-block='false'])";
      const block = shell.querySelector(learningBlockAttrSelector)
        || (shell.matches(learningBlockAttrSelector) ? shell : null)
        || shell.querySelector("[data-conversation-learning-type]")
        || (shell.matches("[data-conversation-learning-type]") ? shell : null)
        || shell.querySelector("[data-conversation-component='learning']")
        || shell;
      entries.push({ shell, block });
    }

    const structuralMarkers = queryElements(scope, LEARNING_BLOCK_STRUCTURAL_MARKER_SELECTOR)
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR));
    for (const marker of structuralMarkers) {
      if (entries.some((entry) => entry.shell === marker || entry.shell.contains(marker))) {
        continue;
      }
      const resolved = findStructuralLearningBlockShell(marker, scope);
      if (!resolved || !isWithinScope(scope, resolved.shell) || seenShells.has(resolved.shell)) {
        continue;
      }
      seenShells.add(resolved.shell);
      entries.push(resolved);
    }

    const outermost = entries.filter((entry) => !entries.some((other) => other !== entry && other.shell.contains(entry.shell)));
    return outermost.sort((a, b) => {
      if (a.shell === b.shell) {
        return 0;
      }
      return a.shell.compareDocumentPosition(b.shell) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1;
    });
  }

  function getLearningBlockContexts(root) {
    const turn = root?.closest?.(TURN_SELECTOR) || root;
    const turnEntries = turn && turn !== root ? getTurnLearningBlocks(turn) : null;
    const entries = getTurnLearningBlocks(root);
    return entries.map((entry, localIndex) => {
      const turnIndex = turnEntries
        ? turnEntries.findIndex((item) => item.block === entry.block || item.shell === entry.shell || item.shell.contains(entry.block))
        : localIndex;
      return {
        ...entry,
        widgetIndex: turnIndex >= 0 ? turnIndex : localIndex,
        learningType: inferLearningBlockType(entry.shell, entry.block)
      };
    });
  }

  function hasInteractiveWidgets(root = document) {
    const candidates = root.querySelectorAll(`${LEARNING_BLOCK_EXPLICIT_SELECTOR}, ${LEARNING_BLOCK_STRUCTURAL_MARKER_SELECTOR}`);
    for (const node of candidates) {
      if (!node.closest(PLUGIN_UI_SELECTOR) && isInActivePageBranch(node)) {
        return true;
      }
    }
    return false;
  }

  function hashStringFnv1a(value) {
    let hash = 2166136261;
    const str = String(value || "");
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function roundSvgCoord(value) {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.round(value * 100) / 100;
  }

  function normalizeComputedColor(raw) {
    const text = String(raw || "").trim();
    if (!text || text === "transparent" || text === "none") {
      return "";
    }
    if (normalizedColorCache.has(text)) {
      return normalizedColorCache.get(text);
    }
    let result = "";
    const rgbaMatch = text.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i);
    if (rgbaMatch) {
      const r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]))));
      const g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]))));
      const b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]))));
      const a = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
      if (a > 0.002) {
        result = a >= 0.998 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
      }
    } else {
      const srgbMatch = text.match(/^color\(\s*srgb\s+([+-]?[\d.]+)\s+([+-]?[\d.]+)\s+([+-]?[\d.]+)(?:\s*\/\s*([+-]?[\d.]+%?))?\s*\)$/i);
      if (srgbMatch) {
        const r = Math.max(0, Math.min(255, Math.round(Number(srgbMatch[1]) * 255)));
        const g = Math.max(0, Math.min(255, Math.round(Number(srgbMatch[2]) * 255)));
        const b = Math.max(0, Math.min(255, Math.round(Number(srgbMatch[3]) * 255)));
        let a = 1;
        if (srgbMatch[4] !== undefined) {
          a = srgbMatch[4].endsWith("%") ? parseFloat(srgbMatch[4]) / 100 : parseFloat(srgbMatch[4]);
        }
        if (Number.isFinite(a) && a > 0.002) {
          result = a >= 0.998 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
        }
      } else {
        try {
          if (!colorProbeContext) {
            const probeCanvas = document.createElement("canvas");
            probeCanvas.width = 1;
            probeCanvas.height = 1;
            colorProbeContext = probeCanvas.getContext("2d", { willReadFrequently: true });
          }
          if (colorProbeContext) {
            colorProbeContext.clearRect(0, 0, 1, 1);
            colorProbeContext.fillStyle = "rgba(0, 0, 0, 0)";
            colorProbeContext.fillStyle = text;
            colorProbeContext.fillRect(0, 0, 1, 1);
            const data = colorProbeContext.getImageData(0, 0, 1, 1).data;
            const a = data[3] / 255;
            if (a > 0.002) {
              result = a >= 0.998
                ? `rgb(${data[0]}, ${data[1]}, ${data[2]})`
                : `rgba(${data[0]}, ${data[1]}, ${data[2]}, ${Math.round(a * 1000) / 1000})`;
            }
          }
        } catch (_error) {
          result = "";
        }
      }
    }
    if (normalizedColorCache.size > 256) {
      normalizedColorCache.clear();
    }
    normalizedColorCache.set(text, result);
    return result;
  }

  function normalizeSvgFontWeight(raw) {
    const text = String(raw || "").trim().toLowerCase();
    if (/^(?:100|200|300|400|500|600|700|800|900|normal|bold)$/.test(text)) {
      return text;
    }
    const num = parseInt(text, 10);
    if (Number.isFinite(num)) {
      const clamped = Math.max(100, Math.min(900, Math.round(num / 100) * 100));
      return String(clamped);
    }
    return "normal";
  }

  function normalizeSvgFontFamily(raw) {
    const text = String(raw || "").toLowerCase();
    if (/\bmono|courier|consolas|menlo|fira code|jetbrains/i.test(text)) {
      return "monospace";
    }
    if (/\bserif\b/i.test(text) && !/\bsans-serif\b/i.test(text)) {
      return "serif";
    }
    return "sans-serif";
  }

  function buildRoundedRectPath(x, y, w, h, rtl, rtr, rbr, rbl) {
    const maxR = Math.max(0, Math.min(w / 2, h / 2));
    const tl = Math.max(0, Math.min(rtl, maxR));
    const tr = Math.max(0, Math.min(rtr, maxR));
    const br = Math.max(0, Math.min(rbr, maxR));
    const bl = Math.max(0, Math.min(rbl, maxR));
    const r = roundSvgCoord;
    return [
      `M ${r(x + tl)} ${r(y)}`,
      `L ${r(x + w - tr)} ${r(y)}`,
      tr > 0 ? `A ${r(tr)} ${r(tr)} 0 0 1 ${r(x + w)} ${r(y + tr)}` : "",
      `L ${r(x + w)} ${r(y + h - br)}`,
      br > 0 ? `A ${r(br)} ${r(br)} 0 0 1 ${r(x + w - br)} ${r(y + h)}` : "",
      `L ${r(x + bl)} ${r(y + h)}`,
      bl > 0 ? `A ${r(bl)} ${r(bl)} 0 0 1 ${r(x)} ${r(y + h - bl)}` : "",
      `L ${r(x)} ${r(y + tl)}`,
      tl > 0 ? `A ${r(tl)} ${r(tl)} 0 0 1 ${r(x + tl)} ${r(y)}` : "",
      "Z"
    ].filter(Boolean).join(" ");
  }

  function buildOpenTopRoundedPath(x, y, w, h, rtl, rtr) {
    const maxR = Math.max(0, Math.min(w / 2, h));
    const tl = Math.max(0, Math.min(rtl, maxR));
    const tr = Math.max(0, Math.min(rtr, maxR));
    const r = roundSvgCoord;
    return [
      `M ${r(x)} ${r(y + h)}`,
      `L ${r(x)} ${r(y + tl)}`,
      tl > 0 ? `A ${r(tl)} ${r(tl)} 0 0 1 ${r(x + tl)} ${r(y)}` : "",
      `L ${r(x + w - tr)} ${r(y)}`,
      tr > 0 ? `A ${r(tr)} ${r(tr)} 0 0 1 ${r(x + w)} ${r(y + tr)}` : "",
      `L ${r(x + w)} ${r(y + h)}`
    ].filter(Boolean).join(" ");
  }

  function splitCssTopLevelTokens(input) {
    const tokens = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (ch === "(") {
        if (start < 0) start = i;
        depth += 1;
      } else if (ch === ")") {
        depth = Math.max(0, depth - 1);
      } else if (/\s/.test(ch) && depth === 0) {
        if (start >= 0) {
          tokens.push(input.slice(start, i));
          start = -1;
        }
      } else if (start < 0) {
        start = i;
      }
    }
    if (start >= 0) {
      tokens.push(input.slice(start));
    }
    return tokens;
  }

  function parseRingShadows(rawBoxShadow) {
    const text = String(rawBoxShadow || "").trim();
    if (!text || text === "none") {
      return [];
    }
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === "," && depth === 0) {
        parts.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(text.slice(start).trim());
    const rings = [];
    for (const part of parts) {
      if (!part) {
        continue;
      }
      const tokens = splitCssTopLevelTokens(part);
      let inset = false;
      const lengths = [];
      const colorTokens = [];
      for (const token of tokens) {
        if (/^inset$/i.test(token)) {
          inset = true;
        } else if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px)?$/i.test(token)) {
          lengths.push(parseFloat(token) || 0);
        } else {
          colorTokens.push(token);
        }
      }
      if (lengths.length < 4) {
        continue;
      }
      const [ox, oy, blur, spread] = lengths;
      if (Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5 || Math.abs(blur) > 0.5 || spread <= 0) {
        continue;
      }
      const color = normalizeComputedColor(colorTokens.join(" ").trim());
      if (color) {
        rings.push({ width: spread, color, inset });
      }
    }
    return rings;
  }

  function createSvgBoxShape(x, y, w, h, radii, attrs) {
    const [rtl, rtr, rbr, rbl] = radii;
    const sameCorners = Math.abs(rtl - rtr) < 0.25 && Math.abs(rtr - rbr) < 0.25 && Math.abs(rbr - rbl) < 0.25;
    let shape;
    if (sameCorners) {
      shape = document.createElementNS(SVG_NS, "rect");
      shape.setAttribute("x", String(roundSvgCoord(x)));
      shape.setAttribute("y", String(roundSvgCoord(y)));
      shape.setAttribute("width", String(roundSvgCoord(Math.max(0, w))));
      shape.setAttribute("height", String(roundSvgCoord(Math.max(0, h))));
      const clampedR = Math.max(0, Math.min(rtl, w / 2, h / 2));
      if (clampedR > 0.2) {
        shape.setAttribute("rx", String(roundSvgCoord(clampedR)));
        shape.setAttribute("ry", String(roundSvgCoord(clampedR)));
      }
    } else {
      shape = document.createElementNS(SVG_NS, "path");
      shape.setAttribute("d", buildRoundedRectPath(x, y, Math.max(0, w), Math.max(0, h), rtl, rtr, rbr, rbl));
    }
    Object.entries(attrs).forEach(([key, val]) => {
      if (val !== "" && val !== undefined && val !== null) {
        shape.setAttribute(key, String(val));
      }
    });
    return shape;
  }

  function measureTextLines(textNode, fontSize) {
    const raw = textNode.nodeValue || "";
    if (!raw.trim()) {
      return [];
    }
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0.5 && rect.height > 0.5);
    if (!rects.length) {
      return [];
    }
    const lineThreshold = Math.max(4, fontSize * 0.45);
    const lineBands = [];
    for (const rect of rects) {
      const existing = lineBands.find((band) => Math.abs(band.top - rect.top) <= lineThreshold);
      if (existing) {
        existing.left = Math.min(existing.left, rect.left);
        existing.right = Math.max(existing.right, rect.right);
        existing.top = Math.min(existing.top, rect.top);
        existing.bottom = Math.max(existing.bottom, rect.bottom);
      } else {
        lineBands.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
      }
    }
    if (lineBands.length <= 1) {
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) {
        return [];
      }
      const firstNonWs = raw.search(/\S/);
      let lastNonWs = raw.length;
      while (lastNonWs > firstNonWs && /\s/.test(raw[lastNonWs - 1])) {
        lastNonWs -= 1;
      }
      if (firstNonWs >= 0 && lastNonWs > firstNonWs) {
        range.setStart(textNode, firstNonWs);
        range.setEnd(textNode, lastNonWs);
        const trimmedRect = range.getBoundingClientRect();
        if (trimmedRect.width > 0.5 && trimmedRect.height > 0.5) {
          return [{ text, rect: trimmedRect }];
        }
      }
      return [{ text, rect: lineBands[0] }];
    }
    // Split multi-line text node by finding where character rects advance to a new visual line.
    const charRange = document.createRange();
    const getCharTop = (index) => {
      if (index < 0 || index >= raw.length) {
        return NaN;
      }
      charRange.setStart(textNode, index);
      charRange.setEnd(textNode, Math.min(raw.length, index + 1));
      const r = charRange.getBoundingClientRect();
      return r.width > 0 || r.height > 0 ? r.top : NaN;
    };
    const probeVisualTopNear = (index, minIdx, maxIdx) => {
      const direct = getCharTop(index);
      if (Number.isFinite(direct)) {
        return { idx: index, top: direct };
      }
      for (let step = 1; index - step >= minIdx || index + step < maxIdx; step += 1) {
        if (index - step >= minIdx) {
          const leftTop = getCharTop(index - step);
          if (Number.isFinite(leftTop)) {
            return { idx: index - step, top: leftTop };
          }
        }
        if (index + step < maxIdx) {
          const rightTop = getCharTop(index + step);
          if (Number.isFinite(rightTop)) {
            return { idx: index + step, top: rightTop };
          }
        }
      }
      return null;
    };
    const segments = [];
    let cursor = 0;
    while (cursor < raw.length) {
      while (cursor < raw.length && /\s/.test(raw[cursor])) {
        cursor += 1;
      }
      if (cursor >= raw.length) {
        break;
      }
      const lineTop = getCharTop(cursor);
      if (!Number.isFinite(lineTop)) {
        cursor += 1;
        continue;
      }
      let low = cursor + 1;
      let high = raw.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const probed = probeVisualTopNear(mid, low, high);
        if (!probed) {
          low = high;
          break;
        }
        if (Math.abs(probed.top - lineTop) > lineThreshold && probed.top > lineTop) {
          high = probed.idx;
        } else {
          low = probed.idx + 1;
        }
      }
      const end = Math.max(cursor + 1, low);
      let trimEnd = end;
      while (trimEnd > cursor && /\s/.test(raw[trimEnd - 1])) {
        trimEnd -= 1;
      }
      const chunk = raw.slice(cursor, trimEnd).replace(/\s+/g, " ").trim();
      if (chunk) {
        charRange.setStart(textNode, cursor);
        charRange.setEnd(textNode, trimEnd);
        const segRect = charRange.getBoundingClientRect();
        if (segRect.width > 0.5 && segRect.height > 0.5) {
          segments.push({ text: chunk, rect: segRect });
        }
      }
      cursor = end;
    }
    return segments;
  }

  function cloneInlineSvgIntoGroup(sourceSvg, targetRect, originX, originY) {
    if (!sourceSvg || sourceSvg.querySelector("use")) {
      return null;
    }
    const vbAttr = (sourceSvg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    let vbX = 0;
    let vbY = 0;
    let vbW = targetRect.width;
    let vbH = targetRect.height;
    if (vbAttr.length === 4 && vbAttr.every((n) => Number.isFinite(n)) && vbAttr[2] > 0 && vbAttr[3] > 0) {
      [vbX, vbY, vbW, vbH] = vbAttr;
    }
    const rawSx = vbW > 0 ? targetRect.width / vbW : 1;
    const rawSy = vbH > 0 ? targetRect.height / vbH : 1;
    const par = String(sourceSvg.getAttribute("preserveAspectRatio") || "").trim().toLowerCase();
    const uniform = par !== "none";
    const sx = uniform ? Math.min(rawSx, rawSy) : rawSx;
    const sy = uniform ? Math.min(rawSx, rawSy) : rawSy;
    const padX = uniform ? (targetRect.width - vbW * sx) / 2 : 0;
    const padY = uniform ? (targetRect.height - vbH * sy) / 2 : 0;
    const group = document.createElementNS(SVG_NS, "g");
    const tx = roundSvgCoord(targetRect.left - originX + padX - vbX * sx);
    const ty = roundSvgCoord(targetRect.top - originY + padY - vbY * sy);
    group.setAttribute("transform", `translate(${tx}, ${ty}) scale(${roundSvgCoord(sx)}, ${roundSvgCoord(sy)})`);
    const cloned = sourceSvg.cloneNode(true);
    const origChildren = queryElements(sourceSvg, "*");
    const cloneChildren = queryElements(cloned, "*");
    const hiddenNodes = [];
    cloneChildren.forEach((node, idx) => {
      const orig = origChildren[idx];
      if (!orig) {
        return;
      }
      const computed = orig.isConnected ? getComputedStyle(orig) : null;
      if (orig.matches("script, style, [hidden], .sr-only")
        || (computed && (computed.display === "none" || computed.visibility === "hidden" || parseFloat(computed.opacity) <= 0.01))) {
        hiddenNodes.push(node);
        return;
      }
      for (const attr of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "fill-opacity", "stroke-opacity", "font-size", "font-weight", "font-family", "text-anchor", "dominant-baseline"]) {
        if (attr === "fill" || attr === "stroke") {
          // Prefer computed style FIRST so CSS var(--...), currentColor, and
          // CSS Color 4 values resolve cleanly before sanitization.
          const computedVal = computed?.getPropertyValue(attr) || "";
          const explicitVal = orig.style?.getPropertyValue(attr) || orig.getAttribute(attr) || "";
          const raw = computedVal || explicitVal;
          const norm = normalizeComputedColor(raw) || (computedVal && explicitVal ? normalizeComputedColor(explicitVal) : "");
          if (norm) {
            node.setAttribute(attr, norm);
          } else if (raw === "none" || explicitVal === "none") {
            node.setAttribute(attr, "none");
          } else {
            node.removeAttribute(attr);
          }
          continue;
        }
        const computedVal = computed?.getPropertyValue(attr) || "";
        const explicitVal = orig.style?.getPropertyValue(attr) || orig.getAttribute(attr) || "";
        const raw = (explicitVal && !/\bvar\(/i.test(explicitVal)) ? explicitVal : (computedVal || explicitVal);
        if (attr === "font-weight" && raw) {
          node.setAttribute(attr, normalizeSvgFontWeight(raw));
        } else if (attr === "font-family" && raw) {
          node.setAttribute(attr, normalizeSvgFontFamily(raw));
        } else if (raw) {
          node.setAttribute(attr, raw);
        }
      }
      if (!node.getAttribute("transform") && computed && computed.transform && computed.transform !== "none"
        && /^matrix\(/i.test(computed.transform)) {
        node.setAttribute("transform", computed.transform);
      }
      node.removeAttribute("class");
      node.removeAttribute("style");
    });
    hiddenNodes.forEach((node) => node.remove());
    while (cloned.firstChild) {
      group.append(cloned.firstChild);
    }
    return group;
  }

  function isSkippableWidgetStageElement(node, cs) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return true;
    }
    if (node.matches("script, style, noscript, template, iframe, [hidden], .sr-only, .katex-mathml, annotation, annotation-xml, [data-widget-share-button], button[aria-label='共享'], button[aria-label='分享'], button[aria-label='Share' i], button[aria-label='提供反馈'], button[aria-label*='feedback' i], button[title='共享'], button[title='分享'], button[title='Share' i], [data-testid*='share' i], [data-testid*='feedback' i], [data-input-selector-label-measure], [data-input-selector-overflow-measure], [data-input-selector-discrete-width-measure]")
      || node.matches(PLUGIN_UI_SELECTOR)) {
      return true;
    }
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) <= 0.01) {
      return true;
    }
    if (/^rect\(\s*[01]px\s*,\s*[01]px\s*,\s*[01]px\s*,\s*[01]px\s*\)$/i.test(cs.clip || "")
      || cs.clipPath === "inset(50%)") {
      return true;
    }
    return false;
  }

  function isClippedInvisibleWidgetRect(rect, cs) {
    const overflowHidden = /^(?:hidden|clip)$/.test(cs.overflow || "");
    const overflowXHidden = overflowHidden || /^(?:hidden|clip)$/.test(cs.overflowX || "");
    const overflowYHidden = overflowHidden || /^(?:hidden|clip)$/.test(cs.overflowY || "");
    if ((rect.width < 0.5 && overflowXHidden) || (rect.height < 0.5 && overflowYHidden)) {
      return true;
    }
    if (overflowHidden && rect.width <= 2 && rect.height <= 2) {
      return true;
    }
    return false;
  }

  function renderLearningStageToSvg(stage, ariaLabel = "") {
    if (!stage) {
      return null;
    }
    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width < 120 || stageRect.height < 48) {
      return null;
    }

    // Measure content bounds while caching computed style & layout rects for the
    // subsequent SVG walk so interactive drags / Play frames don't query twice.
    let minContentTop = stageRect.bottom;
    let maxContentBottom = stageRect.top;
    const styleCache = new Map();
    const rectCache = new Map();
    const getCachedStyle = (el) => {
      let cached = styleCache.get(el);
      if (!cached) {
        cached = getComputedStyle(el);
        styleCache.set(el, cached);
      }
      return cached;
    };
    const getCachedRect = (el) => {
      let cached = rectCache.get(el);
      if (!cached) {
        cached = el.getBoundingClientRect();
        rectCache.set(el, cached);
      }
      return cached;
    };
    const probeNodes = queryElements(stage, "*");
    for (const el of probeNodes) {
      const cs = getCachedStyle(el);
      if (isSkippableWidgetStageElement(el, cs) || cs.display === "contents" || cs.pointerEvents === "none") {
        continue;
      }
      const r = getCachedRect(el);
      if (isClippedInvisibleWidgetRect(r, cs) || (r.width < 0.5 && r.height < 0.5)) {
        continue;
      }
      if (r.width >= 1 && r.height >= 1 && r.height < stageRect.height - 2) {
        minContentTop = Math.min(minContentTop, r.top);
        maxContentBottom = Math.max(maxContentBottom, r.bottom);
      }
    }
    let padTop = 0;
    if (minContentTop < stageRect.top) {
      padTop = Math.min(64, Math.max(14, Math.ceil(stageRect.top - minContentTop) + 8));
    } else if (minContentTop < stageRect.bottom && (minContentTop - stageRect.top) < 10) {
      padTop = 14;
    }
    let padBottom = 0;
    if (maxContentBottom > stageRect.bottom) {
      padBottom = Math.min(64, Math.max(14, Math.ceil(maxContentBottom - stageRect.bottom) + 8));
    } else if (maxContentBottom > stageRect.top && (stageRect.bottom - maxContentBottom) < 10) {
      padBottom = 14;
    }

    const width = Math.ceil(stageRect.width);
    const height = Math.ceil(stageRect.height + padTop + padBottom);
    const originX = stageRect.left;
    const originY = stageRect.top - padTop;

    // Resolve stage background color (falls back to clean card surface).
    let stageBg = normalizeComputedColor(getComputedStyle(stage).backgroundColor);
    if (!stageBg) {
      const bgLayer = stage.querySelector(".bg-surface-card, [class*='bg-surface']");
      if (bgLayer) {
        stageBg = normalizeComputedColor(getComputedStyle(bgLayer).backgroundColor);
      }
    }
    if (!stageBg) {
      const hostScheme = globalThis.CGQATheme && typeof CGQATheme.detectHostColorScheme === "function"
        ? CGQATheme.detectHostColorScheme()
        : "";
      stageBg = hostScheme === "dark" ? "rgb(33, 33, 33)" : "rgb(255, 255, 255)";
    }

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("role", "img");
    if (ariaLabel) {
      svg.setAttribute("aria-label", ariaLabel.slice(0, 400));
    }

    const bgRect = document.createElementNS(SVG_NS, "rect");
    bgRect.setAttribute("x", "0");
    bgRect.setAttribute("y", "0");
    bgRect.setAttribute("width", String(width));
    bgRect.setAttribute("height", String(height));
    bgRect.setAttribute("fill", stageBg);
    svg.append(bgRect);

    let shapeCount = 1;
    let visualShapeCount = 0;
    let textShapeCount = 0;
    let drewMeaningfulContent = false;

    const walk = (element, inheritedOpacity = 1) => {
      if (!element || shapeCount >= MAX_WIDGET_SVG_SHAPES) {
        return;
      }
      const cs = getCachedStyle(element);
      if (isSkippableWidgetStageElement(element, cs)) {
        return;
      }
      const ownOpacity = parseFloat(cs.opacity);
      const opacity = Number.isFinite(ownOpacity) ? inheritedOpacity * ownOpacity : inheritedOpacity;
      if (opacity <= 0.01) {
        return;
      }
      if (cs.display === "contents") {
        for (const child of element.childNodes) {
          if (child.nodeType === Node.ELEMENT_NODE) {
            walk(child, opacity);
          }
        }
        return;
      }

      const rect = getCachedRect(element);
      if (isClippedInvisibleWidgetRect(rect, cs)) {
        return;
      }
      const hasDrawableBox = rect.width >= 0.5 || rect.height >= 0.5;

      if (hasDrawableBox && element.namespaceURI === SVG_NS && element.localName === "svg") {
        const embedded = cloneInlineSvgIntoGroup(element, rect, originX, originY);
        if (embedded) {
          if (opacity < 0.99) {
            embedded.setAttribute("opacity", String(roundSvgCoord(opacity)));
          }
          svg.append(embedded);
          shapeCount += 1;
          visualShapeCount += 1;
          drewMeaningfulContent = true;
        }
        return;
      }

      const x = rect.left - originX;
      const y = rect.top - originY;
      const w = rect.width;
      const h = rect.height;
      const opacityAttr = opacity < 0.99 ? String(roundSvgCoord(opacity)) : "";

      if (hasDrawableBox) {
        const bg = normalizeComputedColor(cs.backgroundColor);
        const isFullBleedStageBg = bg === stageBg && Math.abs(w - stageRect.width) <= 2 && Math.abs(h - stageRect.height) <= 2;

        const sideBorder = (widthProp, styleProp, colorProp) => {
          const styleVal = cs[styleProp];
          if (!styleVal || styleVal === "none" || styleVal === "hidden") {
            return { width: 0, color: "", style: "none" };
          }
          const bw = parseFloat(cs[widthProp]) || 0;
          const color = bw > 0 ? normalizeComputedColor(cs[colorProp]) : "";
          return { width: color ? bw : 0, color, style: styleVal };
        };
        const bt = sideBorder("borderTopWidth", "borderTopStyle", "borderTopColor");
        const br = sideBorder("borderRightWidth", "borderRightStyle", "borderRightColor");
        const bb = sideBorder("borderBottomWidth", "borderBottomStyle", "borderBottomColor");
        const bl = sideBorder("borderLeftWidth", "borderLeftStyle", "borderLeftColor");

        const radii = [
          parseFloat(cs.borderTopLeftRadius) || 0,
          parseFloat(cs.borderTopRightRadius) || 0,
          parseFloat(cs.borderBottomRightRadius) || 0,
          parseFloat(cs.borderBottomLeftRadius) || 0
        ];

        const hasUniformBorder = bt.width > 0 && br.width > 0 && bb.width > 0 && bl.width > 0
          && bt.color === br.color && br.color === bb.color && bb.color === bl.color
          && Math.max(bt.width, br.width, bb.width, bl.width) - Math.min(bt.width, br.width, bb.width, bl.width) < 0.5;
        const hasThreeSidedTopBorder = !hasUniformBorder
          && bt.width > 0 && br.width > 0 && bl.width > 0 && bb.width === 0
          && bt.color === br.color && br.color === bl.color
          && Math.max(bt.width, br.width, bl.width) - Math.min(bt.width, br.width, bl.width) < 0.5
          && (radii[0] > 0.2 || radii[1] > 0.2);
        const hasAnyBorder = bt.width > 0 || br.width > 0 || bb.width > 0 || bl.width > 0;
        const ringShadows = w > 0.5 && h > 0.5 ? parseRingShadows(cs.boxShadow) : [];
        const singleInsetRing = !hasAnyBorder && ringShadows.length === 1 && ringShadows[0].inset ? ringShadows[0] : null;
        const extraRings = singleInsetRing ? [] : ringShadows;
        const hasFill = Boolean(bg && !isFullBleedStageBg && w > 0.5 && h > 0.5);

        if ((hasUniformBorder || singleInsetRing) && w > 0.5 && h > 0.5) {
          const bw = Math.max(0.75, roundSvgCoord(hasUniformBorder ? bt.width : singleInsetRing.width));
          const borderColor = hasUniformBorder ? bt.color : singleInsetRing.color;
          const inset = bw / 2;
          const shapeAttrs = {
            fill: hasFill ? bg : "none",
            stroke: borderColor,
            "stroke-width": String(bw),
            opacity: opacityAttr
          };
          if (hasUniformBorder && bt.style === "dashed") {
            shapeAttrs["stroke-dasharray"] = "4 3";
          } else if (hasUniformBorder && bt.style === "dotted") {
            shapeAttrs["stroke-dasharray"] = "1.5 2";
          }
          svg.append(createSvgBoxShape(
            x + inset,
            y + inset,
            Math.max(0, w - bw),
            Math.max(0, h - bw),
            radii.map((rad) => Math.max(0, rad - inset)),
            shapeAttrs
          ));
          shapeCount += 1;
          visualShapeCount += 1;
          drewMeaningfulContent = true;
        } else if (hasThreeSidedTopBorder && w > 0.5 && h > 0.5) {
          if (hasFill) {
            svg.append(createSvgBoxShape(x, y, w, h, radii, {
              fill: bg,
              stroke: "none",
              opacity: opacityAttr
            }));
            shapeCount += 1;
            visualShapeCount += 1;
            drewMeaningfulContent = true;
          }
          if (shapeCount < MAX_WIDGET_SVG_SHAPES) {
            const bw = Math.max(0.75, roundSvgCoord(bt.width));
            const inset = bw / 2;
            const borderPath = document.createElementNS(SVG_NS, "path");
            borderPath.setAttribute("d", buildOpenTopRoundedPath(
              x + inset,
              y + inset,
              Math.max(0, w - bw),
              Math.max(0, h - inset),
              Math.max(0, radii[0] - inset),
              Math.max(0, radii[1] - inset)
            ));
            borderPath.setAttribute("fill", "none");
            borderPath.setAttribute("stroke", bt.color);
            borderPath.setAttribute("stroke-width", String(bw));
            if (bt.style === "dashed") {
              borderPath.setAttribute("stroke-dasharray", "4 3");
            } else if (bt.style === "dotted") {
              borderPath.setAttribute("stroke-dasharray", "1.5 2");
            }
            if (opacityAttr) {
              borderPath.setAttribute("opacity", opacityAttr);
            }
            svg.append(borderPath);
            shapeCount += 1;
            visualShapeCount += 1;
            drewMeaningfulContent = true;
          }
        } else {
          if (hasFill) {
            svg.append(createSvgBoxShape(x, y, w, h, radii, {
              fill: bg,
              stroke: "none",
              opacity: opacityAttr
            }));
            shapeCount += 1;
            visualShapeCount += 1;
            drewMeaningfulContent = true;
          }
          const addSideLine = (x1, y1, x2, y2, border) => {
            if (!border.width || !border.color || shapeCount >= MAX_WIDGET_SVG_SHAPES) {
              return;
            }
            const line = document.createElementNS(SVG_NS, "line");
            line.setAttribute("x1", String(roundSvgCoord(x1)));
            line.setAttribute("y1", String(roundSvgCoord(y1)));
            line.setAttribute("x2", String(roundSvgCoord(x2)));
            line.setAttribute("y2", String(roundSvgCoord(y2)));
            line.setAttribute("stroke", border.color);
            line.setAttribute("stroke-width", String(Math.max(0.75, roundSvgCoord(border.width))));
            if (border.style === "dashed") {
              line.setAttribute("stroke-dasharray", "4 3");
            }
            if (opacityAttr) {
              line.setAttribute("opacity", opacityAttr);
            }
            svg.append(line);
            shapeCount += 1;
            visualShapeCount += 1;
            drewMeaningfulContent = true;
          };
          addSideLine(x, y + bt.width / 2, x + w, y + bt.width / 2, bt);
          addSideLine(x + w - br.width / 2, y, x + w - br.width / 2, y + h, br);
          addSideLine(x, y + h - bb.width / 2, x + w, y + h - bb.width / 2, bb);
          addSideLine(x + bl.width / 2, y, x + bl.width / 2, y + h, bl);
        }

        for (const ring of extraRings) {
          if (shapeCount >= MAX_WIDGET_SVG_SHAPES) {
            break;
          }
          const sw = Math.max(0.75, roundSvgCoord(ring.width));
          const half = sw / 2;
          const rx = ring.inset ? x + half : x - half;
          const ry = ring.inset ? y + half : y - half;
          const rw = ring.inset ? Math.max(0, w - sw) : w + sw;
          const rh = ring.inset ? Math.max(0, h - sw) : h + sw;
          const ringRadii = ring.inset
            ? radii.map((rad) => Math.max(0, rad - half))
            : radii.map((rad) => (rad > 0.2 ? rad + half : 0));
          svg.append(createSvgBoxShape(rx, ry, rw, rh, ringRadii, {
            fill: "none",
            stroke: ring.color,
            "stroke-width": String(sw),
            opacity: opacityAttr
          }));
          shapeCount += 1;
          visualShapeCount += 1;
          drewMeaningfulContent = true;
        }

        const outlineStyle = cs.outlineStyle;
        const outlineWidth = outlineStyle && outlineStyle !== "none" && outlineStyle !== "hidden"
          ? (parseFloat(cs.outlineWidth) || 0)
          : 0;
        const outlineColor = outlineWidth > 0 ? normalizeComputedColor(cs.outlineColor) : "";
        if (outlineColor && w > 0.5 && h > 0.5 && shapeCount < MAX_WIDGET_SVG_SHAPES) {
          const ow = Math.max(0.75, roundSvgCoord(outlineWidth));
          const offset = (parseFloat(cs.outlineOffset) || 0) + ow / 2;
          const outlineAttrs = {
            fill: "none",
            stroke: outlineColor,
            "stroke-width": String(ow),
            opacity: opacityAttr
          };
          if (outlineStyle === "dashed") {
            outlineAttrs["stroke-dasharray"] = "4 3";
          } else if (outlineStyle === "dotted") {
            outlineAttrs["stroke-dasharray"] = "1.5 2";
          }
          svg.append(createSvgBoxShape(
            x - offset,
            y - offset,
            Math.max(0, w + offset * 2),
            Math.max(0, h + offset * 2),
            radii.map((rad) => (rad > 0.2 ? Math.max(0, rad + offset) : 0)),
            outlineAttrs
          ));
          shapeCount += 1;
          visualShapeCount += 1;
          drewMeaningfulContent = true;
        }
      }

      const fontSize = Math.max(9, Math.min(48, parseFloat(cs.fontSize) || 12));
      const fontWeight = normalizeSvgFontWeight(cs.fontWeight);
      const fontFamily = normalizeSvgFontFamily(cs.fontFamily);
      const rawTextColor = String(cs.color || "").trim();
      const textColor = rawTextColor ? normalizeComputedColor(rawTextColor) : "currentColor";

      for (const child of element.childNodes) {
        if (shapeCount >= MAX_WIDGET_SVG_SHAPES) {
          break;
        }
        if (child.nodeType === Node.TEXT_NODE) {
          if (!textColor) {
            continue;
          }
          const lines = measureTextLines(child, fontSize);
          for (const line of lines) {
            if (shapeCount >= MAX_WIDGET_SVG_SHAPES) {
              break;
            }
            const cx = (line.rect.left + line.rect.right) / 2 - originX;
            const cy = (line.rect.top + line.rect.bottom) / 2 - originY;
            const textEl = document.createElementNS(SVG_NS, "text");
            textEl.setAttribute("x", String(roundSvgCoord(cx)));
            textEl.setAttribute("y", String(roundSvgCoord(cy)));
            textEl.setAttribute("text-anchor", "middle");
            textEl.setAttribute("dominant-baseline", "central");
            textEl.setAttribute("font-size", `${roundSvgCoord(fontSize)}px`);
            textEl.setAttribute("font-weight", fontWeight);
            textEl.setAttribute("font-family", fontFamily);
            textEl.setAttribute("fill", textColor);
            if (opacityAttr) {
              textEl.setAttribute("opacity", opacityAttr);
            }
            textEl.textContent = line.text;
            svg.append(textEl);
            shapeCount += 1;
            textShapeCount += 1;
            drewMeaningfulContent = true;
          }
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child, opacity);
        }
      }
    };

    walk(stage, 1);
    if (!drewMeaningfulContent) {
      return null;
    }
    // Reject degenerate text-only stubs (e.g. an unhydrated "Learn more / 了解更多"
    // fallback or raw LaTeX probe with zero visual diagram primitives).
    if (visualShapeCount === 0 && (width < 220 || height < 90 || textShapeCount <= 2)) {
      return null;
    }
    return svg;
  }

  function extractLearningBlockCaptions(block) {
    const captionPanel = block?.querySelector?.(".caption-panel");
    if (!captionPanel) {
      return [];
    }
    if (captionPanel.closest(".sr-only, [hidden]") || isHiddenWithinScope(captionPanel, block)) {
      return [];
    }
    if (captionPanel.isConnected) {
      const panelStyle = getComputedStyle(captionPanel);
      if (panelStyle.display === "none" || panelStyle.visibility === "collapse" || parseFloat(panelStyle.opacity) <= 0.01) {
        return [];
      }
    }
    const isVisibleCaptionNode = (node) => {
      if (!node || node.closest(".sr-only, [hidden]") || isHiddenWithinScope(node, captionPanel)) {
        return false;
      }
      if (node.isConnected) {
        for (let current = node; current && current !== captionPanel; current = current.parentElement) {
          if (parseFloat(getComputedStyle(current).opacity) <= 0.01) {
            return false;
          }
        }
      }
      return true;
    };
    const lines = [...captionPanel.querySelectorAll("[data-learning-block-caption-line]")]
      .filter(isVisibleCaptionNode);
    let sources = lines.length
      ? lines
      : [...captionPanel.querySelectorAll(".caption-text")].filter(isVisibleCaptionNode);
    if (!sources.length) {
      sources = [...captionPanel.querySelectorAll("p, div")]
        .filter((node) => isVisibleCaptionNode(node) && !node.querySelector("p, div") && normalizeText(node.textContent || "").trim());
    }
    const results = [];
    for (const line of sources) {
      const cloned = line.cloneNode(true);
      cloned.querySelectorAll("script, style, button, input, .sr-only, [hidden]").forEach((el) => el.remove());
      const text = normalizeText(cloned.textContent || "").replace(/\s+/g, " ").trim();
      if (text) {
        results.push({ node: cloned, text });
      }
    }
    return results;
  }

  function findControlVariableRow(variable, controlPanel) {
    const measureSelector = "[data-input-selector-label-measure], [data-input-selector-overflow-measure], [data-input-selector-discrete-width-measure], .sr-only, [hidden]";
    const countVariables = (el) => [...el.querySelectorAll("[data-input-selector-variable]")]
      .filter((node) => !node.closest(measureSelector)).length;
    let current = variable.parentElement;
    while (current && current !== controlPanel && controlPanel.contains(current)) {
      if (countVariables(current) > 1) {
        return variable.parentElement;
      }
      if (current.querySelector("[role='radiogroup'], input, [role='slider'], select, output")) {
        return current;
      }
      current = current.parentElement;
    }
    return variable.parentElement;
  }

  const LEARNING_CONTROL_IGNORE_SELECTOR = [
    "[data-input-selector-label-measure]",
    "[data-input-selector-overflow-measure]",
    "[data-input-selector-discrete-width-measure]",
    "[data-widget-share-button]",
    ".sr-only",
    "[hidden]"
  ].join(", ");
  const LEARNING_CONTROL_EXCLUDED_ACTION_RE = /^(?:提供反馈|反馈|give feedback|feedback|share|共享|分享|copy|复制|close|关闭)$/i;
  const LEARNING_CONTROL_PLAYING_LABEL_RE = /^(?:pause|stop|暂停|停止)(?:\s+.*)?$/i;
  const LEARNING_CONTROL_PLAY_TRIGGER_RE = /^(?:play|resume|auto\s*play|播放|继续播放|自动播放)(?:\s+.*)?$/i;
  const LEARNING_CONTROL_STEP_LABEL_RE = /^(?:step|next(?:\s+step)?|single\s*step|单步|下一步)$/i;
  const MAX_WIDGET_CONTROLS = 12;
  const MAX_WIDGET_CONTROL_OPTIONS = 16;
  const preferredSliderTierByBlock = new WeakMap();

  function isLearningControlIgnored(node, controlPanel) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return true;
    }
    if (node.closest(LEARNING_CONTROL_IGNORE_SELECTOR) || node.closest(PLUGIN_UI_SELECTOR)) {
      return true;
    }
    if (controlPanel && isHiddenWithinScope(node, controlPanel)) {
      return true;
    }
    if (node.isConnected) {
      const cs = getComputedStyle(node);
      if (cs.display === "none" || cs.visibility === "collapse" || parseFloat(cs.opacity) <= 0.01) {
        return true;
      }
    }
    return false;
  }

  function isLearningControlDisabled(element) {
    if (!element) {
      return false;
    }
    return Boolean(
      element.disabled
      || element.getAttribute("aria-disabled") === "true"
      || element.hasAttribute("data-disabled")
    );
  }

  function parseFiniteControlNumber(value) {
    if (value === null || value === undefined) {
      return null;
    }
    const raw = String(value).trim();
    if (!raw) {
      return null;
    }
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function countDecimalDigits(value) {
    const raw = String(value ?? "").trim();
    const match = raw.match(/\.(\d+)/);
    return match ? Math.min(4, match[1].length) : 0;
  }

  function inferLearningSliderStep(input, slider, valueStr, minNum, maxNum) {
    const explicitCandidates = [
      input?.getAttribute("step"),
      slider?.getAttribute("data-step"),
      slider?.getAttribute("aria-valuestep")
    ];
    for (const candidate of explicitCandidates) {
      const parsed = parseFiniteControlNumber(candidate);
      if (parsed !== null && parsed > 0) {
        return parsed;
      }
    }
    const maxDecimals = Math.max(
      countDecimalDigits(valueStr),
      countDecimalDigits(minNum),
      countDecimalDigits(maxNum)
    );
    if (maxDecimals > 0) {
      return Number(Math.pow(10, -maxDecimals).toFixed(maxDecimals));
    }
    return 1;
  }

  function formatLearningSliderNumber(num, step) {
    if (!Number.isFinite(num)) {
      return "";
    }
    const decimals = countDecimalDigits(step);
    if (decimals > 0) {
      return String(Number(num.toFixed(decimals)));
    }
    return String(Math.round(num * 10000) / 10000);
  }

  function isActiveRadioControlButton(btn, radios) {
    const hasExplicitSelection = radios.some((node) => node.getAttribute("aria-checked") === "true" || node.getAttribute("data-state") === "checked");
    if (hasExplicitSelection) {
      return btn.getAttribute("aria-checked") === "true" || btn.getAttribute("data-state") === "checked";
    }
    return Boolean(btn.isConnected && normalizeComputedColor(getComputedStyle(btn).backgroundColor));
  }

  function isPlayingActionButton(btn, label) {
    if (LEARNING_CONTROL_PLAYING_LABEL_RE.test(label)) {
      return true;
    }
    const ariaOrTitle = normalizeText(btn?.getAttribute?.("aria-label") || btn?.getAttribute?.("title") || "").replace(/\s+/g, " ").trim();
    if (ariaOrTitle && LEARNING_CONTROL_PLAYING_LABEL_RE.test(ariaOrTitle)) {
      return true;
    }
    if ((LEARNING_CONTROL_PLAY_TRIGGER_RE.test(label) || LEARNING_CONTROL_PLAY_TRIGGER_RE.test(ariaOrTitle))
      && (btn.getAttribute("aria-pressed") === "true" || btn.getAttribute("data-state") === "playing" || btn.getAttribute("data-state") === "on")) {
      return true;
    }
    return false;
  }

  function isPlayTriggerLabel(label) {
    return LEARNING_CONTROL_PLAY_TRIGGER_RE.test(String(label || "").trim());
  }

  function readLearningControlButtonLabel(btn) {
    if (!btn) {
      return "";
    }
    const cloned = btn.cloneNode(true);
    cloned.querySelectorAll("script, style, svg, .sr-only, [hidden]").forEach((el) => el.remove());
    const text = normalizeText(cloned.textContent || "").replace(/\s+/g, " ").trim();
    if (text) {
      return text;
    }
    return normalizeText(btn.getAttribute("aria-label") || btn.getAttribute("title") || "").replace(/\s+/g, " ").trim();
  }

  function queryLearningBlockControlsDom(block) {
    const controlPanel = block?.querySelector?.(".control-panel");
    if (!controlPanel || isLearningControlIgnored(controlPanel, block)) {
      return [];
    }
    const controls = [];
    const handledElements = new Set();
    let sliderIndex = 0;
    let radioIndex = 0;
    let actionsIndex = 0;

    const addRadioGroupControl = (radioGroup, label) => {
      if (!radioGroup || handledElements.has(radioGroup) || isLearningControlIgnored(radioGroup, controlPanel) || controls.length >= MAX_WIDGET_CONTROLS) {
        return false;
      }
      const radios = [...radioGroup.querySelectorAll("[role='radio'], button")]
        .filter((btn) => !isLearningControlIgnored(btn, controlPanel))
        .slice(0, MAX_WIDGET_CONTROL_OPTIONS);
      if (!radios.length) {
        return false;
      }
      handledElements.add(radioGroup);
      const options = [];
      radios.forEach((btn) => {
        handledElements.add(btn);
        const optionLabel = readLearningControlButtonLabel(btn);
        if (!optionLabel) {
          return;
        }
        options.push({
          index: options.length,
          label: optionLabel,
          selected: isActiveRadioControlButton(btn, radios),
          disabled: isLearningControlDisabled(btn),
          element: btn
        });
      });
      if (!options.length) {
        return false;
      }
      controls.push({
        kind: "radiogroup",
        controlIndex: radioIndex++,
        label: label || normalizeText(radioGroup.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim(),
        disabled: isLearningControlDisabled(radioGroup),
        element: radioGroup,
        options
      });
      return true;
    };

    const addSliderControl = (row, label) => {
      if (!row || controls.length >= MAX_WIDGET_CONTROLS) {
        return false;
      }
      const slider = [...row.querySelectorAll("[role='slider']")]
        .find((node) => !handledElements.has(node) && !isLearningControlIgnored(node, controlPanel)) || null;
      const track = [...row.querySelectorAll("[data-input-selector-slider]")]
        .find((node) => !handledElements.has(node) && !isLearningControlIgnored(node, controlPanel))
        || (slider ? slider.closest("[data-input-selector-slider]") || slider.parentElement : null);
      const input = [...row.querySelectorAll("input:not([type='hidden']):not([type='checkbox']):not([type='radio'])")]
        .find((node) => !handledElements.has(node) && !isLearningControlIgnored(node, controlPanel)) || null;
      if (!slider && !input) {
        return false;
      }
      if (slider) {
        handledElements.add(slider);
      }
      if (track) {
        handledElements.add(track);
      }
      if (input) {
        handledElements.add(input);
      }
      const rawValue = (input && String(input.value || "").trim())
        || (slider && (slider.getAttribute("aria-valuenow") || slider.getAttribute("aria-valuetext") || "").trim())
        || "";
      const min = parseFiniteControlNumber(slider?.getAttribute("aria-valuemin"))
        ?? parseFiniteControlNumber(input?.getAttribute("min"));
      const max = parseFiniteControlNumber(slider?.getAttribute("aria-valuemax"))
        ?? parseFiniteControlNumber(input?.getAttribute("max"));
      const step = inferLearningSliderStep(input, slider, rawValue, min, max);
      const disabled = Boolean(
        (input && slider && isLearningControlDisabled(input) && isLearningControlDisabled(slider))
        || (input && !slider && isLearningControlDisabled(input))
        || (!input && slider && isLearningControlDisabled(slider))
      );
      const fallbackLabel = normalizeText(
        (input && input.getAttribute("aria-label"))
        || (slider && slider.getAttribute("aria-label"))
        || ""
      ).replace(/\s+/g, " ").trim();
      controls.push({
        kind: "slider",
        controlIndex: sliderIndex++,
        label: label || fallbackLabel,
        value: rawValue,
        min,
        max,
        step,
        disabled,
        input,
        slider,
        track,
        element: row
      });
      return true;
    };

    const seenLabels = new Set();
    const variables = [...controlPanel.querySelectorAll("[data-input-selector-variable]")]
      .filter((node) => !isLearningControlIgnored(node, controlPanel));
    for (const variable of variables) {
      const label = normalizeText(variable.textContent || "").replace(/\s+/g, " ").trim();
      if (!label || seenLabels.has(label)) {
        continue;
      }
      seenLabels.add(label);
      const row = findControlVariableRow(variable, controlPanel);
      if (!row) {
        continue;
      }
      const radioGroup = row.querySelector("[role='radiogroup']");
      if (radioGroup && addRadioGroupControl(radioGroup, label)) {
        continue;
      }
      addSliderControl(row, label);
    }

    for (const radioGroup of controlPanel.querySelectorAll("[role='radiogroup']")) {
      addRadioGroupControl(radioGroup, "");
    }
    for (const sliderOrRange of controlPanel.querySelectorAll("[role='slider'], input[type='range']")) {
      if (handledElements.has(sliderOrRange) || isLearningControlIgnored(sliderOrRange, controlPanel)) {
        continue;
      }
      const row = sliderOrRange.closest("[data-input-selector-slider]")?.parentElement || sliderOrRange.parentElement || controlPanel;
      addSliderControl(row, "");
    }

    const collectActionGroup = (groupElement, buttons, label) => {
      if (controls.length >= MAX_WIDGET_CONTROLS) {
        return;
      }
      const options = [];
      for (const btn of buttons) {
        if (options.length >= MAX_WIDGET_CONTROL_OPTIONS) {
          break;
        }
        if (handledElements.has(btn) || btn.getAttribute("role") === "radio" || isLearningControlIgnored(btn, controlPanel)) {
          continue;
        }
        const btnLabel = readLearningControlButtonLabel(btn);
        if (!btnLabel || LEARNING_CONTROL_EXCLUDED_ACTION_RE.test(btnLabel)) {
          continue;
        }
        handledElements.add(btn);
        options.push({
          index: options.length,
          label: btnLabel,
          disabled: isLearningControlDisabled(btn),
          selected: btn.getAttribute("aria-pressed") === "true" || btn.getAttribute("data-state") === "on" || btn.getAttribute("data-state") === "active",
          playing: isPlayingActionButton(btn, btnLabel),
          element: btn
        });
      }
      if (!options.length) {
        return;
      }
      controls.push({
        kind: "actions",
        controlIndex: actionsIndex++,
        label: label || "",
        element: groupElement || controlPanel,
        options
      });
    };

    const actionGroups = [...controlPanel.querySelectorAll("[role='group']")]
      .filter((group) => !isLearningControlIgnored(group, controlPanel));
    for (const group of actionGroups) {
      const groupButtons = [...group.querySelectorAll("button")];
      const groupLabel = normalizeText(group.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
      collectActionGroup(group, groupButtons, groupLabel);
    }

    const leftoverButtons = [...controlPanel.querySelectorAll("button")]
      .filter((btn) => !handledElements.has(btn));
    if (leftoverButtons.length) {
      collectActionGroup(controlPanel, leftoverButtons, "");
    }

    return controls;
  }

  function isLearningBlockPlayingFromControls(controls) {
    return Array.isArray(controls) && controls.some((ctrl) => {
      return ctrl.kind === "actions" && Array.isArray(ctrl.options) && ctrl.options.some((opt) => opt.playing);
    });
  }

  function getLearningBlockControlsFingerprint(controls) {
    if (!Array.isArray(controls) || !controls.length) {
      return "";
    }
    return controls.map((ctrl) => {
      if (ctrl.kind === "slider") {
        return `s:${ctrl.controlIndex}:${ctrl.label}:${ctrl.value}:${ctrl.min ?? ""}:${ctrl.max ?? ""}:${ctrl.step ?? ""}:${ctrl.disabled ? 1 : 0}`;
      }
      const opts = (ctrl.options || []).map((opt) => `${opt.index}:${opt.label}:${opt.selected ? 1 : 0}:${opt.disabled ? 1 : 0}:${opt.playing ? 1 : 0}`).join(",");
      return `${ctrl.kind[0]}:${ctrl.controlIndex}:${ctrl.label}:${ctrl.disabled ? 1 : 0}:[${opts}]`;
    }).join("|");
  }

  function buildLearningBlockControlsElement(controls) {
    if (!Array.isArray(controls) || !controls.length) {
      return null;
    }
    const wrap = document.createElement("div");
    wrap.className = "cgqa-rich-widget-controls";
    for (const ctrl of controls) {
      const node = document.createElement("div");
      node.className = "cgqa-rich-widget-control";
      node.setAttribute("data-cgqa-control-kind", ctrl.kind);
      node.setAttribute("data-cgqa-control-index", String(ctrl.controlIndex));
      if (ctrl.label) {
        node.setAttribute("data-cgqa-control-label", ctrl.label.slice(0, 120));
      }
      if (ctrl.disabled) {
        node.setAttribute("data-cgqa-control-disabled", "true");
      }
      if (ctrl.kind === "slider") {
        if (ctrl.value !== "" && ctrl.value !== null && ctrl.value !== undefined) {
          node.setAttribute("data-cgqa-control-value", String(ctrl.value).slice(0, 64));
        }
        if (Number.isFinite(ctrl.min)) {
          node.setAttribute("data-cgqa-control-min", String(ctrl.min));
        }
        if (Number.isFinite(ctrl.max)) {
          node.setAttribute("data-cgqa-control-max", String(ctrl.max));
        }
        if (Number.isFinite(ctrl.step) && ctrl.step > 0) {
          node.setAttribute("data-cgqa-control-step", String(ctrl.step));
        }
      } else if (Array.isArray(ctrl.options)) {
        for (const opt of ctrl.options) {
          const optEl = document.createElement("span");
          optEl.className = "cgqa-rich-widget-option";
          optEl.setAttribute("data-cgqa-option-index", String(opt.index));
          optEl.setAttribute("data-cgqa-option-label", String(opt.label || "").slice(0, 120));
          if (opt.selected) {
            optEl.setAttribute("data-cgqa-option-selected", "true");
          }
          if (opt.disabled) {
            optEl.setAttribute("data-cgqa-option-disabled", "true");
          }
          if (opt.playing) {
            optEl.setAttribute("data-cgqa-option-playing", "true");
          }
          node.append(optEl);
        }
      }
      wrap.append(node);
    }
    return wrap;
  }

  function extractLearningBlockControlSummary(block) {
    const controlPanel = block?.querySelector?.(".control-panel");
    if (!controlPanel) {
      return "";
    }
    const items = [];
    const seenLabels = new Set();
    const variables = [...controlPanel.querySelectorAll("[data-input-selector-variable]")]
      .filter((node) => !node.closest("[data-input-selector-label-measure], [data-input-selector-overflow-measure], [data-input-selector-discrete-width-measure], .sr-only, [hidden]"));
    for (const variable of variables) {
      const label = normalizeText(variable.textContent || "").replace(/\s+/g, " ").trim();
      if (!label || seenLabels.has(label)) {
        continue;
      }
      seenLabels.add(label);
      const row = findControlVariableRow(variable, controlPanel);
      if (!row) {
        continue;
      }
      let valueText = "";
      const radioGroup = row.querySelector("[role='radiogroup']");
      if (radioGroup) {
        const radios = [...radioGroup.querySelectorAll("[role='radio'], button")];
        const activeRadio = radios.find((btn) => btn.getAttribute("aria-checked") === "true" || btn.getAttribute("data-state") === "checked")
          || radios.find((btn) => {
            const bg = btn.isConnected ? normalizeComputedColor(getComputedStyle(btn).backgroundColor) : "";
            return Boolean(bg);
          });
        if (activeRadio) {
          valueText = normalizeText(activeRadio.textContent || "").replace(/\s+/g, " ").trim();
        }
      }
      if (!valueText) {
        const input = row.querySelector("input");
        if (input && String(input.value || "").trim()) {
          valueText = String(input.value).trim();
        }
      }
      if (!valueText) {
        const slider = row.querySelector("[role='slider']");
        if (slider) {
          valueText = (slider.getAttribute("aria-valuetext") || slider.getAttribute("aria-valuenow") || "").trim();
        }
      }
      if (!valueText) {
        const select = row.querySelector("select");
        if (select) {
          const selected = select.options && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
          valueText = normalizeText((selected ? selected.textContent : select.value) || "").replace(/\s+/g, " ").trim();
        }
      }
      if (!valueText) {
        const output = row.querySelector("output");
        if (output) {
          valueText = normalizeText(output.textContent || "").replace(/\s+/g, " ").trim();
        }
      }
      items.push(valueText ? `${label}: ${valueText}` : label);
    }
    return items.join(" · ");
  }

  function acquireOffscreenMeasureHost(host) {
    if (!host || !host.isConnected || !isPluginHiddenTurn(host)
      || host.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)) {
      return null;
    }
    let leases = offscreenMeasureHostLeases.get(host);
    if (!leases) {
      leases = new Set();
      offscreenMeasureHostLeases.set(host, leases);
    }
    const token = {};
    const wasEmpty = leases.size === 0;
    leases.add(token);
    if (wasEmpty) {
      host.classList.add(OFFSCREEN_MEASURE_HOST_CLASS);
    }
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      const currentLeases = offscreenMeasureHostLeases.get(host);
      if (!currentLeases || !currentLeases.has(token)) {
        return;
      }
      currentLeases.delete(token);
      if (currentLeases.size === 0) {
        offscreenMeasureHostLeases.delete(host);
        host.classList.remove(OFFSCREEN_MEASURE_HOST_CLASS);
      }
    };
  }

  function clearOffscreenMeasureHost(host) {
    if (!host) {
      return;
    }
    offscreenMeasureHostLeases.delete(host);
    host.classList.remove(OFFSCREEN_MEASURE_HOST_CLASS);
  }

  function waitLayoutFrame() {
    return new Promise((resolve) => {
      let settled = false;
      let rafId = 0;
      const done = () => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (rafId && typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        resolve();
      };
      const timer = setTimeout(done, 80);
      if (typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(done);
      }
    });
  }

  function hasHydratedWidgetStage(block) {
    const stage = findLearningBlockStage(block);
    if (!stage) {
      return false;
    }
    const explicitVis = queryElements(stage, "[data-sort-bar-visualization], [data-quicksort-phase], canvas")
      .filter((node) => !node.closest(`.caption-panel, .control-panel, [data-widget-share-button], button, [role='button'], .sr-only, [hidden], ${PLUGIN_UI_SELECTOR}`));
    if (explicitVis.length > 0) {
      return explicitVis.some(isMeasurableStageCandidate);
    }
    if (queryElements(stage, "svg").some(isMeasurableStageCandidate)) {
      return true;
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width < 160 || rect.height < 72) {
      return false;
    }
    return Boolean(
      stage.matches(".learning-block-wide-playback, [data-learning-block-wide-width], [role='img']")
      || block.querySelector("[data-learning-block='true'], .learning-block-wide-playback")
      || block.matches("[data-learning-block='true']")
    ) && stage.textContent.trim().length > 0;
  }

  async function hydrateInteractiveWidgets(targetTurn = null, onReady = null, options = {}) {
    const candidateTurns = [];
    if (targetTurn && targetTurn.isConnected) {
      candidateTurns.push(targetTurn);
    } else {
      for (const turn of getAssistantTurns()) {
        const hiddenHost = findPluginHiddenTurn(turn);
        if (hiddenHost && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)) {
          candidateTurns.push(turn);
        }
      }
    }

    const hasOnReady = typeof onReady === "function";
    const forceRehydrate = Boolean(options && options.force);
    const heldLeases = new Map();
    const blocksToHydrate = [];
    let observer = null;
    try {
      for (const turn of candidateTurns) {
        const hiddenHost = turn && turn.isConnected ? findPluginHiddenTurn(turn) : null;
        if (!hiddenHost || hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)) {
          continue;
        }
        const entries = getTurnLearningBlocks(turn);
        if (!entries.length) {
          continue;
        }
        let release = heldLeases.get(hiddenHost) || null;
        let acquiredHere = false;
        if (!release) {
          release = acquireOffscreenMeasureHost(hiddenHost);
          if (!release) {
            continue;
          }
          acquiredHere = true;
        }
        let keepHeld = !acquiredHere;
        try {
          if (entries.some((entry) => entry.block && entry.block.isConnected && hydratedLearningBlocks.has(entry.block))) {
            void hiddenHost.offsetWidth;
          }
          const needing = entries
            .map((entry) => entry.block)
            .filter((block) => block && block.isConnected && (
              forceRehydrate
              || !hydratedLearningBlocks.has(block)
              || !hasHydratedWidgetStage(block)
            ));
          if (needing.length || hasOnReady) {
            if (acquiredHere) {
              heldLeases.set(hiddenHost, release);
            }
            blocksToHydrate.push(...needing);
            keepHeld = true;
          }
        } finally {
          if (!keepHeld && acquiredHere) {
            release();
          }
        }
      }

      if (!blocksToHydrate.length) {
        if (hasOnReady) {
          heldLeases.forEach((_release, host) => {
            void host.offsetWidth;
          });
          await onReady(false);
        }
        return false;
      }

      let mutated = false;
      if (typeof MutationObserver === "function") {
        observer = new MutationObserver(() => {
          mutated = true;
        });
        for (const block of blocksToHydrate) {
          if (block.isConnected) {
            observer.observe(block, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
          }
        }
      }
      heldLeases.forEach((_release, host) => {
        void host.offsetWidth;
      });
      await waitLayoutFrame();
      await waitLayoutFrame();
      const allHydrated = () => blocksToHydrate.every((block) => !block.isConnected || hasHydratedWidgetStage(block));
      if (!allHydrated() || mutated) {
        mutated = false;
        await sleepMs(80);
        await waitLayoutFrame();
        if (mutated) {
          mutated = false;
          await sleepMs(100);
          await waitLayoutFrame();
        }
      }
      for (const block of blocksToHydrate) {
        learningBlockSnapshots.delete(block);
        if (block.isConnected && hasHydratedWidgetStage(block)) {
          hydratedLearningBlocks.add(block);
        }
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (hasOnReady) {
        await onReady(true);
      }
      return true;
    } finally {
      if (observer) {
        observer.disconnect();
      }
      heldLeases.forEach((release) => {
        release();
      });
    }
  }

  function withMeasuredLearningBlock(block, callback) {
    const hiddenHost = findPluginHiddenTurn(block);
    const spotlightTurn = block?.closest?.(`.${WIDGET_SPOTLIGHT_TURN_CLASS}`);
    const releaseHost = hiddenHost && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)
      ? acquireOffscreenMeasureHost(hiddenHost)
      : null;
    const needsMeasureWidget = Boolean(
      !releaseHost
      && spotlightTurn
      && !block.classList.contains(WIDGET_SPOTLIGHT_TARGET_CLASS)
      && !block.classList.contains(OFFSCREEN_MEASURE_WIDGET_CLASS)
    );
    if (releaseHost) {
      void block.offsetWidth;
    } else if (needsMeasureWidget) {
      block.classList.add(OFFSCREEN_MEASURE_WIDGET_CLASS);
      void block.offsetWidth;
    }
    try {
      return callback();
    } finally {
      if (releaseHost) {
        releaseHost();
      } else if (needsMeasureWidget) {
        block.classList.remove(OFFSCREEN_MEASURE_WIDGET_CLASS);
      }
    }
  }

  function isMeasurableStageCandidate(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.closest(`.caption-panel, .control-panel, .katex-mathml, annotation, annotation-xml, [data-widget-share-button], button, [role='button'], .sr-only, [hidden], ${PLUGIN_UI_SELECTOR}`)) {
      return false;
    }
    const cs = getComputedStyle(node);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) <= 0.01) {
      return false;
    }
    const rect = node.getBoundingClientRect();
    return rect.width >= 16 && rect.height >= 16;
  }

  function findLearningBlockStage(block) {
    if (!block) {
      return null;
    }
    const orderedSelectors = [
      ".learning-block-wide-playback",
      "[data-learning-block-wide-width]",
      "[data-sort-bar-visualization]",
      "[role='img']"
    ];
    for (const selector of orderedSelectors) {
      const matches = queryElements(block, selector).filter(isMeasurableStageCandidate);
      if (matches.length) {
        if (selector === "[role='img']") {
          matches.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return (rb.width * rb.height) - (ra.width * ra.height);
          });
        }
        return matches[0];
      }
    }
    const directCandidates = [...block.children].filter((child) => {
      if (!isMeasurableStageCandidate(child)
        || child.matches(".caption-panel, .control-panel, [data-input-selector-group], a, button, span.katex")
        || isButtonOnlyWrapper(child)) {
        return false;
      }
      const rect = child.getBoundingClientRect();
      const hasVisualMedia = Boolean(child.querySelector("svg, canvas, [role='img']"));
      if (!hasVisualMedia && (rect.width < 160 || rect.height < 72)) {
        return false;
      }
      return Boolean(hasVisualMedia || child.querySelectorAll("div").length >= 3);
    });
    if (directCandidates.length) {
      directCandidates.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return (rb.width * rb.height) - (ra.width * ra.height);
      });
      return directCandidates[0];
    }
    return null;
  }

  function buildLearningBlockStageMedia(block, stage, learningType) {
    if (!stage) {
      return null;
    }
    // If a future learning block renders primarily onto a <canvas>, capture its PNG pixels directly.
    const largeCanvas = [...stage.querySelectorAll("canvas")].find((node) => {
      const r = node.getBoundingClientRect();
      return r.width >= 80 && r.height >= 80;
    });
    if (largeCanvas) {
      try {
        const png = largeCanvas.toDataURL("image/png");
        if (png.startsWith("data:image/png;base64,")) {
          const img = document.createElement("img");
          img.src = png;
          img.alt = formatLearningBlockLabel(learningType);
          img.className = "cgqa-rich-media";
          return img;
        }
      } catch (_error) {
        // Fall through to SVG snapshot.
      }
    }
    const roleImg = stage.matches("[role='img'][aria-label]") ? stage : stage.querySelector("[role='img'][aria-label]");
    const ariaLabel = roleImg?.getAttribute("aria-label") || `${formatLearningBlockLabel(learningType)}演示`;
    return renderLearningStageToSvg(stage, ariaLabel);
  }

  function resolveTurnLearningBlock(turn, widgetInfo = {}) {
    if (!turn || !turn.isConnected) {
      return null;
    }
    const entries = getTurnLearningBlocks(turn);
    if (!entries.length) {
      return null;
    }
    const requestedIndex = Number(widgetInfo.widgetIndex);
    const requestedType = String(widgetInfo.widgetType || "").trim().toUpperCase();
    let matchedIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < entries.length
      ? requestedIndex
      : -1;
    if (matchedIndex < 0 && requestedType) {
      matchedIndex = entries.findIndex((item) => inferLearningBlockType(item.shell, item.block).toUpperCase() === requestedType);
    }
    if (matchedIndex < 0) {
      matchedIndex = 0;
    }
    const matched = entries[matchedIndex];
    return {
      shell: matched.shell,
      block: matched.block,
      widgetIndex: matchedIndex,
      learningType: inferLearningBlockType(matched.shell, matched.block) || String(widgetInfo.widgetType || "").trim()
    };
  }

  function buildLearningBlockCardElement(entry, options = {}) {
    const { block, widgetIndex, learningType } = entry;
    const label = formatLearningBlockLabel(learningType);
    const hostScheme = options.hostScheme ?? (
      globalThis.CGQATheme && typeof CGQATheme.detectHostColorScheme === "function"
        ? CGQATheme.detectHostColorScheme()
        : ""
    );
    const allowSnapshotCache = Boolean(options.allowCache);

    const measured = withMeasuredLearningBlock(block, () => {
      const captions = extractLearningBlockCaptions(block);
      const controlSummary = extractLearningBlockControlSummary(block);
      const controls = queryLearningBlockControlsDom(block);
      const controlFingerprint = getLearningBlockControlsFingerprint(controls);
      const playing = isLearningBlockPlayingFromControls(controls);
      const stage = findLearningBlockStage(block);
      const stageRect = stage ? stage.getBoundingClientRect() : null;
      const sizeKey = stageRect ? `${Math.round(stageRect.width / 2)}x${Math.round(stageRect.height / 2)}` : "0x0";
      const stageHash = stage ? hashStringFnv1a(stage.innerHTML) : "";
      const cacheKey = `${hostScheme}|${learningType}|${sizeKey}|${stageHash}|${captions.map((c) => c.text).join("|")}|${controlSummary}|${controlFingerprint}`;
      const cached = allowSnapshotCache ? learningBlockSnapshots.get(block) : null;
      let stageMarkup = "";
      if (cached && cached.key === cacheKey && cached.stageMarkup) {
        stageMarkup = cached.stageMarkup;
      } else {
        const stageMedia = buildLearningBlockStageMedia(block, stage, learningType);
        stageMarkup = stageMedia ? stageMedia.outerHTML : "";
        if (stageMarkup) {
          learningBlockSnapshots.set(block, { key: cacheKey, stageMarkup });
        } else {
          learningBlockSnapshots.delete(block);
        }
      }
      return { captions, controlSummary, controls, controlFingerprint, playing, stageHash, stageMarkup };
    });

    const { captions, controlSummary, controls, controlFingerprint, playing, stageHash, stageMarkup } = measured;
    const card = document.createElement("div");
    card.className = "cgqa-rich-card cgqa-rich-widget";
    card.setAttribute("data-cgqa-widget-index", String(widgetIndex));
    if (learningType) {
      card.setAttribute("data-cgqa-widget-type", learningType);
    }

    if (stageMarkup) {
      const stageWrap = document.createElement("div");
      stageWrap.className = "cgqa-rich-widget-stage";
      stageWrap.innerHTML = stageMarkup;
      card.append(stageWrap);
    } else {
      const placeholder = document.createElement("span");
      placeholder.className = "cgqa-rich-placeholder";
      placeholder.textContent = `[交互演示：${label}]`;
      card.append(placeholder);
    }

    if (captions.length) {
      const captionWrap = document.createElement("div");
      captionWrap.className = "cgqa-rich-widget-caption";
      for (const item of captions) {
        const p = document.createElement("p");
        p.className = "cgqa-rich-text";
        while (item.node.firstChild) {
          p.append(item.node.firstChild);
        }
        captionWrap.append(p);
      }
      card.append(captionWrap);
    }

    const controlsEl = buildLearningBlockControlsElement(controls);
    if (controlsEl) {
      card.append(controlsEl);
    }

    if (controlSummary) {
      const meta = document.createElement("div");
      meta.className = "cgqa-rich-widget-meta";
      const summary = document.createElement("span");
      summary.className = "cgqa-rich-widget-summary";
      summary.textContent = controlSummary;
      meta.append(summary);
      card.append(meta);
    }

    return {
      card,
      html: card.outerHTML,
      stageHash,
      controlSummary,
      controlFingerprint,
      playing
    };
  }

  function normalizeLearningBlocks(snapshot, learningBlocks, clones, format, options = {}) {
    if (!learningBlocks.length || options.skipLearningBlocks) {
      return;
    }
    const hostScheme = globalThis.CGQATheme && typeof CGQATheme.detectHostColorScheme === "function"
      ? CGQATheme.detectHostColorScheme()
      : "";
    const allowSnapshotCache = options.mode === "stream";
    for (const entry of learningBlocks) {
      const clone = clones.get(entry.shell);
      if (!clone || !snapshot.contains(clone)) {
        continue;
      }
      const { block, learningType } = entry;
      const label = formatLearningBlockLabel(learningType);

      if (format === "text") {
        if (options.omitLearningBlocks) {
          clone.remove();
          continue;
        }
        const { captions, controlSummary } = withMeasuredLearningBlock(block, () => ({
          captions: extractLearningBlockCaptions(block),
          controlSummary: extractLearningBlockControlSummary(block)
        }));
        const parts = [`[交互演示：${label}]`];
        if (captions.length) {
          parts.push(captions.map((item) => item.text).join(" / "));
        }
        if (controlSummary) {
          parts.push(`(${controlSummary})`);
        }
        clone.replaceWith(document.createTextNode(parts.join(" ")));
        continue;
      }

      const built = buildLearningBlockCardElement(entry, {
        hostScheme,
        allowCache: allowSnapshotCache
      });
      clone.replaceWith(built.card);
    }
  }

  function dispatchLearningKeyEvent(target, key) {
    const keyCodes = {
      Enter: 13,
      Home: 36,
      End: 35,
      PageUp: 33,
      PageDown: 34,
      ArrowLeft: 37,
      ArrowUp: 38,
      ArrowRight: 39,
      ArrowDown: 40
    };
    const keyCode = keyCodes[key] || 0;
    const init = {
      key,
      code: key,
      keyCode,
      which: keyCode,
      bubbles: true,
      cancelable: true
    };
    target.dispatchEvent(new KeyboardEvent("keydown", init));
    target.dispatchEvent(new KeyboardEvent("keyup", init));
  }

  function withGuardedPointerCapture(elements, callback) {
    const saved = [];
    for (const el of elements) {
      if (!el) {
        continue;
      }
      for (const method of ["setPointerCapture", "releasePointerCapture"]) {
        const hadOwn = Object.prototype.hasOwnProperty.call(el, method);
        const descriptor = hadOwn ? Object.getOwnPropertyDescriptor(el, method) : null;
        saved.push({ el, method, hadOwn, descriptor });
        try {
          Object.defineProperty(el, method, {
            configurable: true,
            writable: true,
            value: () => {}
          });
        } catch (_error) {
          // Ignore non-configurable property.
        }
      }
    }
    try {
      return callback();
    } finally {
      for (let i = saved.length - 1; i >= 0; i -= 1) {
        const { el, method, hadOwn, descriptor } = saved[i];
        try {
          if (hadOwn && descriptor) {
            Object.defineProperty(el, method, descriptor);
          } else {
            delete el[method];
          }
        } catch (_error) {
          // Ignore restore errors.
        }
      }
    }
  }

  function waitForLearningBlockUpdate(block, checkChanged, options = {}) {
    const timeoutMs = Number.isFinite(options.timeoutMs) ? Math.max(40, options.timeoutMs) : 450;
    const settleFrame = options.settleFrame !== false;
    if (!block || !block.isConnected || typeof checkChanged !== "function") {
      return Promise.resolve(false);
    }
    try {
      if (checkChanged()) {
        return settleFrame ? waitLayoutFrame().then(() => true) : Promise.resolve(true);
      }
    } catch (_error) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      let settled = false;
      let observer = null;
      let pollId = 0;
      let timeoutId = 0;

      const finish = (didChange) => {
        if (settled) {
          return;
        }
        settled = true;
        if (observer) {
          try {
            observer.disconnect();
          } catch (_error) {
            // Ignore observer disconnect errors.
          }
          observer = null;
        }
        if (pollId) {
          clearInterval(pollId);
          pollId = 0;
        }
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = 0;
        }
        if (didChange && settleFrame) {
          waitLayoutFrame().then(() => resolve(true));
        } else {
          resolve(Boolean(didChange));
        }
      };

      const checkNow = () => {
        if (settled) {
          return;
        }
        if (!block.isConnected) {
          finish(false);
          return;
        }
        try {
          if (checkChanged()) {
            finish(true);
          }
        } catch (_error) {
          finish(false);
        }
      };

      if (typeof MutationObserver === "function") {
        observer = new MutationObserver(checkNow);
        observer.observe(block, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["style", "class", "aria-valuenow", "aria-checked", "aria-pressed", "disabled", "data-state"]
        });
      }
      pollId = setInterval(checkNow, 40);
      timeoutId = setTimeout(() => {
        let finalChanged = false;
        try {
          finalChanged = Boolean(block.isConnected && checkChanged());
        } catch (_error) {
          finalChanged = false;
        }
        finish(finalChanged);
      }, timeoutMs);
    });
  }

  async function driveLearningSliderControl(block, controlDom, rawTargetValue) {
    const targetParsed = parseFiniteControlNumber(rawTargetValue);
    if (targetParsed === null) {
      return false;
    }
    const min = Number.isFinite(controlDom.min) ? controlDom.min : null;
    const max = Number.isFinite(controlDom.max) ? controlDom.max : null;
    const step = Number.isFinite(controlDom.step) && controlDom.step > 0 ? controlDom.step : 1;
    let targetNum = targetParsed;
    if (min !== null && targetNum < min) {
      targetNum = min;
    }
    if (max !== null && targetNum > max) {
      targetNum = max;
    }
    const targetStr = formatLearningSliderNumber(targetNum, step);
    const tolerance = Math.max(1e-6, step * 0.25);

    const hasSliderAriaNow = Boolean(controlDom.slider && parseFiniteControlNumber(controlDom.slider.getAttribute("aria-valuenow")) !== null);
    const readCurrentSliderNum = () => {
      const sliderVal = parseFiniteControlNumber(controlDom.slider?.getAttribute("aria-valuenow"));
      if (sliderVal !== null) {
        return sliderVal;
      }
      return parseFiniteControlNumber(controlDom.input?.value);
    };
    const isAtTarget = () => {
      const current = readCurrentSliderNum();
      return current !== null && Math.abs(current - targetNum) <= tolerance;
    };

    const stage = findLearningBlockStage(block);
    const beforeStageHtml = stage ? stage.innerHTML : "";
    let changed = false;

    const runInputTier = async () => {
      if (!controlDom.input || isLearningControlDisabled(controlDom.input)) {
        return false;
      }
      const input = controlDom.input;
      const beforeInputValue = String(input.value || "");
      input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("focus", { bubbles: false }));
      const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (valueSetter) {
        valueSetter.call(input, targetStr);
      } else {
        input.value = targetStr;
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      dispatchLearningKeyEvent(input, "Enter");
      input.dispatchEvent(new FocusEvent("blur", { bubbles: false }));
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

      const didInputCommit = () => {
        const stageChanged = Boolean(stage && stage.innerHTML !== beforeStageHtml);
        const confirmedBySlider = hasSliderAriaNow && isAtTarget();
        return Boolean(confirmedBySlider || stageChanged || (!controlDom.slider && String(input.value || "") !== beforeInputValue));
      };
      const matched = await waitForLearningBlockUpdate(block, didInputCommit, {
        timeoutMs: controlDom.slider ? 200 : 320,
        settleFrame: true
      });
      if (matched) {
        changed = true;
      }
      return Boolean(matched || !controlDom.slider);
    };

    const runKeyboardTier = async () => {
      if (!controlDom.slider || isLearningControlDisabled(controlDom.slider)) {
        return false;
      }
      const slider = controlDom.slider;
      if (min !== null && Math.abs(targetNum - min) <= tolerance) {
        dispatchLearningKeyEvent(slider, "Home");
        const movedHome = await waitForLearningBlockUpdate(block, isAtTarget, { timeoutMs: 220, settleFrame: false });
        if (movedHome) {
          changed = true;
          return true;
        }
      } else if (max !== null && Math.abs(targetNum - max) <= tolerance) {
        dispatchLearningKeyEvent(slider, "End");
        const movedEnd = await waitForLearningBlockUpdate(block, isAtTarget, { timeoutMs: 220, settleFrame: false });
        if (movedEnd) {
          changed = true;
          return true;
        }
      }
      let pageSupported = true;
      let dispatches = 0;
      const maxDispatches = 80;
      while (!isAtTarget() && dispatches < maxDispatches) {
        const cur = readCurrentSliderNum();
        if (cur === null) {
          break;
        }
        const delta = targetNum - cur;
        const usePage = pageSupported && Math.abs(delta) >= step * 10;
        const key = usePage
          ? (delta > 0 ? "PageUp" : "PageDown")
          : (delta > 0 ? "ArrowRight" : "ArrowLeft");
        dispatchLearningKeyEvent(slider, key);
        dispatches += 1;
        let next = readCurrentSliderNum();
        if (next === cur) {
          await waitForLearningBlockUpdate(block, () => readCurrentSliderNum() !== cur, {
            timeoutMs: dispatches === 1 ? 180 : 120,
            settleFrame: false
          });
          next = readCurrentSliderNum();
        }
        if (next === null || next === cur) {
          if (usePage) {
            pageSupported = false;
            continue;
          }
          break;
        }
        changed = true;
        if (usePage && Math.sign(targetNum - next) !== Math.sign(delta) && !isAtTarget()) {
          pageSupported = false;
        }
      }
      return isAtTarget();
    };

    const runPointerTier = async () => {
      if (!controlDom.track || min === null || max === null || max <= min) {
        return false;
      }
      const track = controlDom.track;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 4) {
        return false;
      }
      const thumbRect = controlDom.slider ? controlDom.slider.getBoundingClientRect() : null;
      const thumbRadius = thumbRect && thumbRect.width > 0 && thumbRect.width < rect.width * 0.5
        ? thumbRect.width / 2
        : 0;
      const ratio = Math.max(0, Math.min(1, (targetNum - min) / (max - min)));
      const clientX = rect.left + thumbRadius + ratio * Math.max(1, rect.width - thumbRadius * 2);
      const clientY = rect.top + rect.height / 2;
      withGuardedPointerCapture([track, controlDom.slider], () => {
        const ptrInit = {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: 1,
          clientX,
          clientY
        };
        const mouseInit = {
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 1,
          clientX,
          clientY
        };
        if (typeof PointerEvent === "function") {
          track.dispatchEvent(new PointerEvent("pointerdown", ptrInit));
        }
        track.dispatchEvent(new MouseEvent("mousedown", mouseInit));
        if (typeof PointerEvent === "function") {
          track.dispatchEvent(new PointerEvent("pointerup", { ...ptrInit, buttons: 0 }));
        }
        track.dispatchEvent(new MouseEvent("mouseup", { ...mouseInit, buttons: 0 }));
        track.dispatchEvent(new MouseEvent("click", { ...mouseInit, buttons: 0 }));
      });
      const moved = await waitForLearningBlockUpdate(
        block,
        () => isAtTarget() || Boolean(stage && stage.innerHTML !== beforeStageHtml),
        { timeoutMs: 220, settleFrame: true }
      );
      if (moved) {
        changed = true;
        return true;
      }
      return false;
    };

    const preferred = preferredSliderTierByBlock.get(block) || "";
    const curBefore = readCurrentSliderNum();
    const isLargeJump = curBefore !== null && Math.abs(targetNum - curBefore) > step * 3;
    let order;
    if (preferred === "pointer") {
      order = ["pointer", "input", "keyboard"];
    } else if (preferred === "keyboard") {
      order = isLargeJump ? ["pointer", "keyboard", "input"] : ["keyboard", "pointer", "input"];
    } else if (preferred === "input") {
      order = ["input", "pointer", "keyboard"];
    } else {
      order = isLargeJump ? ["input", "pointer", "keyboard"] : ["input", "keyboard", "pointer"];
    }
    const runners = { input: runInputTier, keyboard: runKeyboardTier, pointer: runPointerTier };

    for (const tier of order) {
      const ok = await runners[tier]();
      if (ok) {
        preferredSliderTierByBlock.set(block, tier);
        return true;
      }
    }

    return changed;
  }

  function matchControlByIndexOrLabel(list, controlIndex, label) {
    const idx = Number(controlIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < list.length) {
      return list[idx];
    }
    const normalizedLabel = normalizeText(label || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (normalizedLabel) {
      const byLabel = list.find((item) => normalizeText(item.label || "").replace(/\s+/g, " ").trim().toLowerCase() === normalizedLabel);
      if (byLabel) {
        return byLabel;
      }
    }
    return list[0] || null;
  }

  function matchOptionByIndexOrLabel(options, optionIndex, label) {
    const idx = Number(optionIndex);
    if (Number.isInteger(idx) && idx >= 0 && idx < options.length) {
      return options[idx];
    }
    const normalizedLabel = normalizeText(label || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (normalizedLabel) {
      return options.find((opt) => normalizeText(opt.label || "").replace(/\s+/g, " ").trim().toLowerCase() === normalizedLabel) || null;
    }
    return null;
  }

  async function interactInteractiveWidget(turn, widgetInfo = {}, controlAction = {}, options = {}) {
    if (!turn || !turn.isConnected) {
      return { ok: false, reason: "missing-turn" };
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return { ok: false, reason: "missing-widget" };
    }
    const block = matched.block;
    const hiddenHost = findPluginHiddenTurn(block);
    const wasCold = Boolean(options && options.justWarmed) || Boolean(
      hiddenHost
      && !hiddenHost.classList.contains(OFFSCREEN_MEASURE_HOST_CLASS)
      && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)
    );
    const releaseHost = hiddenHost && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)
      ? acquireOffscreenMeasureHost(hiddenHost)
      : null;

    try {
      if (releaseHost && wasCold) {
        void block.offsetWidth;
      }
      const kind = String(controlAction.kind || "").trim().toLowerCase();
      const isPlayAction = kind === "action" && isPlayTriggerLabel(controlAction.optionLabel);
      if (wasCold && (isPlayAction || !hasHydratedWidgetStage(block))) {
        // Give ResizeObserver / IntersectionObserver a frame to report visible bounds
        // before triggering Play so ChatGPT doesn't ignore or auto-pause playback.
        await waitLayoutFrame();
        await waitLayoutFrame();
      }
      const controls = queryLearningBlockControlsDom(block);
      const stageBefore = findLearningBlockStage(block);
      const beforeStageHash = stageBefore ? hashStringFnv1a(stageBefore.innerHTML) : "";
      const beforeControlFp = getLearningBlockControlsFingerprint(controls);
      let triggered = false;
      let playTriggered = false;
      let playControlIndex = 0;
      let playOptionIndex = -1;

      if (kind === "action") {
        const groups = controls.filter((c) => c.kind === "actions");
        const group = matchControlByIndexOrLabel(groups, controlAction.controlIndex, controlAction.controlLabel);
        const opt = group ? matchOptionByIndexOrLabel(group.options, controlAction.optionIndex, controlAction.optionLabel) : null;
        if (!opt || !opt.element) {
          return { ok: false, reason: "missing-control" };
        }
        if (opt.disabled || isLearningControlDisabled(opt.element)) {
          return { ok: false, reason: "disabled" };
        }
        playTriggered = isPlayTriggerLabel(opt.label) && !opt.playing;
        playControlIndex = group.controlIndex;
        playOptionIndex = opt.index;
        opt.element.click();
        triggered = true;
      } else if (kind === "radio") {
        const groups = controls.filter((c) => c.kind === "radiogroup");
        const group = matchControlByIndexOrLabel(groups, controlAction.controlIndex, controlAction.controlLabel);
        const opt = group ? matchOptionByIndexOrLabel(group.options, controlAction.optionIndex, controlAction.optionLabel) : null;
        if (!opt || !opt.element) {
          return { ok: false, reason: "missing-control" };
        }
        if (opt.disabled || isLearningControlDisabled(opt.element)) {
          return { ok: false, reason: "disabled" };
        }
        opt.element.click();
        triggered = true;
      } else if (kind === "slider") {
        const sliders = controls.filter((c) => c.kind === "slider");
        const sliderCtrl = matchControlByIndexOrLabel(sliders, controlAction.controlIndex, controlAction.controlLabel);
        if (!sliderCtrl) {
          return { ok: false, reason: "missing-control" };
        }
        if (sliderCtrl.disabled) {
          return { ok: false, reason: "disabled" };
        }
        triggered = await driveLearningSliderControl(block, sliderCtrl, controlAction.value);
      } else {
        return { ok: false, reason: "unsupported-action" };
      }

      const hasDomChanged = () => {
        const stageNow = findLearningBlockStage(block);
        const nextStageHash = stageNow ? hashStringFnv1a(stageNow.innerHTML) : "";
        if (nextStageHash !== beforeStageHash) {
          return true;
        }
        const nextFp = getLearningBlockControlsFingerprint(queryLearningBlockControlsDom(block));
        return nextFp !== beforeControlFp;
      };
      await waitForLearningBlockUpdate(block, hasDomChanged, {
        timeoutMs: kind === "slider" ? 260 : 450,
        settleFrame: true
      });
      learningBlockSnapshots.delete(block);
      const built = buildLearningBlockCardElement(matched, { allowCache: false });
      return {
        ok: true,
        triggered,
        playTriggered,
        playControlIndex,
        playOptionIndex,
        widgetIndex: matched.widgetIndex,
        widgetType: matched.learningType,
        widgetHtml: built.html,
        stageHash: built.stageHash,
        controlFingerprint: built.controlFingerprint,
        controlSummary: built.controlSummary,
        playing: built.playing
      };
    } finally {
      if (releaseHost) {
        releaseHost();
      }
    }
  }

  function getInteractiveWidgetPlayInfo(turn, widgetInfo = {}, controlAction = {}) {
    if (!turn || !turn.isConnected) {
      return { isHiddenTurn: false, isPlayTrigger: false, canStep: false, playControlIndex: 0, playOptionIndex: -1 };
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return { isHiddenTurn: false, isPlayTrigger: false, canStep: false, playControlIndex: 0, playOptionIndex: -1 };
    }
    const block = matched.block;
    const hiddenHost = findPluginHiddenTurn(block);
    const isHiddenTurn = Boolean(hiddenHost && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS));
    const kind = String(controlAction.kind || "").trim().toLowerCase();
    if (kind !== "action") {
      return { isHiddenTurn, isPlayTrigger: false, canStep: false, playControlIndex: 0, playOptionIndex: -1 };
    }
    const measured = withMeasuredLearningBlock(block, () => {
      const controls = queryLearningBlockControlsDom(block);
      const actionGroups = controls.filter((c) => c.kind === "actions");
      const group = matchControlByIndexOrLabel(actionGroups, controlAction.controlIndex, controlAction.controlLabel);
      const opt = group ? matchOptionByIndexOrLabel(group.options, controlAction.optionIndex, controlAction.optionLabel) : null;
      const isPlayTrigger = Boolean(opt && isPlayTriggerLabel(opt.label) && !opt.playing && !opt.disabled);
      const hasStepBtn = actionGroups.some((g) => (g.options || []).some((o) => LEARNING_CONTROL_STEP_LABEL_RE.test(o.label) && !o.disabled));
      const hasSlider = controls.some((c) => c.kind === "slider" && !c.disabled);
      return {
        isPlayTrigger,
        canStep: Boolean(hasStepBtn || hasSlider),
        playControlIndex: group ? group.controlIndex : 0,
        playOptionIndex: opt ? opt.index : -1
      };
    });
    return {
      isHiddenTurn,
      widgetIndex: matched.widgetIndex,
      widgetType: matched.learningType,
      ...measured
    };
  }

  async function stepInteractiveWidget(turn, widgetInfo = {}, options = {}) {
    if (!turn || !turn.isConnected) {
      return { ok: false, reason: "missing-turn" };
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return { ok: false, reason: "missing-widget" };
    }
    const block = matched.block;
    const hiddenHost = findPluginHiddenTurn(block);
    const releaseHost = hiddenHost && !hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)
      ? acquireOffscreenMeasureHost(hiddenHost)
      : null;
    try {
      if (!hasHydratedWidgetStage(block)) {
        await waitLayoutFrame();
        await waitLayoutFrame();
      }
      let controls = queryLearningBlockControlsDom(block);
      if (isLearningBlockPlayingFromControls(controls)) {
        pauseInteractiveWidget(turn, widgetInfo);
        await waitForLearningBlockUpdate(
          block,
          () => !isLearningBlockPlayingFromControls(queryLearningBlockControlsDom(block)),
          { timeoutMs: 360, settleFrame: true }
        );
        controls = queryLearningBlockControlsDom(block);
      }
      const stageBefore = findLearningBlockStage(block);
      const beforeStageHash = stageBefore ? hashStringFnv1a(stageBefore.innerHTML) : "";
      const beforeControlFp = getLearningBlockControlsFingerprint(controls);
      const hasSteppedDomChange = () => {
        const stageNow = findLearningBlockStage(block);
        const nextStageHash = stageNow ? hashStringFnv1a(stageNow.innerHTML) : "";
        if (nextStageHash !== beforeStageHash) {
          return true;
        }
        const nextFp = getLearningBlockControlsFingerprint(queryLearningBlockControlsDom(block));
        return nextFp !== beforeControlFp;
      };

      const initialSlider = controls.find((ctrl) => ctrl.kind === "slider" && !ctrl.disabled) || null;
      const initialCur = initialSlider ? parseFiniteControlNumber(initialSlider.value) : null;
      const initialMin = initialSlider && Number.isFinite(initialSlider.min) ? initialSlider.min : null;
      const initialMax = initialSlider && Number.isFinite(initialSlider.max) ? initialSlider.max : null;
      const atEndBeforeStep = Boolean(initialSlider && initialCur !== null && initialMax !== null && initialCur >= initialMax - 1e-6);

      let stepped = false;
      let didAdvance = false;

      if (atEndBeforeStep && options && options.rewindIfAtEnd && initialMin !== null && initialCur > initialMin + 1e-6) {
        stepped = await driveLearningSliderControl(block, initialSlider, initialMin);
        if (stepped) {
          didAdvance = await waitForLearningBlockUpdate(block, hasSteppedDomChange, { timeoutMs: 420, settleFrame: true });
        }
      } else {
        for (const ctrl of controls) {
          if (ctrl.kind !== "actions") {
            continue;
          }
          const stepOpt = (ctrl.options || []).find((opt) => LEARNING_CONTROL_STEP_LABEL_RE.test(opt.label) && !opt.disabled && opt.element);
          if (stepOpt) {
            stepOpt.element.click();
            stepped = true;
            break;
          }
        }
        if (stepped) {
          didAdvance = await waitForLearningBlockUpdate(block, hasSteppedDomChange, { timeoutMs: 520, settleFrame: true });
        }
        if (!didAdvance && initialSlider) {
          const step = Number.isFinite(initialSlider.step) && initialSlider.step > 0 ? initialSlider.step : 1;
          if (initialCur !== null && (initialMax === null || initialCur < initialMax - 1e-6)) {
            const nextVal = initialMax !== null ? Math.min(initialMax, initialCur + step) : initialCur + step;
            const sliderStepped = await driveLearningSliderControl(block, initialSlider, nextVal);
            if (sliderStepped) {
              stepped = true;
              didAdvance = await waitForLearningBlockUpdate(block, hasSteppedDomChange, { timeoutMs: 420, settleFrame: true });
            }
          }
        }
      }

      learningBlockSnapshots.delete(block);
      let built = buildLearningBlockCardElement(matched, { allowCache: false });
      let advanced = Boolean(didAdvance || (stepped && (built.stageHash !== beforeStageHash || built.controlFingerprint !== beforeControlFp)));

      // Fallback rewind if Step was disabled or didn't advance on the first Play tick at the last step.
      if (!advanced && options && options.rewindIfAtEnd) {
        const freshControls = queryLearningBlockControlsDom(block);
        const sliderCtrl = freshControls.find((ctrl) => ctrl.kind === "slider" && !ctrl.disabled);
        const cur = sliderCtrl ? parseFiniteControlNumber(sliderCtrl.value) : null;
        const min = sliderCtrl && Number.isFinite(sliderCtrl.min) ? sliderCtrl.min : null;
        if (sliderCtrl && cur !== null && min !== null && cur > min + 1e-6) {
          const rewound = await driveLearningSliderControl(block, sliderCtrl, min);
          if (rewound) {
            await waitForLearningBlockUpdate(block, hasSteppedDomChange, { timeoutMs: 420, settleFrame: true });
            learningBlockSnapshots.delete(block);
            built = buildLearningBlockCardElement(matched, { allowCache: false });
            advanced = built.stageHash !== beforeStageHash || built.controlFingerprint !== beforeControlFp;
          }
        }
      }

      const finalControls = queryLearningBlockControlsDom(block);
      const finalSlider = finalControls.find((ctrl) => ctrl.kind === "slider") || null;
      const finalCur = finalSlider ? parseFiniteControlNumber(finalSlider.value) : null;
      const finalMax = finalSlider && Number.isFinite(finalSlider.max) ? finalSlider.max : null;
      const atEnd = Boolean(finalSlider && finalCur !== null && finalMax !== null && finalCur >= finalMax - 1e-6);

      return {
        ok: true,
        advanced,
        atEnd,
        reachedEnd: !advanced || (atEnd && !options?.rewindIfAtEnd && !advanced),
        widgetIndex: matched.widgetIndex,
        widgetType: matched.learningType,
        widgetHtml: built.html,
        stageHash: built.stageHash,
        controlFingerprint: built.controlFingerprint,
        controlSummary: built.controlSummary,
        playing: built.playing
      };
    } finally {
      if (releaseHost) {
        releaseHost();
      }
    }
  }

  function observeInteractiveWidgetMutations(turn, widgetInfo = {}, onMutate = null) {
    if (!turn || !turn.isConnected || typeof onMutate !== "function" || typeof MutationObserver !== "function") {
      return () => {};
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return () => {};
    }
    const observer = new MutationObserver(() => {
      onMutate();
    });
    observer.observe(matched.block, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class", "aria-valuenow", "aria-checked", "aria-pressed", "disabled", "data-state"]
    });
    return () => {
      try {
        observer.disconnect();
      } catch (_error) {
        // Ignore observer disconnect errors.
      }
    };
  }

  function captureInteractiveWidgetSnapshot(turn, widgetInfo = {}) {
    if (!turn || !turn.isConnected) {
      return { ok: false, reason: "missing-turn" };
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return { ok: false, reason: "missing-widget" };
    }
    learningBlockSnapshots.delete(matched.block);
    const built = buildLearningBlockCardElement(matched, { allowCache: false });
    return {
      ok: true,
      widgetIndex: matched.widgetIndex,
      widgetType: matched.learningType,
      widgetHtml: built.html,
      stageHash: built.stageHash,
      controlFingerprint: built.controlFingerprint,
      controlSummary: built.controlSummary,
      playing: built.playing
    };
  }

  function holdInteractiveWidgetMeasureHost(turn) {
    const hiddenHost = turn && turn.isConnected ? findPluginHiddenTurn(turn) : null;
    if (!hiddenHost || hiddenHost.classList.contains(WIDGET_SPOTLIGHT_TURN_CLASS)) {
      return () => {};
    }
    const release = acquireOffscreenMeasureHost(hiddenHost);
    if (release) {
      void hiddenHost.offsetWidth;
      return release;
    }
    return () => {};
  }

  function pauseInteractiveWidget(turn, widgetInfo = {}) {
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched || !matched.block || !matched.block.isConnected) {
      return false;
    }
    const controls = queryLearningBlockControlsDom(matched.block);
    for (const ctrl of controls) {
      if (ctrl.kind !== "actions") {
        continue;
      }
      const playingOption = (ctrl.options || []).find((opt) => opt.playing && !opt.disabled && opt.element);
      if (playingOption) {
        playingOption.element.click();
        return true;
      }
    }
    return false;
  }

  function closeInteractiveWidgetSpotlight() {
    if (!activeWidgetSpotlight) {
      return;
    }
    const current = activeWidgetSpotlight;
    activeWidgetSpotlight = null;
    if (current.widget) {
      current.widget.classList.remove(WIDGET_SPOTLIGHT_TARGET_CLASS);
    }
    if (current.turn) {
      current.turn.classList.remove(WIDGET_SPOTLIGHT_TURN_CLASS);
    }
    current.elevatedAncestors.forEach(({ element, addedElevated, addedRel, addedUncontain, addedUntransform }) => {
      if (addedElevated) {
        element.classList.remove(WIDGET_SPOTLIGHT_ELEVATED_CLASS);
      }
      if (addedRel) {
        element.classList.remove(WIDGET_SPOTLIGHT_REL_CLASS);
      }
      if (addedUncontain) {
        element.classList.remove(WIDGET_SPOTLIGHT_UNCONTAIN_CLASS);
      }
      if (addedUntransform) {
        element.classList.remove(WIDGET_SPOTLIGHT_UNTRANSFORM_CLASS);
      }
    });
    document.documentElement.classList.remove(WIDGET_SPOTLIGHT_OPEN_CLASS);
    current.cleanups.forEach((cleanup) => {
      try {
        cleanup();
      } catch (_error) {
        // Ignore cleanup errors during spotlight close.
      }
    });
    if (current.bar && current.bar.isConnected) {
      current.bar.remove();
    }
    if (typeof current.onClose === "function") {
      try {
        current.onClose();
      } catch (_error) {
        // Ignore close callback errors.
      }
    }
  }

  function openInteractiveWidget(turn, widgetInfo = {}, options = {}) {
    if (!turn || !turn.isConnected) {
      return { ok: false, reason: "missing-turn" };
    }
    const matched = resolveTurnLearningBlock(turn, widgetInfo);
    if (!matched) {
      return { ok: false, reason: "missing-widget" };
    }

    closeInteractiveWidgetSpotlight();

    const widget = matched.block;
    const spotlightTurn = findPluginHiddenTurn(turn) || turn;
    const isHiddenTurn = isPluginHiddenTurn(spotlightTurn);
    clearOffscreenMeasureHost(spotlightTurn);
    if (spotlightTurn !== turn) {
      clearOffscreenMeasureHost(turn);
    }

    // Activate spotlight turn visibility before scanning ancestors so any
    // [data-cgqa-hidden-turn-shell="true"] flips to display:contents and
    // descendants expose live computed styles.
    spotlightTurn.classList.add(WIDGET_SPOTLIGHT_TURN_CLASS);

    const elevatedAncestors = [];
    for (let anc = widget.parentElement; anc && anc !== document.body && anc !== document.documentElement; anc = anc.parentElement) {
      const cs = getComputedStyle(anc);
      if (cs.display === "contents") {
        continue;
      }
      const isOutsideTurn = anc !== spotlightTurn && !spotlightTurn.contains(anc);
      const hasFixedTrappingContain = /(?:layout|paint|strict|content)/i.test(cs.contain || "");
      const hasIndividualTransform = Boolean(
        (cs.translate && cs.translate !== "none")
        || (cs.rotate && cs.rotate !== "none")
        || (cs.scale && cs.scale !== "none")
      );
      const hasFixedTrappingWillChange = /(?:transform|translate|rotate|scale|filter|backdrop-filter|perspective|contain|clip-path)/i.test(cs.willChange || "");
      const hasStackingContext = cs.isolation === "isolate"
        || cs.zIndex !== "auto"
        || cs.opacity !== "1"
        || cs.transform !== "none"
        || hasIndividualTransform
        || cs.filter !== "none"
        || cs.backdropFilter !== "none"
        || hasFixedTrappingContain
        || hasFixedTrappingWillChange
        || (cs.mixBlendMode && cs.mixBlendMode !== "normal")
        || (cs.maskImage && cs.maskImage !== "none");
      // Never override overflow on scroll containers (e.g. main/.thread-scroll-container):
      // overflow:hidden/auto/clip never clips viewport-fixed descendants once fixed-trapping
      // containment/transforms/clip-path are neutralized, whereas overflow:visible resets
      // scrollTop to 0 and makes virtualizers unmount the spotlighted turn.
      const hasContainmentOrClip = hasFixedTrappingContain
        || Boolean(cs.contentVisibility && cs.contentVisibility !== "visible")
        || (cs.clipPath && cs.clipPath !== "none");
      const hasIdentityTransform = cs.transform === "matrix(1, 0, 0, 1, 0, 0)"
        || cs.transform === "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)";
      const needsUntransform = Boolean(
        (cs.transform !== "none" && (!isOutsideTurn || isHiddenTurn || hasIdentityTransform))
        || hasIndividualTransform
        || cs.filter !== "none"
        || cs.backdropFilter !== "none"
        || (cs.perspective && cs.perspective !== "none")
        || hasFixedTrappingWillChange
      );
      const addedElevated = hasStackingContext && !(anc === spotlightTurn && isHiddenTurn);
      const addedRel = addedElevated && cs.position === "static";
      const addedUncontain = hasContainmentOrClip;
      const addedUntransform = needsUntransform;
      if (addedElevated || addedUncontain || addedUntransform) {
        if (addedElevated) {
          anc.classList.add(WIDGET_SPOTLIGHT_ELEVATED_CLASS);
        }
        if (addedRel) {
          anc.classList.add(WIDGET_SPOTLIGHT_REL_CLASS);
        }
        if (addedUncontain) {
          anc.classList.add(WIDGET_SPOTLIGHT_UNCONTAIN_CLASS);
        }
        if (addedUntransform) {
          anc.classList.add(WIDGET_SPOTLIGHT_UNTRANSFORM_CLASS);
        }
        elevatedAncestors.push({ element: anc, addedElevated, addedRel, addedUncontain, addedUntransform });
      }
    }

    widget.classList.add(WIDGET_SPOTLIGHT_TARGET_CLASS);
    document.documentElement.classList.add(WIDGET_SPOTLIGHT_OPEN_CLASS);

    if (!widget.isConnected || getComputedStyle(widget).display === "none") {
      activeWidgetSpotlight = {
        turn: spotlightTurn,
        widget,
        bar: null,
        elevatedAncestors,
        onClose: null,
        cleanups: []
      };
      closeInteractiveWidgetSpotlight();
      return { ok: false, reason: "widget-hidden" };
    }

    const learningType = inferLearningBlockType(matched.shell, widget) || String(widgetInfo.widgetType || "").trim();
    const label = formatLearningBlockLabel(learningType);

    const bar = document.createElement("div");
    bar.className = WIDGET_SPOTLIGHT_BAR_CLASS;
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", `交互演示：${label}`);

    const title = document.createElement("span");
    title.className = "cgqa-widget-spotlight-title";
    title.textContent = `交互演示 · ${label}`;
    bar.append(title);

    const actions = document.createElement("div");
    actions.className = "cgqa-widget-spotlight-actions";

    if (typeof options.onSyncSnapshot === "function") {
      const syncBtn = document.createElement("button");
      syncBtn.type = "button";
      syncBtn.className = "cgqa-widget-spotlight-btn is-primary";
      syncBtn.textContent = "同步画面到提问";
      syncBtn.addEventListener("click", async () => {
        syncBtn.disabled = true;
        syncBtn.textContent = "同步中…";
        try {
          learningBlockSnapshots.delete(widget);
          await options.onSyncSnapshot();
          if (syncBtn.isConnected) {
            syncBtn.textContent = "已同步";
            setTimeout(() => {
              if (syncBtn.isConnected) {
                syncBtn.disabled = false;
                syncBtn.textContent = "同步画面到提问";
              }
            }, 1200);
          }
        } catch (_error) {
          if (syncBtn.isConnected) {
            syncBtn.disabled = false;
            syncBtn.textContent = "同步画面到提问";
          }
        }
      });
      actions.append(syncBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "cgqa-widget-spotlight-btn";
    closeBtn.textContent = "关闭 (Esc)";
    closeBtn.addEventListener("click", () => {
      closeInteractiveWidgetSpotlight();
    });
    actions.append(closeBtn);
    bar.append(actions);
    document.body.append(bar);

    const onPointerDown = (event) => {
      if (!activeWidgetSpotlight) {
        return;
      }
      if (!widget.isConnected || !spotlightTurn.isConnected) {
        closeInteractiveWidgetSpotlight();
        return;
      }
      const target = event.target;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if ((target && widget.contains(target))
        || (target && bar.contains(target))
        || path.includes(widget)
        || path.includes(bar)
        || (target && target.closest && target.closest("[data-radix-popper-content-wrapper], [role='listbox'], [role='menu']") && !target.closest(".cgqa-root"))) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeInteractiveWidgetSpotlight();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeInteractiveWidgetSpotlight();
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);

    const cleanups = [
      () => document.removeEventListener("pointerdown", onPointerDown, true),
      () => document.removeEventListener("keydown", onKeyDown, true)
    ];

    // Guard against React/virtualizer unmounting the spotlighted turn or widget
    // while Spotlight is open so elevated classes and input listeners never strand the page.
    if (typeof MutationObserver === "function") {
      const watchRoots = uniqueElements([
        widget.parentElement,
        spotlightTurn.parentElement,
        getExchangeShellForTurn(spotlightTurn)?.parentElement || null
      ].filter((node) => node && node.isConnected && node !== document.body && node !== document.documentElement));
      if (watchRoots.length) {
        const detachObserver = new MutationObserver(() => {
          if (!activeWidgetSpotlight) {
            return;
          }
          if (!widget.isConnected || !spotlightTurn.isConnected) {
            closeInteractiveWidgetSpotlight();
          }
        });
        watchRoots.forEach((root) => {
          detachObserver.observe(root, { childList: true });
        });
        cleanups.push(() => detachObserver.disconnect());
      }
    }

    activeWidgetSpotlight = {
      turn: spotlightTurn,
      widget,
      bar,
      elevatedAncestors,
      onClose: options.onClose,
      cleanups
    };
    return { ok: true, label, learningType };
  }

  function normalizeFormulaNodes(root, format) {
    root.querySelectorAll(".katex, math").forEach((node) => {
      if (!root.contains(node) || node.matches("math") && node.closest(".katex")) {
        return;
      }
      const math = node.matches("math") ? node : node.querySelector("math");
      const annotation = node.querySelector("annotation[encoding='application/x-tex']");
      const tex = (annotation?.textContent || "").trim();
      const presentation = math?.cloneNode(true);
      presentation?.querySelectorAll("annotation, annotation-xml").forEach((item) => item.remove());
      const fallback = tex || presentation?.textContent?.trim() || node.querySelector(".katex-html")?.textContent?.trim() || node.textContent || "公式";
      if (format === "text") {
        node.replaceWith(document.createTextNode(fallback));
      } else if (presentation?.querySelector("mi, mn, mo, mtext, mfrac, msqrt, mroot, msub, msup, msubsup, mtable")) {
        if (node.closest(".katex-display")) {
          presentation.setAttribute("display", "block");
        }
        node.replaceWith(presentation);
      } else {
        const readable = document.createElement("span");
        readable.className = "cgqa-rich-math";
        readable.textContent = fallback;
        node.replaceWith(readable);
      }
    });
  }

  function getMediaDescription(node) {
    const label = (node.getAttribute("alt") || node.getAttribute("aria-label") || node.querySelector("title, desc")?.textContent || "").trim();
    if (label) {
      return label;
    }
    return node.matches("svg") ? (node.textContent || "").trim() || "图形" : node.matches("canvas") ? "图表" : "图片";
  }

  function getPortableImageSource(source, clone) {
    const url = resolveSnapshotUrl(source?.currentSrc || source?.getAttribute("src") || clone.getAttribute("src") || "", source?.baseURI);
    if (!source?.complete || !source.naturalWidth || !source.naturalHeight || !url) {
      return url;
    }
    const parsed = new URL(url);
    // Generated images can use temporary object URLs or authenticated local
    // URLs. DIL can also expose SVG as an image data URL. Persist only their
    // already loaded raster pixels, never embedded SVG markup.
    // Cross-origin images retain their public URL without extra requests.
    const embeddedSvg = /^data:image\/svg\+xml(?:[;,])/i.test(url);
    if (!embeddedSvg && parsed.protocol !== "blob:" && (parsed.protocol !== "http:" && parsed.protocol !== "https:"
      || parsed.origin !== new URL(source.baseURI).origin)) {
      return url;
    }
    const cached = imageSnapshots.get(source);
    if (cached?.url === url && cached.width === source.naturalWidth && cached.height === source.naturalHeight) {
      return cached.snapshot;
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      canvas.getContext("2d").drawImage(source, 0, 0);
      const snapshot = canvas.toDataURL("image/png");
      if (snapshot.startsWith("data:image/png;base64,")) {
        imageSnapshots.set(source, {url, width:canvas.width, height:canvas.height, snapshot});
        return snapshot;
      }
    } catch (_error) {
      // A tainted image cannot be copied. The shared sanitizer keeps safe HTTP
      // sources or emits a readable placeholder for an unusable object URL.
    }
    return url;
  }

  function normalizeMediaNodes(root, sources, format) {
    root.querySelectorAll(MEDIA_SELECTOR).forEach((node) => {
      if (!root.contains(node) || node.parentElement.matches(".cgqa-rich-citation")
        || node.matches("svg") && node.parentElement.closest("svg")) {
        return;
      }
      const description = getMediaDescription(node);
      if (format === "text") {
        node.replaceWith(document.createTextNode(`[${description}]`));
        return;
      }
      const source = sources.get(node);
      if (node.matches("canvas")) {
        let dataUrl = "";
        try {
          dataUrl = source?.toDataURL("image/png") || "";
        } catch (_error) {
          // A cross-origin canvas cannot be copied. Keep an explicit fallback.
        }
        const replacement = document.createElement(dataUrl.startsWith("data:image/png;base64,") ? "img" : "span");
        if (replacement.tagName === "IMG") {
          replacement.src = dataUrl;
          replacement.alt = description;
          replacement.className = "cgqa-rich-media";
        } else {
          replacement.className = "cgqa-rich-placeholder";
          replacement.textContent = `[${description}：无法复制图像]`;
        }
        node.replaceWith(replacement);
      } else if (node.matches("img")) {
        node.setAttribute("alt", description);
        node.setAttribute("src", getPortableImageSource(source, node));
        if (source && !node.getAttribute("width") && !node.getAttribute("height") && isExplicitFaviconImage(source)) {
          const size = getSmallIconPixelSize(source);
          if (size) {
            node.setAttribute("width", String(size.width));
            node.setAttribute("height", String(size.height));
          }
        }
      }
    });
  }

  function resolveSnapshotUrl(value, baseURI = document.baseURI) {
    if (!value) {
      return "";
    }
    try {
      return new URL(value, baseURI).href;
    } catch (_error) {
      return "";
    }
  }

  function getSnapshotRichClass(source) {
    if (!source) {
      return "";
    }
    const inlineElement = source.matches(INLINE_PHRASING_SELECTOR);
    const insideParagraph = Boolean(source.closest("p"));
    const component = RICH_COMPONENT_CLASSES[source.getAttribute("data-d-component")];
    if (component) {
      return inlineElement || insideParagraph ? "" : `cgqa-rich-${component}`;
    }
    if (isContentCardControl(source)) {
      return inlineElement || insideParagraph ? "" : "cgqa-rich-card";
    }
    // Translate explicit live layout into our own vocabulary. Never retain
    // host utility classes or its style rules in the persisted response.
    if (source.isConnected && source.matches("div, section") && !insideParagraph && source.children.length > 1
      && !source.matches(`${TURN_SELECTOR}, ${ASSISTANT_CONTENT_ROOT_SELECTOR}`)) {
      const style = getComputedStyle(source);
      if (style.display === "grid") {
        return "cgqa-rich-grid";
      }
      if (style.display === "flex" && style.flexDirection === "row") {
        return "cgqa-rich-row";
      }
    }
    return "";
  }

  function normalizeSnapshotLayout(root, sources) {
    root.querySelectorAll("*").forEach((node) => {
      if (!root.contains(node)) {
        return;
      }
      const source = sources.get(node);
      const richClass = getSnapshotRichClass(source);
      const classes = [...node.classList].filter((name) => /^cgqa-rich-(card|row|grid|list|title|text|media|placeholder|math|citation|widget|widget-stage|widget-caption|widget-meta|widget-summary|widget-controls|widget-control|widget-option)$/.test(name)
        || node.matches("code") && /^language-[\w-]+$/.test(name));
      if (richClass) {
        classes.push(richClass);
      }
      if (node.namespaceURI === "http://www.w3.org/2000/svg") {
        // SVG presentation frequently lives in inline styles. Translate only
        // presentation properties; the shared sanitizer validates their values.
        const computed = source?.isConnected ? getComputedStyle(source) : null;
        for (const attribute of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "fill-rule", "opacity", "fill-opacity", "stroke-opacity", "font-size", "text-anchor", "dominant-baseline"]) {
          const explicit = node.style.getPropertyValue(attribute) || node.getAttribute(attribute);
          const resolved = computed?.getPropertyValue(attribute);
          // Keep inherited foreground paint tied to the destination theme.
          // Explicit presentation colors still describe the chart's design.
          const value = !explicit && computed && (attribute === "fill" || attribute === "stroke") && resolved === computed.color
            ? "currentColor" : explicit || resolved;
          if (value) {
            node.setAttribute(attribute, value);
          }
        }
      }
      node.removeAttribute("class");
      node.removeAttribute("style");
      if (classes.length) {
        node.setAttribute("class", [...new Set(classes)].join(" "));
      }
      if (node.matches("a[href]")) {
        node.setAttribute("href", resolveSnapshotUrl(node.getAttribute("href"), source?.baseURI));
      }
      const insideParagraph = Boolean(node.closest("p"));
      if (node.matches("button")) {
        const replacement = document.createElement(insideParagraph ? "span" : "div");
        if (!insideParagraph) {
          replacement.className = richClass || "cgqa-rich-card";
        }
        replacement.append(...node.childNodes);
        node.replaceWith(replacement);
      } else if (node.matches("div") && insideParagraph && !node.querySelector(CITATION_FORBIDDEN_DESCENDANT_SELECTOR)) {
        // HTML5 parsers forcibly close <p> when encountering a <div>. Keep
        // inline React/DIL wrappers inside paragraphs as phrasing <span>s.
        const replacement = document.createElement("span");
        replacement.append(...node.childNodes);
        node.replaceWith(replacement);
      } else if (node.getAttribute("role") === "button") {
        node.removeAttribute("role");
        node.removeAttribute("tabindex");
      }
    });
  }

  function unwrapElement(element) {
    const parent = element.parentNode;
    if (!parent) {
      return;
    }
    while (element.firstChild) {
      parent.insertBefore(element.firstChild, element);
    }
    element.remove();
  }

  function createTextWalker(root) {
    return document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue) {
          return NodeFilter.FILTER_REJECT;
        }
        const parent = node.parentElement;
        if (parent && isInsideNonContent(parent)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!parent && node.parentNode !== root) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
  }

  function getTextOffset(root, targetNode, targetOffset) {
    if (!root || !targetNode || !isInContentRoot(root, targetNode)) {
      return -1;
    }

    try {
      const range = document.createRange();
      range.setStart(root, 0);
      range.setEnd(targetNode, clampDomOffset(targetNode, targetOffset));
      return getLinearText(range.cloneContents()).length;
    } catch (_error) {
      return -1;
    }
  }

  function clampDomOffset(node, offset) {
    const maxOffset = node.nodeType === Node.TEXT_NODE
      ? node.nodeValue.length
      : node.childNodes.length;
    return clampNumber(offset, 0, maxOffset);
  }

  function clampNumber(value, min, max) {
    if (!Number.isFinite(value)) {
      return min;
    }
    return Math.min(Math.max(value, min), max);
  }

  function getRangeOffsets(root, range) {
    return trimTextOffsets(root, {
      startOffset: getTextOffset(root, range.startContainer, range.startOffset),
      endOffset: getTextOffset(root, range.endContainer, range.endOffset)
    });
  }

  function trimTextOffsets(root, offsets) {
    let startOffset = offsets.startOffset;
    let endOffset = offsets.endOffset;
    if (startOffset < 0 || endOffset < 0 || endOffset <= startOffset) {
      return { startOffset, endOffset };
    }

    const text = getLinearText(root);
    startOffset = clampNumber(startOffset, 0, text.length);
    endOffset = clampNumber(endOffset, 0, text.length);

    while (startOffset < endOffset && isBoundaryWhitespace(text[startOffset])) {
      startOffset += 1;
    }
    while (endOffset > startOffset && isBoundaryWhitespace(text[endOffset - 1])) {
      endOffset -= 1;
    }

    return { startOffset, endOffset };
  }

  function isBoundaryWhitespace(character) {
    return /\s/.test(character || "");
  }

  function makeAnchorText(root, startOffset, endOffset) {
    const text = getLinearText(root);
    return {
      exactText: text.slice(startOffset, endOffset),
      prefixText: text.slice(Math.max(0, startOffset - 40), startOffset),
      suffixText: text.slice(endOffset, Math.min(text.length, endOffset + 40))
    };
  }

  function createAnchorFromRange(markdown, range, markdownIndex) {
    const offsets = getRangeOffsets(markdown, range);
    if (!isValidTextSpan(offsets)) {
      return null;
    }
    return {
      ...offsets,
      markdownIndex,
      ...makeAnchorText(markdown, offsets.startOffset, offsets.endOffset)
    };
  }

  function isValidTextSpan(offsets) {
    return Boolean(offsets && offsets.startOffset >= 0 && offsets.endOffset > offsets.startOffset);
  }

  function validateSelection(selection) {
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return { ok: false, reason: "请先选择一段 ChatGPT 回复正文。" };
    }

    const range = selection.getRangeAt(0);
    const startTurn = getTurn(range.startContainer);
    const endTurn = getTurn(range.endContainer);
    if (!startTurn || !endTurn) {
      return { ok: false, reason: "未能识别选区所属的 ChatGPT 回复，当前页面结构需要重新适配。", code: "unrecognized-turn" };
    }
    if (getTurnRole(startTurn) !== "assistant" || getTurnRole(endTurn) !== "assistant") {
      return { ok: false, reason: "请选择 ChatGPT 的回复正文，不要选择用户消息或页面控件。", code: "not-assistant" };
    }
    if (startTurn !== endTurn) {
      return { ok: false, reason: "暂不支持跨回复提问，请重新选择同一条回复中的内容。", code: "cross-turn" };
    }

    const startContentRoot = getContentRootContainingNode(startTurn, range.startContainer);
    const endContentRoot = getContentRootContainingNode(startTurn, range.endContainer);
    if (!startContentRoot || !endContentRoot) {
      return { ok: false, reason: isBadSelectionNode(range.startContainer) || isBadSelectionNode(range.endContainer)
        ? "请只选择 ChatGPT 回复正文，不要选择思考提示或操作按钮。"
        : "当前选区所在的正文结构暂未识别，请尝试选择回复中的普通段落。" };
    }
    if (startContentRoot !== endContentRoot) {
      return { ok: false, reason: "暂不支持跨思考分段选择，请只选择同一段回复正文。" };
    }

    const markdown = startContentRoot;
    const markdownIndex = getContentRootIndex(startTurn, markdown);
    const sourceMessage = getMessageNodeForContentRoot(markdown);

    if (isBadSelectionNode(range.startContainer) || isBadSelectionNode(range.endContainer)) {
      return { ok: false, reason: "请只选择 ChatGPT 回复正文内容。" };
    }

    const selectedText = normalizeText(selection.toString()).trim();
    if (!selectedText) {
      return { ok: false, reason: "选择内容为空。" };
    }

    const anchor = createAnchorFromRange(markdown, range, markdownIndex);
    if (!anchor) {
      return { ok: false, reason: "当前选区结构过于复杂，无法稳定定位。" };
    }

    const complex = isInsideComplexContent(range.startContainer) || isInsideComplexContent(range.endContainer);

    return {
      ok: true,
      range,
      turn: startTurn,
      markdown,
      markdownIndex,
      sourceMessageId: getMessageIdFromNode(sourceMessage),
      selectedText,
      complex,
      ...anchor
    };
  }

  function attachSelectionAction(button, context = {}) {
    let timer = 0;
    let attachedGroup = null;
    let disposed = false;
    const startedAt = Date.now();

    const releaseGroup = () => {
      if (attachedGroup) {
        attachedGroup.classList.remove(ATTACHED_SELECTION_GROUP_CLASS);
        attachedGroup.style.removeProperty("--cgqa-selection-toolbar-height");
        attachedGroup = null;
      }
    };

    const cleanup = () => {
      disposed = true;
      clearTimeout(timer);
      timer = 0;
      releaseGroup();
    };

    const tryAttach = () => {
      timer = 0;
      if (disposed) {
        return;
      }
      const target = findOfficialSelectionButtonGroup();
      if (target) {
        if (attachedGroup && attachedGroup !== target.group) {
          releaseGroup();
        }
        attachedGroup = target.group;
        prepareOfficialSelectionGroup(target.group, target.officialButton);
        if (button.parentElement !== target.group) {
          target.group.append(button);
        }
      }

      if (Date.now() - startedAt >= OFFICIAL_SELECTION_ATTACH_TIMEOUT_MS) {
        if (!isSelectionActionVisible(button) && hasActiveTextSelection()) {
          releaseGroup();
          if (typeof context.onFallback === "function") {
            context.onFallback();
          } else if (typeof context.showToast === "function") {
            context.showToast("未找到 ChatGPT 选择工具条，请重新选择正文内容。");
          }
        }
        return;
      }

      timer = window.setTimeout(tryAttach, 50);
    };

    tryAttach();
    return cleanup;
  }

  function findOfficialSelectionButtonGroup() {
    const buttons = Array.from(document.querySelectorAll("button")).filter((button) => {
      if (
        button.closest(PLUGIN_UI_SELECTOR)
        || button.classList.contains(ATTACHED_SELECTION_BUTTON_CLASS)
        || button.classList.contains("cgqa-quote-chip")
      ) {
        return false;
      }
      const text = `${button.getAttribute("aria-label") || ""} ${button.textContent || ""}`.trim();
      return /询问\s*ChatGPT|Ask\s*ChatGPT/i.test(text)
        || (isInsideOfficialSelectionToolbar(button) && /引用|Quote/i.test(text));
    });
    const officialButton = buttons.find(isSelectionActionVisible);
    if (!officialButton || !officialButton.parentElement) {
      return null;
    }
    return {
      group: officialButton.parentElement,
      officialButton
    };
  }

  function prepareOfficialSelectionGroup(group, officialButton) {
    const buttonHeight = Math.round(officialButton.getBoundingClientRect().height);
    group.classList.add(ATTACHED_SELECTION_GROUP_CLASS);
    if (buttonHeight > 0) {
      group.style.setProperty("--cgqa-selection-toolbar-height", `${buttonHeight}px`);
    }
  }

  function isInsideOfficialSelectionToolbar(button) {
    return Boolean(
      button.closest(".fixed.select-none")
      || button.parentElement && /\bshadow-long\b/.test(button.parentElement.className || "")
    );
  }

  function isSelectionActionVisible(element) {
    if (!element.isConnected || !isVisibleElement(element) || getComputedStyle(element).pointerEvents === "none") {
      return false;
    }
    const rect = element.getBoundingClientRect();
    let left = Math.max(0, rect.left);
    let right = Math.min(window.innerWidth, rect.right);
    let top = Math.max(0, rect.top);
    let bottom = Math.min(window.innerHeight, rect.bottom);
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility !== "visible" || Number(style.opacity) < 0.05) {
        return false;
      }
      if (node !== element) {
        const bounds = node.getBoundingClientRect();
        if (/hidden|clip|auto|scroll/.test(style.overflowX)) {
          left = Math.max(left, bounds.left);
          right = Math.min(right, bounds.right);
        }
        if (/hidden|clip|auto|scroll/.test(style.overflowY)) {
          top = Math.max(top, bounds.top);
          bottom = Math.min(bottom, bounds.bottom);
        }
      }
    }
    if (right <= left || bottom <= top) {
      return false;
    }
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return Boolean(hit && (hit === element || element.contains(hit)));
  }

  function hasActiveTextSelection() {
    const selection = window.getSelection();
    return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
  }

  function findTextPosition(root, offset, boundary = "end") {
    const walker = createTextWalker(root);
    let currentOffset = 0;
    let node = walker.nextNode();

    while (node) {
      const nextOffset = currentOffset + node.nodeValue.length;
      // At a shared text offset, start in the next node and end in the
      // preceding one so restoration keeps the selected code/body boundary.
      if (offset < nextOffset || offset === nextOffset && boundary === "end") {
        return { node, offset: Math.max(0, offset - currentOffset) };
      }
      currentOffset = nextOffset;
      node = walker.nextNode();
    }

    return null;
  }

  function createRangeFromOffsets(root, startOffset, endOffset) {
    const start = findTextPosition(root, startOffset, "start");
    const end = findTextPosition(root, endOffset);
    if (!start || !end) {
      return null;
    }

    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return range;
  }

  function getThreadMarkSelector(threadId) {
    return `${MARK_SELECTOR}[data-thread-id='${CSS.escape(threadId)}']`;
  }

  function getThreadChipSelector(threadId) {
    return `${CHIP_SELECTOR}[data-thread-id='${CSS.escape(threadId)}']`;
  }

  function applyQuotePartDataset(element, thread, options = {}) {
    element.dataset.quoteId = thread.quoteId;
    element.dataset.threadId = thread.threadId;
    element.dataset.displayIndex = String(thread.displayIndex || "");
    if (options.draft) {
      element.dataset.draft = "true";
    }
  }

  function clearQuotePartDataset(element) {
    delete element.dataset.quoteId;
    delete element.dataset.threadId;
    delete element.dataset.displayIndex;
    delete element.dataset.draft;
  }

  function insertInlineChip(mark, thread, options) {
    getChipInsertionAnchor(mark).after(createChipElement(thread, options));
  }

  function createMarkElement(thread, options = {}) {
    const mark = document.createElement("span");
    mark.className = "cgqa-quote-mark";
    applyQuotePartDataset(mark, thread, options);
    return mark;
  }

  function createChipElement(thread, options = {}) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "cgqa-quote-chip";
    applyQuotePartDataset(chip, thread, options);
    chip.textContent = getChipText(thread);
    chip.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      globalThis.CGQAApp && globalThis.CGQAApp.openThread(thread.threadId);
    });

    return chip;
  }

  function createBlockReferenceChip(thread, options = {}) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = BLOCK_REFERENCE_CHIP_CLASS;
    applyQuotePartDataset(chip, thread, options);
    chip.textContent = getChipText(thread);
    chip.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      globalThis.CGQAApp && globalThis.CGQAApp.openThread(thread.threadId);
    });
    return chip;
  }

  function createBlockReferenceMoreButton(hiddenChips) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = BLOCK_REFERENCE_MORE_CLASS;
    more.textContent = `更多 ${hiddenChips.length}`;
    more.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const threads = hiddenChips.map((chip) => {
        return globalThis.CGQAApp && globalThis.CGQAApp.getThread
          ? globalThis.CGQAApp.getThread(chip.dataset.threadId)
          : null;
      }).filter(Boolean);
      if (threads.length === 1) {
        globalThis.CGQAApp.openThread(threads[0].threadId);
        return;
      }
      if (threads.length > 1) {
        CGQASidebar.showThreadChoiceMenu(more.getBoundingClientRect(), threads, (threadId) => {
          globalThis.CGQAApp && globalThis.CGQAApp.openThread(threadId);
        });
      }
    });
    return more;
  }

  function applySurfaceMark(block, thread, options = {}) {
    block.classList.add("cgqa-quote-mark", SURFACE_MARK_CLASS);
    applyQuotePartDataset(block, thread, options);
  }

  function clearSurfaceMark(mark) {
    mark.classList.remove("cgqa-quote-mark", SURFACE_MARK_CLASS, "is-active");
    clearQuotePartDataset(mark);
  }

  function createBlockReferenceBar(block) {
    const bar = document.createElement("div");
    bar.className = BLOCK_REFERENCE_BAR_CLASS;
    if (globalThis.CGQATheme && typeof CGQATheme.applyHostColorScheme === "function") {
      CGQATheme.applyHostColorScheme(bar);
    }
    bar.dataset.cgqaBlockReferenceKind = getBlockReferenceKind(block);
    const chips = document.createElement("div");
    chips.className = "cgqa-block-reference-chips";
    const note = document.createElement("span");
    note.className = "cgqa-block-reference-note";
    note.textContent = getBlockReferenceNote(block);
    bar.append(chips, note);
    block.parentNode.insertBefore(bar, block);
    return bar;
  }

  function getBlockReferenceBar(block) {
    const previous = block.previousElementSibling;
    if (previous && previous.classList.contains(BLOCK_REFERENCE_BAR_CLASS)) {
      return previous;
    }
    return createBlockReferenceBar(block);
  }

  function getBlockReferenceKind(block) {
    return block && (block.matches("table") || block.querySelector("table")) ? "table" : "code";
  }

  function getBlockReferenceNote(block) {
    return getBlockReferenceKind(block) === "table" ? "引用自下方表格" : "引用自下方代码块";
  }

  function getBlockReferenceChips(bar) {
    return Array.from(bar.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}`));
  }

  function updateBlockReferenceBar(bar) {
    const chips = getBlockReferenceChips(bar);
    const oldMore = bar.querySelector(`.${BLOCK_REFERENCE_MORE_CLASS}`);
    if (oldMore) {
      oldMore.remove();
    }

    chips.forEach((chip, index) => {
      chip.hidden = index >= BLOCK_REFERENCE_VISIBLE_LIMIT;
    });

    const hiddenChips = chips.slice(BLOCK_REFERENCE_VISIBLE_LIMIT);
    if (hiddenChips.length > 0) {
      const note = bar.querySelector(".cgqa-block-reference-note");
      bar.insertBefore(createBlockReferenceMoreButton(hiddenChips), note || null);
    }
  }

  function removeBlockReferenceChip(chip) {
    const bar = chip.closest(`.${BLOCK_REFERENCE_BAR_CLASS}`);
    chip.remove();
    if (!bar) {
      return;
    }
    if (getBlockReferenceChips(bar).length === 0) {
      bar.remove();
      return;
    }
    updateBlockReferenceBar(bar);
  }

  function getChipText(thread) {
    const count = (thread.messages || []).filter((message) => message.role === "user").length;
    return count > 0 ? `提问 ${thread.displayIndex} · ${count}` : `提问 ${thread.displayIndex}`;
  }

  function useCustomHighlights() {
    return Boolean(globalThis.CGQAQuoteHighlights && CGQAQuoteHighlights.isSupported());
  }

  function updateMarkChip(thread, options = {}) {
    return CGQAQuoteHighlights.syncThreadMark(thread, options, insertInlineChip);
  }

  function unwrapMark(mark) {
    if (mark.classList.contains(SURFACE_MARK_CLASS)) {
      clearSurfaceMark(mark);
      return;
    }

    const parent = mark.parentNode;
    if (!parent) {
      mark.remove();
      return;
    }

    while (mark.firstChild) {
      const child = mark.firstChild;
      parent.insertBefore(child, mark);
    }
    mark.remove();
    parent.normalize();
  }

  function clearRenderedMarks() {
    if (globalThis.CGQAQuoteHighlights) {
      CGQAQuoteHighlights.clear();
    }
    document.querySelectorAll(CHIP_SELECTOR).forEach((chip) => {
      chip.remove();
    });
    document.querySelectorAll(`.${BLOCK_REFERENCE_BAR_CLASS}`).forEach((bar) => {
      bar.remove();
    });
    document.querySelectorAll(MARK_SELECTOR).forEach((mark) => {
      unwrapMark(mark);
    });
  }

  function removeThreadMark(threadId) {
    if (!threadId) {
      return;
    }
    if (globalThis.CGQAQuoteHighlights) {
      CGQAQuoteHighlights.removeThread(threadId);
    }
    document.querySelectorAll(getThreadChipSelector(threadId)).forEach((chip) => chip.remove());
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(threadId)}']`).forEach(removeBlockReferenceChip);
    document.querySelectorAll(getThreadMarkSelector(threadId)).forEach(unwrapMark);
  }

  function promoteThreadMark(thread, restoreContext) {
    const present = updateMarkChip(thread, { persisted: true, restoreContext });
    if (restoreContext) restoreContext.missingMark = present ? null : thread;
    return present;
  }

  function hasThreadMark(threadId) {
    return Boolean(threadId && (
      (globalThis.CGQAQuoteHighlights && CGQAQuoteHighlights.hasThread(threadId))
      || document.querySelector(getThreadMarkSelector(threadId))
      || document.querySelector(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(threadId)}']`)
    ));
  }

  function setActiveMark(threadId) {
    if (globalThis.CGQAQuoteHighlights) {
      CGQAQuoteHighlights.setActiveThread(threadId || "");
    }
    document.querySelectorAll(MARK_SELECTOR).forEach((mark) => {
      mark.classList.toggle("is-active", mark.dataset.threadId === threadId);
    });
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}`).forEach((chip) => {
      chip.classList.toggle("is-active", chip.dataset.threadId === threadId);
    });
  }

  function wrapRange(markdown, range, thread, options = {}) {
    const offsets = getRangeOffsets(markdown, range);
    const slices = offsets.startOffset >= 0 && offsets.endOffset > offsets.startOffset
      ? getTextSlicesByOffsets(markdown, offsets.startOffset, offsets.endOffset)
      : [];

    if (slices.length === 0) {
      return false;
    }

    if (useCustomHighlights()) {
      const ranges = CGQAQuoteHighlights.createRangesFromSlices(slices);
      return CGQAQuoteHighlights.registerThread(thread, {
        ranges,
        container: markdown,
        draft: Boolean(options.draft)
      });
    }

    try {
      for (let index = slices.length - 1; index >= 0; index -= 1) {
        const includeChip = options.includeChip !== false && index === slices.length - 1;
        wrapTextSlice(slices[index], thread, includeChip, options);
      }
      return true;
    } catch (_error) {
      return false;
    }
  }

  function getTextSlicesByOffsets(root, startOffset, endOffset) {
    const slices = [];
    const trimmed = trimTextOffsets(root, { startOffset, endOffset });
    startOffset = trimmed.startOffset;
    endOffset = trimmed.endOffset;
    if (startOffset < 0 || endOffset <= startOffset) {
      return slices;
    }

    const walker = createTextWalker(root);
    let currentOffset = 0;
    let node = walker.nextNode();

    while (node) {
      const nextOffset = currentOffset + node.nodeValue.length;
      if (nextOffset > startOffset && currentOffset < endOffset) {
        const start = Math.max(0, startOffset - currentOffset);
        const end = Math.min(node.nodeValue.length, endOffset - currentOffset);
        if (end > start && !isWhitespaceOnly(node.nodeValue.slice(start, end))) {
          slices.push({ node, start, end });
        }
      }
      if (nextOffset >= endOffset) {
        break;
      }
      currentOffset = nextOffset;
      node = walker.nextNode();
    }

    return slices;
  }

  function isWhitespaceOnly(text) {
    return !text || /^\s+$/.test(text);
  }

  function getChipInsertionAnchor(mark) {
    let anchor = getInlineCodeAncestor(mark) || mark;
    while (anchor && anchor.parentElement) {
      const outerMark = anchor.parentElement.closest(MARK_SELECTOR);
      if (!outerMark) {
        break;
      }
      anchor = getInlineCodeAncestor(outerMark) || outerMark;
    }
    return anchor;
  }

  function wrapTextSlice(slice, thread, includeChip, options = {}) {
    let selectedNode = slice.node;
    if (slice.end < selectedNode.nodeValue.length) {
      selectedNode.splitText(slice.end);
    }
    if (slice.start > 0) {
      selectedNode = selectedNode.splitText(slice.start);
    }

    const mark = createMarkElement(thread, options);
    selectedNode.parentNode.insertBefore(mark, selectedNode);
    mark.insertBefore(selectedNode, mark.firstChild);
    if (includeChip) {
      insertInlineChip(mark, thread, options);
    }
  }

  function markSurfaceBlock(markdown, range, thread, options = {}) {
    const complex = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    const block = complex ? complex.closest(SURFACE_SELECTOR) : null;
    if (!block || !markdown.contains(block)) {
      return false;
    }

    if (useCustomHighlights()) {
      const ranges = CGQAQuoteHighlights.createRangesForSurface(block);
      return CGQAQuoteHighlights.registerThread(thread, {
        ranges,
        container: markdown,
        hitElements: [block],
        draft: Boolean(options.draft)
      });
    }

    if (block.closest(MARK_SELECTOR) || block.querySelector(MARK_SELECTOR)) {
      return false;
    }

    applySurfaceMark(block, thread, options);
    return true;
  }

  function markBlockReference(markdown, range, thread, options = {}) {
    const block = getSharedBlockReferenceTarget(markdown, range);
    if (!block || !block.parentNode) {
      return false;
    }
    const bar = getBlockReferenceBar(block);
    if (bar.querySelector(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`)) {
      return false;
    }
    const chips = bar.querySelector(".cgqa-block-reference-chips");
    chips.append(createBlockReferenceChip(thread, options));
    updateBlockReferenceBar(bar);
    return true;
  }

  function markComplexContent(markdown, range, thread, options = {}) {
    if (getSharedBlockReferenceTarget(markdown, range)) {
      return markBlockReference(markdown, range, thread, options);
    }

    return markSurfaceBlock(markdown, range, thread, options);
  }

  function renderThreadMark(thread, restoreContext) {
    const turn = findTurnForThread(thread, restoreContext);
    // Only the immediate rebuild may reuse the preceding batch lookup.
    const knownMissing = restoreContext?.missingMark === thread;
    if (knownMissing) restoreContext.missingMark = null;
    if (!turn || (!knownMissing && hasThreadMark(thread.threadId))) {
      return false;
    }

    const resolved = resolveAnchorMarkdownAndRange(turn, thread.anchor || {});
    if (!resolved) {
      return false;
    }
    const { markdown, range } = resolved;

    if (isInsideComplexContent(range.startContainer) || isInsideComplexContent(range.endContainer)) {
      return markComplexContent(markdown, range, thread);
    }

    return wrapRange(markdown, range, thread);
  }

  function renderDraftThreadMark(thread, markdown, range) {
    if (!thread || !markdown || !range || hasThreadMark(thread.threadId)) {
      return false;
    }

    if (isInsideComplexContent(range.startContainer) || isInsideComplexContent(range.endContainer)) {
      return markComplexContent(markdown, range, thread, { draft: true });
    }

    return wrapRange(markdown, range, thread, { draft: true });
  }

  function resolveAnchorRange(markdown, anchor) {
    const offsetRange = findRangeByOffsets(markdown, anchor);
    return offsetRange || findRangeByContext(markdown, anchor);
  }

  function resolveAnchorMarkdownAndRange(turn, anchor) {
    const markdowns = getAssistantContentRoots(turn);
    const preferredIndex = Number.isInteger(anchor.markdownIndex) ? anchor.markdownIndex : -1;
    const candidates = preferredIndex >= 0 && markdowns[preferredIndex]
      ? [markdowns[preferredIndex], ...markdowns.filter((_, index) => index !== preferredIndex)]
      : markdowns;

    for (const markdown of candidates) {
      const range = resolveAnchorRange(markdown, anchor);
      if (range) {
        return { markdown, range };
      }
    }

    return null;
  }

  function findRangeByOffsets(markdown, anchor) {
    if (!Number.isInteger(anchor.startOffset) || !Number.isInteger(anchor.endOffset)) {
      return null;
    }

    const trimmed = trimTextOffsets(markdown, {
      startOffset: anchor.startOffset,
      endOffset: anchor.endOffset
    });
    if (!isValidTextSpan(trimmed)) {
      return null;
    }

    const exact = getLinearText(markdown).slice(trimmed.startOffset, trimmed.endOffset);
    if (exact !== anchor.exactText) {
      return null;
    }

    return createRangeFromOffsets(markdown, trimmed.startOffset, trimmed.endOffset);
  }

  function findTurnForThread(thread, restoreContext) {
    const anchor = thread.anchor || {};
    const messageId = anchor.sourceMessageId || thread.sourceMessageId;
    const turnId = anchor.sourceTurnId || thread.sourceTurnId;
    if (!restoreContext) {
      return findAssistantTurnById("message", messageId) || findAssistantTurnById("turn", turnId);
    }
    if (!restoreContext.byMessageId) {
      const byMessageId = new Map();
      const byTurnId = new Map();
      for (const turn of getAssistantTurns()) {
        const message = getMessageId(turn);
        const id = getTurnId(turn);
        if (message && !byMessageId.has(message)) byMessageId.set(message, turn);
        if (id && !byTurnId.has(id)) byTurnId.set(id, turn);
      }
      restoreContext.byMessageId = byMessageId;
      restoreContext.byTurnId = byTurnId;
    }
    return restoreContext.byMessageId.get(messageId) || restoreContext.byTurnId.get(turnId) || null;
  }

  function findAssistantTurnById(kind, id) {
    if (!id) {
      return null;
    }
    return getAssistantTurns().find((turn) => (kind === "message" ? getMessageId(turn) : getTurnId(turn)) === id) || null;
  }

  function findRangeByContext(markdown, anchor) {
    const text = getLinearText(markdown);
    const exactText = anchor.exactText || "";
    if (!exactText) {
      return null;
    }

    const matches = [];
    let index = text.indexOf(exactText);
    while (index >= 0) {
      const prefix = text.slice(Math.max(0, index - (anchor.prefixText || "").length), index);
      const suffix = text.slice(index + exactText.length, index + exactText.length + (anchor.suffixText || "").length);
      if ((!anchor.prefixText || prefix === anchor.prefixText) && (!anchor.suffixText || suffix === anchor.suffixText)) {
        matches.push(index);
      }
      index = text.indexOf(exactText, index + 1);
    }

    if (matches.length !== 1) {
      return null;
    }

    return createRangeFromOffsets(markdown, matches[0], matches[0] + exactText.length);
  }

  function queryElements(root, selector) {
    const scope = root || document;
    const elements = [];
    if (scope.nodeType === Node.ELEMENT_NODE && scope.matches(selector)) {
      elements.push(scope);
    }
    elements.push(...Array.from(scope.querySelectorAll(selector)));
    return elements;
  }

  const USER_TEXT_NOISE_SELECTOR = "button, [role='button'], [role='toolbar'], [role='menu'], [role='status'], [role='alert'], .sr-only, [hidden], [aria-hidden='true'], script, style, .cgqa-quote-chip, .cgqa-block-reference-bar";

  function getAllTurns(root = document) {
    const activeBranchCache = new Map();
    const turns = queryElements(root, TURN_SELECTOR)
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR) && isInActivePageBranch(node, activeBranchCache))
      .map(getTurnContainerForMessageNode);
    const leaves = new Set(uniqueElements(turns).filter((turn) => getTurnRole(turn)));
    // Once an ancestor was visited its entire chain has already been removed.
    // This keeps only the innermost candidates without comparing every pair.
    const visited = new Set();
    for (const turn of leaves) {
      for (let parent = turn.parentElement; parent && !visited.has(parent); parent = parent.parentElement) {
        visited.add(parent);
        leaves.delete(parent);
      }
    }
    return sortElementsByDocumentOrder(Array.from(leaves));
  }

  function createTurnScanContext() {
    const turns = getAllTurns();
    const tailTurn = turns[turns.length - 1] || null;
    return {
      tailTurn,
      container: getTurnScanContainer(tailTurn),
      createdAt: Date.now()
    };
  }

  function getTurnScanContainer(tailTurn) {
    const candidates = [
      getChatScrollRoot(),
      tailTurn && tailTurn.closest("main"),
      document.querySelector("main"),
      tailTurn && tailTurn.parentElement,
      document.body,
      document.documentElement
    ];

    return candidates.find((node) => {
      if (!node || !node.isConnected) {
        return false;
      }
      return !tailTurn || node === tailTurn || node.contains(tailTurn);
    }) || document.body || document.documentElement;
  }

  function getPendingResponseWatchTarget(context) {
    if (context && context.container && context.container.isConnected) {
      return context.container;
    }
    return document.body || document.documentElement;
  }

  function getAssistantWatchTarget(signature, context, verifiedTurn) {
    const turn = verifiedTurn || getAssistantTurnBySignature(signature, context);
    // New cards and response fragments can be siblings of the initial body.
    // Watch the bounded current reply for the lifetime of pending capture.
    return turn && turn.isConnected ? turn : null;
  }

  function getTurnsFromScanContext(context) {
    if (!context || !context.tailTurn || !context.tailTurn.isConnected) {
      return null;
    }
    const container = context.container && context.container.isConnected
      ? context.container
      : context.tailTurn.parentElement;
    if (!container || !container.isConnected) {
      return null;
    }
    const turns = getAllTurns(container).filter((turn) => {
      return Boolean(context.tailTurn.compareDocumentPosition(turn) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    return turns.length ? turns : null;
  }

  function getTurnScope(context) {
    return context ? getTurnsFromScanContext(context) || [] : getAllTurns();
  }

  function getUserMessageText(message) {
    if (!message) {
      return "";
    }
    if (!message.querySelector(USER_TEXT_NOISE_SELECTOR)) {
      return normalizeText(message.textContent || "").trim();
    }
    const clone = message.cloneNode(true);
    clone.querySelectorAll(USER_TEXT_NOISE_SELECTOR).forEach((node) => node.remove());
    return normalizeText(clone.textContent || "").trim();
  }

  function getTurnText(turn) {
    const role = getTurnRole(turn);
    const message = getMessageNodeByRole(turn, role) || turn;
    if (role === "assistant") {
      return getAssistantContentText(getResponseContentRoots(turn));
    }
    return getUserMessageText(message);
  }

  function getThoughtBoundaryNodes(root) {
    const widgetShells = getTurnLearningBlocks(root).map((entry) => entry.shell);
    return [...root.querySelectorAll(`button, [role='button'], details, ${THOUGHT_SECTION_SELECTOR}`)]
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR)
        && !node.closest(LEARNING_BLOCK_EXPLICIT_SELECTOR)
        && !widgetShells.some((shell) => shell === node || shell.contains(node))
        && isThoughtSection(node));
  }

  function getResponseContentRoots(turn) {
    const roots = getAssistantContentRoots(turn);
    const lastRoot = roots[roots.length - 1];
    if (!lastRoot) {
      return [];
    }
    // Separate actual thought sections, not arbitrary rendering containers.
    const boundary = getThoughtBoundaryNodes(turn).filter((node) => !node.contains(lastRoot)
      && Boolean(node.compareDocumentPosition(lastRoot) & Node.DOCUMENT_POSITION_FOLLOWING)).pop();
    return boundary ? roots.filter((root) => Boolean(boundary.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING)) : roots;
  }

  function getAssistantContentText(contentRoots, options = {}) {
    return contentRoots.map((root) => getReadableText(root, options)).filter((text) => text.trim()).join("\n\n");
  }

  function getAssistantContentHtml(contentRoots, options = {}) {
    const mode = options.mode === "stream" ? "stream" : "final";
    return contentRoots
      .map((root) => (mode === "stream" ? getContentSnapshotHtml(root, { mode }) : getSanitizedHtml(root, { mode })))
      .filter(Boolean)
      .join("");
  }

  function buildAssistantMessageRecord(turn, index, options = {}) {
    const message = getMessageNode(turn);
    const contentRoots = getResponseContentRoots(turn);
    const text = getAssistantContentText(contentRoots, options);
    const html = getAssistantContentHtml(contentRoots, options);
    const legacyMatchTexts = [];
    let proseOutsideWidgets = "";
    if (options.mode !== "stream" && html.includes("cgqa-rich-widget")) {
      const legacyText = getAssistantContentText(contentRoots, { ...options, skipLearningBlocks: true });
      if (legacyText && legacyText !== text) {
        legacyMatchTexts.push(legacyText);
      }
      proseOutsideWidgets = getAssistantContentText(contentRoots, { ...options, omitLearningBlocks: true });
      if (proseOutsideWidgets && proseOutsideWidgets.length >= 24
        && proseOutsideWidgets !== text && !legacyMatchTexts.includes(proseOutsideWidgets)) {
        legacyMatchTexts.push(proseOutsideWidgets);
      }
    }
    return {
      index,
      turn,
      turnId: getTurnId(turn),
      messageId: getMessageIdFromNode(message),
      responseKind: turn.matches(MESSAGE_UNIT_SELECTOR) && isGeneratedImageResponse(turn) ? "generated-image" : "answer",
      text,
      html,
      legacyMatchTexts,
      proseOutsideWidgets,
      htmlSanitized: options.mode !== "stream",
      contentFormat: html ? "html" : "text"
    };
  }

  function buildAllTurnRecords(turns) {
    return turns.map((turn, index) => {
      const role = getTurnRole(turn);
      const message = getMessageNodeByRole(turn, role);
      return {
        index,
        turn,
        role,
        turnId: getTurnId(turn),
        messageId: getMessageIdFromNode(message),
        text: role === "user" ? getTurnText(turn) : "",
        html: "",
        contentFormat: "text"
      };
    }).filter((record) => record.role && record.turn);
  }

  function getAllTurnRecords(context) {
    return buildAllTurnRecords(getTurnScope(context));
  }

  function getAssistantTurns() {
    return getAllTurns().filter((turn) => getTurnRole(turn) === "assistant");
  }

  function getUserTurnCount() {
    return getAllTurns().filter((turn) => getTurnRole(turn) === "user").length;
  }

  function getTurnContainerForMessageNode(node) {
    const role = getOwnTurnRole(node) || getTurnRole(node);
    if (!role) {
      return null;
    }
    const conversationTurn = node.closest(CONVERSATION_TURN_SELECTOR);
    const roleTurn = node.closest(TURN_ROLE_SELECTOR);
    const messageUnit = node.closest(MESSAGE_UNIT_SELECTOR);
    const visualTurn = getVisualTurnShell(node);
    const candidates = uniqueElements([messageUnit, conversationTurn, roleTurn, visualTurn, node]).filter((candidate) => {
      if (getTurnRole(candidate) !== role || [...getDescendantTurnRoles(candidate)].some((childRole) => childRole !== role)) {
        return false;
      }
      // A layout group can contain several real turns, even of the same role.
      // Never promote a message out of its nearest conversation/role boundary.
      if (conversationTurn && candidate !== conversationTurn && candidate.contains(conversationTurn)) {
        return false;
      }
      if (roleTurn && candidate !== conversationTurn && candidate !== roleTurn && candidate.contains(roleTurn)) {
        return false;
      }
      if (messageUnit && candidate !== messageUnit && candidate.contains(messageUnit)) {
        return false;
      }
      return candidate === conversationTurn || candidate === roleTurn || candidate === messageUnit
        || !candidate.querySelector(`${CONVERSATION_TURN_SELECTOR}, ${TURN_ROLE_SELECTOR}, ${MESSAGE_UNIT_SELECTOR}`);
    });
    return candidates.find((candidate) => candidates.every((other) => candidate.contains(other))) || candidates[0] || null;
  }

  function getVisualTurnShell(node) {
    return node ? node.closest(".agent-turn, .user-turn, [class*='group/turn-messages']") : null;
  }

  function uniqueElements(elements) {
    return Array.from(new Set(elements.filter(Boolean)));
  }

  function sortElementsByDocumentOrder(elements) {
    return elements.sort((a, b) => {
      if (a === b) {
        return 0;
      }
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1;
    });
  }

  function getAssistantTurnBySignature(signature, context) {
    const parsed = parseAssistantRecordSignature(signature);
    if (!parsed) {
      return null;
    }

    if (parsed.type === "message") {
      const turn = findAssistantTurnById("message", parsed.value);
      return isAssistantTurnInScanScope(turn, context) ? turn : null;
    }

    const turns = context ? getTurnScope(context) : getAssistantTurns();
    if (parsed.type === "turn") {
      return turns.find((turn) => getTurnId(turn) === parsed.value && getTurnRole(turn) === "assistant") || null;
    }

    if (parsed.type === "index") {
      const index = Number(parsed.value);
      const assistantTurns = turns.filter((turn) => getTurnRole(turn) === "assistant");
      return Number.isInteger(index) ? assistantTurns[index] || null : null;
    }

    return null;
  }

  function parseAssistantRecordSignature(signature) {
    const text = String(signature || "");
    const separatorIndex = text.indexOf(":");
    if (separatorIndex <= 0) {
      return null;
    }
    return {
      type: text.slice(0, separatorIndex),
      value: text.slice(separatorIndex + 1)
    };
  }

  function isAssistantTurnInScanScope(turn, context) {
    if (!turn || getTurnRole(turn) !== "assistant") {
      return false;
    }
    if (!context) {
      return true;
    }
    if (context.container && context.container.isConnected && !context.container.contains(turn)) {
      return false;
    }
    if (!context.tailTurn || !context.tailTurn.isConnected) {
      return false;
    }
    return Boolean(context.tailTurn.compareDocumentPosition(turn) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  function getAssistantMessageRecords(context, options = {}) {
    if (options.turn) {
      // A virtualizer may keep a node connected while recycling its identity,
      // or retain an inactive conversation with the same message id.
      const turn = options.turn;
      if (!isInActivePageBranch(turn) || turn.closest(PLUGIN_UI_SELECTOR)
        || !isAssistantTurnInScanScope(turn, context)
        || (options.signature && options.signature !== `message:${getMessageId(turn)}`
          && options.signature !== `turn:${getTurnId(turn)}`)) {
        return [];
      }
      const record = buildAssistantMessageRecord(turn, options.index ?? 0, options);
      return record.text ? [record] : [];
    }
    if (options.signature) {
      const turn = getAssistantTurnBySignature(options.signature, context);
      const record = turn ? buildAssistantMessageRecord(turn, 0, options) : null;
      return record && record.text ? [record] : [];
    }

    let turns = context ? getTurnScope(context).filter((turn) => getTurnRole(turn) === "assistant") : getAssistantTurns();
    if (options.onlyInteractiveWidgetTurns) {
      turns = turns.filter((turn) => getTurnLearningBlocks(turn).length > 0);
    }
    return turns.map((turn, index) => {
      return buildAssistantMessageRecord(turn, index, options);
    }).filter((record) => record.text);
  }

  function isPluginHiddenTurn(node) {
    return Boolean(
      node
      && node.nodeType === Node.ELEMENT_NODE
      && (node.classList.contains(HIDDEN_TURN_CLASS) || node.getAttribute(HIDDEN_TURN_ATTR) === "true")
    );
  }

  function findPluginHiddenTurn(node) {
    return node && typeof node.closest === "function" ? node.closest(HIDDEN_TURN_SELECTOR) : null;
  }

  function isPluginHiddenControl(node) {
    return Boolean(
      node
      && node.nodeType === Node.ELEMENT_NODE
      && (
        node.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS)
        || node.classList.contains(HIDDEN_THOUGHT_CONTROL_CLASS)
        || node.getAttribute(HIDDEN_THOUGHT_CONTROL_ATTR) === "true"
        || node.getAttribute(HIDDEN_TURN_CHROME_ATTR) === "true"
        || node.getAttribute(HIDDEN_TURN_SHELL_ATTR) === "true"
      )
    );
  }

  function hasPluginPromptMarker(text) {
    if (!text) {
      return false;
    }
    return text.includes("CGQA_PROMPT:")
      || text.includes("这是插件生成的临时批注追问")
      || text.includes("这是插件生成的临时隐藏提问");
  }

  function extractPluginPromptTokenFromUserText(text) {
    const raw = String(text || "");
    if (!raw) {
      return "";
    }
    if (raw.includes("CGQA_PROMPT:")) {
      const taggedMatch = raw.match(PLUGIN_PROMPT_TAGGED_TOKEN_RE);
      if (taggedMatch) {
        return taggedMatch[1];
      }
      if (PLUGIN_PROMPT_PREAMBLE_RE.test(raw)) {
        const tokenMatch = raw.match(/\b(CGQA_PROMPT:[\w:-]+)/);
        if (tokenMatch) {
          return tokenMatch[1];
        }
      }
    }
    // Host UIs (e.g. ChatGPT "显示更多 ∨") can truncate long user bubbles in DOM
    // before the trailing <tracking_token>, while keeping the plugin header intact.
    const quoteEnvelopeMatch = raw.match(PLUGIN_PROMPT_QUOTE_ENVELOPE_RE);
    if (quoteEnvelopeMatch) {
      return `CGQA_PROMPT:collapsed-quote-${quoteEnvelopeMatch[1]}`;
    }
    const quickEnvelopeMatch = raw.match(PLUGIN_PROMPT_QUICK_ENVELOPE_RE);
    if (quickEnvelopeMatch) {
      return `CGQA_PROMPT:collapsed-quick-${quickEnvelopeMatch[1]}`;
    }
    return "";
  }

  function hasPotentialPluginPromptTextOnPage() {
    const userNodes = document.querySelectorAll(`${USER_TURN_NODE_SELECTOR}, .user-turn`);
    if (userNodes.length > 0) {
      for (let i = 0; i < userNodes.length; i += 1) {
        if (hasPluginPromptMarker(userNodes[i].textContent)) {
          return true;
        }
      }
      return false;
    }
    const legacyTurns = document.querySelectorAll(CONVERSATION_TURN_SELECTOR);
    for (let i = 0; i < legacyTurns.length; i += 1) {
      if (hasPluginPromptMarker(legacyTurns[i].textContent)) {
        return true;
      }
    }
    return false;
  }

  function clearOrphanHiddenChrome() {
    cancelHiddenTrackLayout();
    document.querySelectorAll(HIDDEN_CHROME_SELECTOR).forEach((node) => {
      node.classList.remove(HIDDEN_THOUGHT_CONTROL_CLASS);
      delete node.dataset.cgqaHiddenThoughtControl;
      delete node.dataset.cgqaHiddenTurnChrome;
    });
    document.querySelectorAll(`[${HIDDEN_TURN_SHELL_ATTR}='true']`).forEach((node) => {
      node.removeAttribute(HIDDEN_TURN_SHELL_ATTR);
    });
    document.querySelectorAll(`[${HIDDEN_TRACK_TRIM_ATTR}]`).forEach((node) => {
      node.removeAttribute(HIDDEN_TRACK_TRIM_ATTR);
    });
  }

  function syncHiddenMainTurns(targets, context, options = {}) {
    const normalizedTargets = normalizeHiddenTargets(targets);
    const includeUntracked = Boolean(options && options.includeUntrackedPluginPrompts);

    // Fast path: teardown / empty sync without untracked scanning — never scan all turns.
    if (normalizedTargets.length === 0 && !includeUntracked) {
      cancelHiddenTrackLayout();
      rememberedHiddenSignatures.clear();
      const scopedTurns = getTurnsFromScanContext(context);
      const hiddenTurns = scopedTurns
        ? scopedTurns.filter(isPluginHiddenTurn)
        : Array.from(document.querySelectorAll(HIDDEN_TURN_SELECTOR));
      hiddenTurns.forEach((turn) => unhideMainTurn(turn));
      if (!scopedTurns) {
        clearOrphanHiddenChrome();
      }
      return {
        local: Boolean(scopedTurns),
        matched: false,
        scanned: 0
      };
    }

    // Fast path: normal conversations with 0 tracked targets, 0 remembered hidden turns and 0 plugin markers on page.
    if (normalizedTargets.length === 0 && includeUntracked && !context
      && rememberedHiddenSignatures.size === 0 && !hasPotentialPluginPromptTextOnPage()) {
      const hiddenTurns = document.querySelectorAll(HIDDEN_TURN_SELECTOR);
      if (hiddenTurns.length > 0) {
        hiddenTurns.forEach((turn) => unhideMainTurn(turn));
      }
      if (document.querySelector(HIDDEN_DECORATION_SELECTOR)) {
        clearOrphanHiddenChrome();
      }
      return {
        local: false,
        matched: false,
        scanned: 0
      };
    }

    const scopedTurns = getTurnsFromScanContext(context);
    const records = buildAllTurnRecords(scopedTurns || getAllTurns());
    const turnsToDecorate = collectTurnsToHide(records, normalizedTargets, options);

    const hiddenTurns = scopedTurns
      ? scopedTurns.filter(isPluginHiddenTurn)
      : Array.from(document.querySelectorAll(HIDDEN_TURN_SELECTOR));
    hiddenTurns.forEach((turn) => {
      if (!turnsToDecorate.has(turn)) {
        unhideMainTurn(turn);
      }
    });

    // Keep plugin-generated turns CSS-hidden instead of removing them so
    // historical replies stay refreshable after panel close or extension updates.
    turnsToDecorate.forEach((target, turn) => {
      hideMainTurn(turn, target);
    });

    if (!scopedTurns) {
      reconcileHiddenTurnShells();
    }

    if (!scopedTurns && turnsToDecorate.size === 0) {
      clearOrphanHiddenChrome();
    } else if (!scopedTurns || document.querySelector(`[${HIDDEN_TURN_SHELL_ATTR}='true'], [${HIDDEN_TRACK_TRIM_ATTR}]`)) {
      if (options.scroll) {
        scheduleHiddenTrackLayout();
      } else {
        cancelHiddenTrackLayout();
        syncHiddenVirtualizerTracks();
      }
    }

    return {
      local: Boolean(scopedTurns),
      matched: turnsToDecorate.size > 0,
      scanned: records.length
    };
  }

  function normalizeHiddenTargets(targets) {
    const seen = new Set();
    return (Array.isArray(targets) ? targets : []).map((target) => {
      const value = target && typeof target === "object" ? target : {};
      return {
        threadId: value.threadId || "",
        promptToken: value.promptToken || "",
        nativePromptSignature: /^(message|turn):.+/.test(value.nativePromptSignature || "") ? value.nativePromptSignature : "",
        assistantSignature: /^(message|turn):.+/.test(value.assistantSignature || "") ? value.assistantSignature : ""
      };
    }).filter((target) => {
      const promptToken = target && target.promptToken;
      if (!promptToken || seen.has(promptToken)) {
        return false;
      }
      seen.add(promptToken);
      return true;
    });
  }

  function collectTurnsToHide(records, targets, options) {
    const turns = new Map();
    let prompt = null;
    for (const record of records) {
      if (record.role === "user") {
        prompt = findHideTargetForUserRecord(record, targets, options);
        if (prompt) turns.set(record.turn, prompt);
      } else if (record.role === "assistant") {
        const target = prompt || findHideTargetForAssistantRecord(record, targets, options);
        if (target) turns.set(record.turn, target);
      }
    }
    return turns;
  }

  function getTurnRecordSignature(record) {
    if (record && record.messageId) {
      return `message:${record.messageId}`;
    }
    if (record && record.turnId) {
      return `turn:${record.turnId}`;
    }
    return "";
  }

  function findHideTargetForUserRecord(record, targets, options = {}) {
    const text = record && record.text || "";
    const signature = getTurnRecordSignature(record);
    const excludedToken = options && options.excludePromptToken || "";
    const tracked = targets.find((target) => {
      if (excludedToken && target.promptToken === excludedToken) {
        return false;
      }
      return Boolean(text && text.includes(target.promptToken))
        || Boolean(signature && target.nativePromptSignature && signature === target.nativePromptSignature);
    }) || null;
    if (tracked || !options || !options.includeUntrackedPluginPrompts) {
      return tracked;
    }
    const detectedToken = extractPluginPromptTokenFromUserText(text);
    if (detectedToken && (!excludedToken || detectedToken !== excludedToken)) {
      return {
        threadId: "",
        promptToken: detectedToken,
        nativePromptSignature: "",
        assistantSignature: "",
        untracked: true
      };
    }
    if (signature && rememberedHiddenSignatures.has(signature)) {
      return {
        threadId: "",
        promptToken: `CGQA_PROMPT:remembered-${signature}`,
        nativePromptSignature: signature,
        assistantSignature: "",
        untracked: true
      };
    }
    return null;
  }

  function findHideTargetForAssistantRecord(record, targets, options = {}) {
    const signature = getTurnRecordSignature(record);
    if (!signature) {
      return null;
    }
    const tracked = targets.find((target) => target.assistantSignature && target.assistantSignature === signature) || null;
    if (tracked || !options || !options.includeUntrackedPluginPrompts) {
      return tracked;
    }
    if (rememberedHiddenSignatures.has(signature)) {
      return {
        threadId: "",
        promptToken: `CGQA_PROMPT:remembered-${signature}`,
        nativePromptSignature: "",
        assistantSignature: signature,
        untracked: true
      };
    }
    return null;
  }

  function collectNodeSignatures(node, targetSet) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    const selId = node.getAttribute("data-chatgpt-selection-message-id") || node.getAttribute("data-message-id") || "";
    if (selId) {
      targetSet.add(`message:${selId}`);
    }
    const searchIds = node.getAttribute("data-chatgpt-search-message-ids") || "";
    if (searchIds) {
      searchIds.trim().split(/\s+/).filter(Boolean).forEach((id) => targetSet.add(`message:${id}`));
    }
    const turnId = node.getAttribute("data-turn-id") || node.getAttribute("data-turn-key") || node.getAttribute("data-testid") || "";
    if (turnId) {
      targetSet.add(`turn:${turnId}`);
    }
  }

  function isAdjacentToHiddenTurn(node) {
    let cur = node;
    for (let depth = 0; depth < 3 && cur && cur.parentElement; depth += 1) {
      let prev = cur.previousElementSibling;
      for (let steps = 0; steps < 3 && prev && isInertEmptySpacer(prev); steps += 1) {
        prev = prev.previousElementSibling;
      }
      let next = cur.nextElementSibling;
      for (let steps = 0; steps < 3 && next && isInertEmptySpacer(next); steps += 1) {
        next = next.nextElementSibling;
      }
      if ((prev && (isPluginHiddenTurn(prev) || isPluginHiddenControl(prev) || prev.querySelector(HIDDEN_TURN_SELECTOR)))
        || (next && (isPluginHiddenTurn(next) || isPluginHiddenControl(next) || next.querySelector(HIDDEN_TURN_SELECTOR)))) {
        return true;
      }
      if (cur.parentElement.children.length === 1) {
        cur = cur.parentElement;
      } else {
        break;
      }
    }
    return false;
  }

  function getLocalVisibilityRoot(element) {
    let root = element.closest(EXCHANGE_BOUNDARY_SELECTOR) || getTurn(element) || element;
    // Flat transcripts may give each keyed turn its own display:contents wrapper.
    for (let depth = 0; depth < 3 && root.parentElement; depth += 1) {
      const parent = root.parentElement;
      if (parent.children.length !== 1 || parent.matches("main, body, html, .thread-scroll-container")) break;
      root = parent;
    }
    return root;
  }

  function collectLocalVisibilityTurns(root, cache) {
    const readTurns = (element) => {
      if (!cache.has(element)) cache.set(element, getAllTurns(element));
      return cache.get(element);
    };
    const turns = readTurns(root);
    const startsWithUser = getTurnRole(turns[0]) === "user";
    // Some layouts key a whole exchange, others key the two messages
    // separately. A lone keyed prompt still needs its following reply.
    if (startsWithUser && getTurnRole(turns[turns.length - 1]) === "assistant") return turns;
    // Never join two disjoint changes across an unseen user boundary.
    // Inspect a contiguous run around this mount, including intervening
    // controls. A long or ambiguous gap needs the normal full check.
    const nearby = new Set(turns);
    for (const direction of ["previousElementSibling", "nextElementSibling"]) {
      if (direction === "previousElementSibling" && startsWithUser) continue;
      let sibling = root[direction];
      for (let steps = 0; sibling; steps += 1, sibling = sibling[direction]) {
        if (steps >= 6) return null;
        const neighbors = readTurns(sibling);
        neighbors.forEach((turn) => nearby.add(turn));
        if (neighbors.some((turn) => getTurnRole(turn) === "user")) break;
      }
    }
    return sortElementsByDocumentOrder(Array.from(nearby));
  }

  function hideAddedPluginTurns(addedElements, targets, options = {}) {
    if (!Array.isArray(addedElements) || addedElements.length === 0) {
      return false;
    }
    const normalizedTargets = normalizeHiddenTargets(targets);
    const includeUntracked = Boolean(options && options.includeUntrackedPluginPrompts);
    const trackedTokens = normalizedTargets.map((target) => target.promptToken).filter(Boolean);
    const trackedSignatures = new Set();
    normalizedTargets.forEach((target) => {
      if (target.nativePromptSignature) {
        trackedSignatures.add(target.nativePromptSignature);
      }
      if (target.assistantSignature) {
        trackedSignatures.add(target.assistantSignature);
      }
    });
    const checkRemembered = includeUntracked && rememberedHiddenSignatures.size > 0;

    const reconcile = () => syncHiddenMainTurns(targets, null, { ...options, scroll: true }).matched;
    const roots = new Set();
    for (let i = 0; i < addedElements.length; i += 1) {
      const el = addedElements[i];
      if (!el || !el.isConnected || el.closest(PLUGIN_UI_SELECTOR)) {
        continue;
      }
      const turn = el.closest(TURN_SELECTOR);
      const scope = turn || el;
      const text = scope.textContent || "";
      let needsSync = (includeUntracked && hasPluginPromptMarker(text))
        || (text && trackedTokens.some((tok) => text.includes(tok)));
      if (!needsSync && (trackedSignatures.size || checkRemembered)) {
        const sigs = new Set();
        collectNodeSignatures(scope, sigs);
        if (el !== scope) {
          collectNodeSignatures(el, sigs);
        }
        const idNodes = el.querySelectorAll("[data-chatgpt-search-message-ids], [data-chatgpt-selection-message-id], [data-message-id], [data-turn-id], [data-turn-key], [data-testid^='conversation-turn-']");
        for (let j = 0; j < idNodes.length; j += 1) {
          collectNodeSignatures(idNodes[j], sigs);
        }
        for (const sig of sigs) {
          if (trackedSignatures.has(sig) || (checkRemembered && rememberedHiddenSignatures.has(sig))) {
            needsSync = true;
            break;
          }
        }
      }
      const hiddenTurn = findPluginHiddenTurn(scope);
      if (!hiddenTurn) {
        // A virtualizer may retain the hidden shell but replace all of its messages.
        const shell = scope.closest(`[${HIDDEN_TURN_SHELL_ATTR}='true']`);
        if (shell && !shell.querySelector(HIDDEN_TURN_SELECTOR)) return reconcile();
      }
      if (needsSync || hiddenTurn || isAdjacentToHiddenTurn(scope)
        || (scope.closest(EXCHANGE_BOUNDARY_SELECTOR) || scope).querySelector(HIDDEN_TURN_SELECTOR)) {
        roots.add(getLocalVisibilityRoot(el));
      }
    }

    if (!roots.size) {
      if (rememberedHiddenSignatures.size || normalizedTargets.length) scheduleHiddenTrackLayout();
      return false;
    }
    const cache = new Map();
    const turnsToHide = new Map();
    for (const root of roots) {
      const turns = collectLocalVisibilityTurns(root, cache);
      if (!turns || !turns.length) return reconcile();
      const local = collectTurnsToHide(buildAllTurnRecords(turns), normalizedTargets, options);
      // Recycled nodes can still carry our old hidden attributes. Confirm a
      // negative match against the complete transcript before unhiding them.
      if (turns.some((turn) => isPluginHiddenTurn(turn) && !local.has(turn))) return reconcile();
      local.forEach((target, turn) => turnsToHide.set(turn, target));
    }
    // Apply positive matches before paint. Never unhide a disconnected or
    // partially mounted pair from an incomplete local snapshot.
    turnsToHide.forEach((target, turn) => hideMainTurn(turn, target));
    scheduleHiddenTrackLayout();
    return turnsToHide.size > 0;
  }

  function rememberHiddenTurnSignature(turn) {
    if (!turn) {
      return;
    }
    const role = getTurnRole(turn);
    const message = role ? getMessageNodeByRole(turn, role) : null;
    const messageId = getMessageIdFromNode(message || turn);
    if (messageId) {
      rememberedHiddenSignatures.add(`message:${messageId}`);
      return;
    }
    const turnId = getTurnId(turn);
    if (turnId) {
      rememberedHiddenSignatures.add(`turn:${turnId}`);
    }
  }

  function hideMainTurn(turn, target) {
    rememberHiddenTurnSignature(turn);
    if (!turn.classList.contains(HIDDEN_TURN_CLASS)) {
      turn.classList.add(HIDDEN_TURN_CLASS);
    }
    if (turn.getAttribute(HIDDEN_TURN_ATTR) !== "true") {
      turn.setAttribute(HIDDEN_TURN_ATTR, "true");
    }
    hideThoughtControlsForTurn(turn);
    hideSiblingChromeForTurn(turn);
    syncHiddenTurnShellForTurn(turn);
    if (turn.dataset.cgqaHiddenThreadId !== (target.threadId || "")) {
      turn.dataset.cgqaHiddenThreadId = target.threadId || "";
    }
    if (turn.dataset.cgqaHiddenPromptToken !== (target.promptToken || "")) {
      turn.dataset.cgqaHiddenPromptToken = target.promptToken || "";
    }
  }

  function unhideMainTurn(turn) {
    clearOffscreenMeasureHost(turn);
    const hiddenShell = turn.closest(`[${HIDDEN_TURN_SHELL_ATTR}='true']`);
    if (hiddenShell) {
      hiddenShell.removeAttribute(HIDDEN_TURN_SHELL_ATTR);
    }
    if (turn.classList.contains(HIDDEN_TURN_CLASS)) {
      turn.classList.remove(HIDDEN_TURN_CLASS);
    }
    if (turn.hasAttribute(HIDDEN_TURN_ATTR)) {
      turn.removeAttribute(HIDDEN_TURN_ATTR);
    }
    if (turn.dataset.cgqaHiddenThreadId !== undefined) {
      delete turn.dataset.cgqaHiddenThreadId;
    }
    if (turn.dataset.cgqaHiddenPromptToken !== undefined) {
      delete turn.dataset.cgqaHiddenPromptToken;
    }
    unhideThoughtControlsForTurn(turn);
    unhideSiblingChromeForTurn(turn);
  }

  function hasOnlyOneContentChild(parent, targetChild) {
    if (!parent || !targetChild || targetChild.parentElement !== parent) {
      return false;
    }
    for (let index = 0; index < parent.children.length; index += 1) {
      const child = parent.children[index];
      if (child !== targetChild && !isInertEmptySpacer(child)) {
        return false;
      }
    }
    return true;
  }

  function parsePxNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : 0;
    }
    const text = String(value || "").trim();
    if (!text) {
      return 0;
    }
    const match = text.match(/^(-?\d+(?:\.\d+)?)px$/i);
    return match ? Number(match[1]) : 0;
  }

  function getHiddenShellVirtualContribution(shell) {
    if (!shell || shell.nodeType !== Node.ELEMENT_NODE) {
      return 0;
    }
    const inlineHeight = Math.max(
      0,
      parsePxNumber(shell.style.height),
      parsePxNumber(shell.style.minHeight)
    );
    const computed = getComputedStyle(shell);
    const marginTop = Math.max(0, parsePxNumber(shell.style.marginTop) || parsePxNumber(computed.marginTop));
    const marginBottom = Math.max(0, parsePxNumber(shell.style.marginBottom) || parsePxNumber(computed.marginBottom));
    return inlineHeight + marginTop + marginBottom;
  }

  function getViewportBottomForTrack(trackEl) {
    const winHeight = Number(window.innerHeight) || 0;
    const scroller = (trackEl && trackEl.closest(".thread-scroll-container, [class*='group/scroll-root']"))
      || getChatScrollRoot();
    if (scroller && scroller !== document.body && scroller !== document.documentElement) {
      const rect = scroller.getBoundingClientRect();
      if (rect.height > 0) {
        return winHeight > 0 ? Math.min(winHeight, rect.bottom) : rect.bottom;
      }
    }
    return winHeight;
  }

  function isVirtualizerContainerCandidate(node) {
    return Boolean(
      node
      && node.nodeType === Node.ELEMENT_NODE
      && node !== document.body
      && node !== document.documentElement
      && !node.matches("main, .thread-scroll-container, [class*='group/scroll-root'], [class*='transcriptContent']")
      && !node.matches(PLUGIN_UI_SELECTOR)
      && !node.querySelector(PLUGIN_UI_SELECTOR)
    );
  }

  function cancelHiddenTrackLayout() {
    if (hiddenTrackFrame) cancelAnimationFrame(hiddenTrackFrame);
    hiddenTrackFrame = 0;
  }

  function scheduleHiddenTrackLayout() {
    if (hiddenTrackFrame) return;
    hiddenTrackFrame = requestAnimationFrame(() => {
      hiddenTrackFrame = 0;
      syncHiddenVirtualizerTracks();
    });
  }

  function syncHiddenVirtualizerTracks() {
    const desiredTracks = new Map();
    const seenWindows = new Set();
    const shells = document.querySelectorAll(`[${HIDDEN_TURN_SHELL_ATTR}='true']`);

    for (let i = 0; i < shells.length; i += 1) {
      const windowEl = shells[i].parentElement;
      if (!windowEl || seenWindows.has(windowEl)) {
        continue;
      }
      seenWindows.add(windowEl);
      if (!isVirtualizerContainerCandidate(windowEl) || !isInActivePageBranch(windowEl)) {
        continue;
      }

      const trackEl = windowEl.parentElement;
      if (!isVirtualizerContainerCandidate(trackEl) || !hasOnlyOneContentChild(trackEl, windowEl)) {
        continue;
      }

      const children = Array.from(windowEl.children);
      const hiddenShells = [];
      let lastNonSpacerChild = null;
      for (let j = 0; j < children.length; j += 1) {
        const child = children[j];
        if (child.getAttribute(HIDDEN_TURN_SHELL_ATTR) === "true") {
          hiddenShells.push(child);
          lastNonSpacerChild = child;
        } else if (!isInertEmptySpacer(child)) {
          lastNonSpacerChild = child;
        }
      }
      if (!hiddenShells.length) {
        continue;
      }

      const windowComputed = getComputedStyle(windowEl);
      const windowMarginBottom = parsePxNumber(windowEl.style.marginBottom) || parsePxNumber(windowComputed.marginBottom);
      if (windowMarginBottom > 1) {
        continue;
      }

      const windowMarginTop = Math.max(0, parsePxNumber(windowEl.style.marginTop) || parsePxNumber(windowComputed.marginTop));
      const windowGap = Math.max(0, parsePxNumber(windowComputed.rowGap));
      const hiddenVirtualSum = hiddenShells.reduce((sum, node) => {
        return sum + getHiddenShellVirtualContribution(node) + windowGap;
      }, 0);
      const windowRect = windowEl.getBoundingClientRect();
      const windowActualHeight = windowRect.height > 0 ? windowRect.height : windowEl.offsetHeight;
      const windowActualSpan = windowMarginTop + windowActualHeight;

      const trackStyledHeight = Math.max(
        0,
        parsePxNumber(trackEl.style.height),
        parsePxNumber(trackEl.style.minHeight)
      );
      if (trackStyledHeight <= 0) {
        continue;
      }
      const trackRect = trackEl.getBoundingClientRect();
      const surplus = trackStyledHeight - windowActualSpan;
      if (surplus <= 1) {
        continue;
      }

      const hasTrailingHiddenShell = Boolean(
        lastNonSpacerChild && lastNonSpacerChild.getAttribute(HIDDEN_TURN_SHELL_ATTR) === "true"
      );
      const viewportBottom = getViewportBottomForTrack(trackEl);
      const nearViewportBottom = viewportBottom <= 0
        || windowRect.height <= 0
        || windowRect.bottom <= viewportBottom + 240;
      const exactTolerance = Math.min(24, Math.max(8, hiddenShells.length * 3));
      const matchesHiddenVirtualSum = hiddenVirtualSum > 0
        && Math.abs(surplus - hiddenVirtualSum) <= exactTolerance;
      const trailingFallbackMatch = hasTrailingHiddenShell
        && nearViewportBottom
        && (
          (hiddenVirtualSum > 0 && surplus <= hiddenVirtualSum + Math.max(32, hiddenShells.length * 48))
          || (viewportBottom > 0 && (trackRect.height > 0 || windowRect.height > 0) && windowRect.bottom <= viewportBottom + 40)
        );

      if (matchesHiddenVirtualSum || trailingFallbackMatch) {
        const existingTrim = trackEl.getAttribute(HIDDEN_TRACK_TRIM_ATTR);
        desiredTracks.set(trackEl, existingTrim || (getComputedStyle(trackEl).display === "block" ? "flow-root" : "true"));
      }
    }

    document.querySelectorAll(`[${HIDDEN_TRACK_TRIM_ATTR}]`).forEach((node) => {
      if (!desiredTracks.has(node)) {
        node.removeAttribute(HIDDEN_TRACK_TRIM_ATTR);
      }
    });

    desiredTracks.forEach((trimValue, trackEl) => {
      if (trackEl.getAttribute(HIDDEN_TRACK_TRIM_ATTR) !== trimValue) {
        trackEl.setAttribute(HIDDEN_TRACK_TRIM_ATTR, trimValue);
      }
    });
  }

  function getExchangeShellForTurn(turn) {
    if (!turn || typeof turn.closest !== "function") {
      return null;
    }
    let shell = turn.closest("[data-turn-key]") || turn.closest("[data-content-search-turn-key]");
    if (!shell || shell === turn || shell === document.body || shell === document.documentElement) {
      return null;
    }
    // In ChatGPT codex-web, each [data-turn-key] sits inside an unnamed single-child
    // <div> flex item carrying non-collapsing margin-top (e.g. 12px) inside `div.flex.flex-col`.
    // Climb to that single-child wrapper so hidden exchanges contribute 0px of flex margin/gap.
    const parent = shell.parentElement;
    if (parent
      && hasOnlyOneContentChild(parent, shell)
      && isVirtualizerContainerCandidate(parent)
      && parent.parentElement
      && (parent.parentElement.children.length > 1 || parent.parentElement.classList.contains("flex-col"))) {
      shell = parent;
    }
    return shell;
  }

  function syncHiddenTurnShellForTurn(turn) {
    const shell = getExchangeShellForTurn(turn);
    if (!shell) {
      return;
    }
    if (isSingleExchangeWrapper(shell, turn)) {
      if (shell.getAttribute(HIDDEN_TURN_SHELL_ATTR) !== "true") {
        shell.setAttribute(HIDDEN_TURN_SHELL_ATTR, "true");
      }
    } else if (shell.hasAttribute(HIDDEN_TURN_SHELL_ATTR)) {
      shell.removeAttribute(HIDDEN_TURN_SHELL_ATTR);
    }
  }

  function reconcileHiddenTurnShells() {
    document.querySelectorAll(`[${HIDDEN_TURN_SHELL_ATTR}='true']`).forEach((shell) => {
      const hiddenTurn = shell.querySelector(HIDDEN_TURN_SELECTOR);
      if (!hiddenTurn || !isSingleExchangeWrapper(shell, hiddenTurn)) {
        shell.removeAttribute(HIDDEN_TURN_SHELL_ATTR);
      }
    });
  }

  function hideThoughtControlsForTurn(turn) {
    getThoughtControlCandidates(turn).forEach((node) => {
      if (!node.classList.contains(HIDDEN_THOUGHT_CONTROL_CLASS)) node.classList.add(HIDDEN_THOUGHT_CONTROL_CLASS);
      if (node.dataset.cgqaHiddenThoughtControl !== "true") node.dataset.cgqaHiddenThoughtControl = "true";
    });
  }

  function unhideThoughtControlsForTurn(turn) {
    getThoughtControlCandidates(turn).forEach((node) => {
      if (node.dataset.cgqaHiddenThoughtControl === "true") {
        node.classList.remove(HIDDEN_THOUGHT_CONTROL_CLASS);
        delete node.dataset.cgqaHiddenThoughtControl;
      }
    });
  }

  function getThoughtControlCandidates(turn) {
    if (!turn) {
      return [];
    }
    const shell = getVisualTurnShell(turn) || turn;
    return Array.from(shell.querySelectorAll("button")).filter(isThoughtControl);
  }

  function hasNonEmptyTextOutside(root, skipSelector) {
    for (let child = root.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (normalizeText(child.nodeValue || "").trim()) {
          return true;
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.matches(skipSelector)) {
          continue;
        }
        if (hasNonEmptyTextOutside(child, skipSelector)) {
          return true;
        }
      }
    }
    return false;
  }

  function isThoughtChromeNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(THOUGHT_SECTION_SELECTOR) || isThoughtSection(node)) {
      return true;
    }
    const thoughtControls = [...node.querySelectorAll("button, [role='button'], details, summary")]
      .filter((control) => isThoughtSection(control) || isThoughtControl(control));
    if (!thoughtControls.length) {
      return false;
    }
    return !hasNonEmptyTextOutside(node, "button, [role='button'], details, summary, svg, style, script");
  }

  function isActionButtonControl(control) {
    if (!control || control.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (control.matches("[data-testid*='copy' i], [data-testid*='feedback' i], [data-testid*='share' i], [data-testid*='good-response' i], [data-testid*='bad-response' i], [data-testid*='voice' i], [data-testid*='audio' i], [data-testid*='regenerate' i], [data-testid*='more' i]")) {
      return true;
    }
    const labels = [
      control.getAttribute("aria-label"),
      control.getAttribute("title"),
      control.textContent
    ].filter(Boolean).map((value) => String(value).replace(/\s+/g, " ").trim()).filter(Boolean);
    if (!labels.length) {
      return Boolean(control.querySelector("svg") && control.closest("[role='toolbar'], [data-markdown-copy='contents'], [aria-label='回复操作'], [aria-label='你的消息操作']"));
    }
    return labels.some((label) => ASSISTANT_ACTION_CONTROL_RE.test(label));
  }

  const ASSISTANT_CHROME_FORBIDDEN_SELECTOR = `${BODY_BLOCK_SELECTOR}, ${CODE_BLOCK_SHELL_SELECTOR}, img, canvas, math, .katex, iframe, video, audio, figure`;

  function isSafeAssistantThoughtSibling(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}`)
      || node.querySelector(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}`)) {
      return false;
    }
    if (node.matches(THOUGHT_SECTION_SELECTOR) || isThoughtSection(node)) {
      return true;
    }
    if (node.matches(ASSISTANT_CHROME_FORBIDDEN_SELECTOR) || node.querySelector(ASSISTANT_CHROME_FORBIDDEN_SELECTOR)) {
      return false;
    }
    return isThoughtChromeNode(node);
  }

  function isPureIconActionButton(control) {
    return Boolean(
      control
      && control.nodeType === Node.ELEMENT_NODE
      && control.querySelector("svg")
      && !normalizeText(control.textContent || "").trim()
    );
  }

  function isSafeAssistantActionSibling(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}`)
      || node.querySelector(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}`)) {
      return false;
    }
    if (node.matches(ASSISTANT_CHROME_FORBIDDEN_SELECTOR) || node.querySelector(ASSISTANT_CHROME_FORBIDDEN_SELECTOR)) {
      return false;
    }
    if (isThoughtChromeNode(node)) {
      return false;
    }
    const isExplicitToolbar = node.matches(".turn-action-controls, [role='toolbar'], [aria-label='回复操作'], [aria-label='你的消息操作'], [data-markdown-copy='contents']")
      || Boolean(node.querySelector(".turn-action-controls, [role='toolbar'], [aria-label='回复操作'], [data-markdown-copy='contents']"));
    const controls = [...node.querySelectorAll("button, [role='button']")];
    if (!controls.length && !isExplicitToolbar) {
      return false;
    }
    if (hasNonEmptyTextOutside(node, "button, [role='button'], [role='toolbar'], svg, style, script")) {
      return false;
    }
    if (isExplicitToolbar) {
      return true;
    }
    if (controls.length >= 2 && controls.every((ctrl) => isActionButtonControl(ctrl) || isPureIconActionButton(ctrl))) {
      return true;
    }
    return controls.every(isActionButtonControl);
  }

  function isSafeAssistantChromeSibling(node) {
    return isSafeAssistantThoughtSibling(node) || isSafeAssistantActionSibling(node);
  }

  function isSingleAssistantOwnerAncestor(ancestor, turn) {
    if (!ancestor || ancestor === turn || ancestor === document.body || ancestor === document.documentElement || ancestor.matches("main")) {
      return false;
    }
    if (ancestor.matches(PLUGIN_UI_SELECTOR) || ancestor.querySelector(PLUGIN_UI_SELECTOR)) {
      return false;
    }
    if (ancestor.querySelector(`${USER_TURN_NODE_SELECTOR}, .user-turn`)) {
      return false;
    }
    const otherTurnBoundary = [...ancestor.querySelectorAll(TURN_SELECTOR)].find((node) => {
      if (node === turn || turn.contains(node) || node.contains(turn)) {
        return false;
      }
      return !node.closest(PLUGIN_UI_SELECTOR);
    });
    return !otherTurnBoundary;
  }

  const ASSISTANT_EXCHANGE_MARKER_SELECTOR = `[data-chatgpt-assistant-response], ${ASSISTANT_BODY_SELECTOR}, ${SELECTION_MESSAGE_SELECTOR}, [data-message-author-role='assistant'], [data-turn='assistant'], .agent-turn`;
  const EXCHANGE_BOUNDARY_SELECTOR = "[data-turn-key], [data-content-search-turn-key]";
  const EXCHANGE_TIMESTAMP_TEXT_RE = /^(?:(?:星期[一二三四五六日天]|周[一二三四五六日天]|今天|昨天|前天|today|yesterday|(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}\s*[年/-]\s*\d{1,2}\s*[月/-]\s*\d{1,2}\s*日?)(?:,?\s+\d{4})?(?:\s+\d{1,2}:\d{2}(?:\s*[ap]m)?)?|\d{1,2}:\d{2}(?:\s*[ap]m)?)$/i;

  function isInertEmptySpacer(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(`${TURN_SELECTOR}, ${PLUGIN_UI_SELECTOR}, ${ASSISTANT_CHROME_FORBIDDEN_SELECTOR}, button, [role='button'], a[href], input, textarea, select, svg`)) {
      return false;
    }
    if (node.childElementCount > 0) {
      return false;
    }
    return !normalizeText(node.textContent || "").trim();
  }

  function isSafeExchangeTimestampSibling(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    if (node.matches(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}, ${PLUGIN_UI_SELECTOR}`)
      || node.querySelector(`${TURN_SELECTOR}, ${LEARNING_BLOCK_EXPLICIT_SELECTOR}, ${PLUGIN_UI_SELECTOR}`)) {
      return false;
    }
    if (node.matches(ASSISTANT_CHROME_FORBIDDEN_SELECTOR) || node.querySelector(ASSISTANT_CHROME_FORBIDDEN_SELECTOR)) {
      return false;
    }
    if (node.querySelector("button, [role='button'], a[href], input, textarea, select")) {
      return false;
    }
    const text = normalizeText(node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 40) {
      return false;
    }
    if (node.matches("time") || Boolean(node.querySelector("time"))) {
      return true;
    }
    return EXCHANGE_TIMESTAMP_TEXT_RE.test(text);
  }

  function isSingleExchangeWrapper(ancestor, turn) {
    if (!ancestor || ancestor === turn || ancestor === document.body || ancestor === document.documentElement
      || ancestor.matches("main, .thread-scroll-container, [class*='group/scroll-root'], [class*='transcriptContent']")) {
      return false;
    }
    if (ancestor.matches(PLUGIN_UI_SELECTOR) || ancestor.querySelector(PLUGIN_UI_SELECTOR)) {
      return false;
    }
    // Never cross outside a single exchange boundary ([data-turn-key] / [data-content-search-turn-key])
    // into a multi-exchange conversation container.
    if (ancestor.querySelectorAll("[data-turn-key]").length > 1
      || ancestor.querySelectorAll("[data-content-search-turn-key]").length > 1) {
      return false;
    }
    const otherVisibleAssistant = [...ancestor.querySelectorAll(ASSISTANT_EXCHANGE_MARKER_SELECTOR)].find((node) => {
      if (node === turn || turn.contains(node) || node.contains(turn) || node.closest(PLUGIN_UI_SELECTOR)) {
        return false;
      }
      return !findPluginHiddenTurn(node);
    });
    if (otherVisibleAssistant) {
      return false;
    }
    const visibleUsers = [...ancestor.querySelectorAll(`${USER_TURN_NODE_SELECTOR}, .user-turn`)].filter((node) => {
      if (node === turn || turn.contains(node) || node.contains(turn) || node.closest(PLUGIN_UI_SELECTOR)) {
        return false;
      }
      return !findPluginHiddenTurn(node);
    });
    return visibleUsers.length === 0;
  }

  function collectAdjacentTurnChrome(anchor, chromeNodes, options = {}) {
    const includeThought = options.includeThought !== false;
    const includeAction = options.includeAction !== false;
    const includeTimestamp = Boolean(options.includeTimestamp);

    let prev = anchor.previousElementSibling;
    for (let steps = 0; steps < 4 && prev; steps += 1, prev = prev.previousElementSibling) {
      if (prev.closest(PLUGIN_UI_SELECTOR) || prev.querySelector(PLUGIN_UI_SELECTOR)) {
        break;
      }
      if (isInertEmptySpacer(prev)) {
        continue;
      }
      if (includeThought && isSafeAssistantThoughtSibling(prev)) {
        chromeNodes.push(prev);
      } else if (includeTimestamp && isSafeExchangeTimestampSibling(prev)) {
        chromeNodes.push(prev);
      } else {
        break;
      }
    }

    if (!includeAction) {
      return;
    }

    let next = anchor.nextElementSibling;
    for (let steps = 0; steps < 4 && next; steps += 1, next = next.nextElementSibling) {
      if (next.closest(PLUGIN_UI_SELECTOR) || next.querySelector(PLUGIN_UI_SELECTOR)) {
        break;
      }
      if (isInertEmptySpacer(next)) {
        continue;
      }
      if (isSafeAssistantActionSibling(next)) {
        chromeNodes.push(next);
      } else {
        break;
      }
    }
  }

  function getAssistantSiblingChromeCandidates(turn) {
    const role = turn ? getTurnRole(turn) : "";
    if (!turn || (role !== "assistant" && role !== "user")) {
      return [];
    }
    const chromeNodes = [];
    let ownerWrapper = turn;

    if (role === "assistant") {
      for (let depth = 0; depth < 5 && ownerWrapper.parentElement; depth += 1) {
        const parent = ownerWrapper.parentElement;
        if (!isSingleAssistantOwnerAncestor(parent, turn)) {
          break;
        }
        for (const sibling of Array.from(parent.children)) {
          if (sibling === ownerWrapper || sibling.closest(PLUGIN_UI_SELECTOR) || sibling.querySelector(PLUGIN_UI_SELECTOR)) {
            continue;
          }
          if (isSafeAssistantChromeSibling(sibling)) {
            chromeNodes.push(sibling);
          }
        }
        ownerWrapper = parent;
      }

      // Handle flat transcript lists where thought toggles immediately precede
      // and pure action bars immediately follow the turn (or its display:contents wrapper).
      collectAdjacentTurnChrome(ownerWrapper, chromeNodes);
    }

    // Handle codex-web exchange wrappers ([data-spacing="activity"] -> [data-talvt-turn-state]
    // -> .relative.flex.flex-col -> [data-content-search-turn-key]) that group the hidden
    // user/assistant turn while placing `.turn-action-controls` (possibly after an empty h-0
    // sentinel span on the last turn) and the exchange's own timestamp divider as siblings.
    let exchangeWrapper = ownerWrapper;
    const stopAtBoundary = exchangeWrapper.closest(EXCHANGE_BOUNDARY_SELECTOR);
    for (let depth = 0; depth < 4 && exchangeWrapper.parentElement; depth += 1) {
      const parent = exchangeWrapper.parentElement;
      if (!isSingleExchangeWrapper(parent, turn)) {
        break;
      }
      if (stopAtBoundary && parent !== stopAtBoundary && !stopAtBoundary.contains(parent)) {
        break;
      }
      const allowTimestamp = Boolean(
        parent.parentElement
        && (parent.parentElement.matches(EXCHANGE_BOUNDARY_SELECTOR) || parent.matches(EXCHANGE_BOUNDARY_SELECTOR))
      );
      collectAdjacentTurnChrome(parent, chromeNodes, {
        includeThought: role === "assistant",
        includeAction: role === "assistant",
        includeTimestamp: allowTimestamp
      });
      if (parent === stopAtBoundary) {
        break;
      }
      exchangeWrapper = parent;
    }

    return uniqueElements(chromeNodes);
  }

  function hideSiblingChromeForTurn(turn) {
    const candidates = getAssistantSiblingChromeCandidates(turn);
    if (!candidates.length) {
      return;
    }
    let tracked = hiddenTurnChromeNodes.get(turn);
    if (!tracked) {
      tracked = new Set();
      hiddenTurnChromeNodes.set(turn, tracked);
    }
    candidates.forEach((node) => {
      if (!node.classList.contains(HIDDEN_THOUGHT_CONTROL_CLASS)) {
        node.classList.add(HIDDEN_THOUGHT_CONTROL_CLASS);
      }
      if (node.dataset.cgqaHiddenTurnChrome !== "true") {
        node.dataset.cgqaHiddenTurnChrome = "true";
      }
      tracked.add(node);
    });
  }

  function unhideSiblingChromeForTurn(turn) {
    const nodes = new Set(hiddenTurnChromeNodes.get(turn) || []);
    getAssistantSiblingChromeCandidates(turn).forEach((node) => nodes.add(node));
    hiddenTurnChromeNodes.delete(turn);
    nodes.forEach((node) => {
      if (node.dataset.cgqaHiddenTurnChrome === "true") {
        node.classList.remove(HIDDEN_THOUGHT_CONTROL_CLASS);
        delete node.dataset.cgqaHiddenTurnChrome;
      }
    });
  }

  function isThoughtControl(button) {
    const labels = [button.getAttribute("aria-label"), button.getAttribute("title"), button.textContent];
    return labels.filter(Boolean).some((label) => {
      const text = label.replace(/\s+/g, " ").trim();
      return /^thought for\b/i.test(text)
      || /^thoughts?$/i.test(text)
      || /^(thinking|reasoning)(\.{1,3}|…)?$/i.test(text)
      || /^(?:已思考|思考了)(?:\s*(?:\d+\s*(?:小时|h|分钟|分|m|min|秒|s)\s*)+|\s*(?:片刻|几秒|一会|一会儿))?(?:\s*[>›»❯])?$/i.test(text)
      || /^(思考(过程|详情|中)?|正在思考|推理(过程|详情)?)$/.test(text);
    });
  }

  function getPromptEditor() {
    return [...document.querySelectorAll(PROMPT_EDITOR_SELECTOR)]
      .find((node) => !node.closest(PLUGIN_UI_SELECTOR) && isInActivePageBranch(node)) || null;
  }

  function getComposerContainer() {
    const editor = getPromptEditor();
    if (editor) {
      return findComposerScope(editor);
    }
    const fallback = [...document.querySelectorAll("form[data-chatgpt-composer], form[data-type='unified-composer'], [data-composer-surface]")]
      .find(isInActivePageBranch);
    return fallback?.closest("form") || fallback?.parentElement || null;
  }

  function getScrollContainer() {
    return getChatScrollRoot() || document.scrollingElement || document.documentElement;
  }

  function getChatScrollRoot() {
    const roots = [...document.querySelectorAll(".thread-scroll-container, [class*='group/scroll-root']")].filter(isInActivePageBranch);
    return roots.find(isScrollableElement) || roots[0] || null;
  }

  function isInActivePageBranch(element, cache = null) {
    if (!element || !element.isConnected) {
      return false;
    }
    const useCache = Boolean(cache instanceof Map && !document.documentElement.classList.contains(WIDGET_SPOTLIGHT_OPEN_CLASS));
    const insideSpotlightTurn = !useCache && Boolean(element.closest(`.${WIDGET_SPOTLIGHT_TURN_CLASS}`));
    const visited = useCache ? [] : null;
    for (let node = element; node; node = node.parentElement) {
      if (useCache && cache.has(node)) {
        const cached = cache.get(node);
        for (let i = 0; i < visited.length; i += 1) {
          cache.set(visited[i], cached);
        }
        return cached;
      }
      // Plugin-hidden main-chat replies still belong to the current branch
      // and must remain capturable. A hidden host workspace never does.
      const pluginHidden = isPluginHiddenTurn(node) || isPluginHiddenControl(node);
      const spotlightInheritedHidden = insideSpotlightTurn && Boolean(node.closest(`.${WIDGET_SPOTLIGHT_TURN_CLASS}`));
      let inactive = Boolean(node.hidden || node.matches(HIDDEN_UI_SELECTOR));
      if (!inactive) {
        const style = getComputedStyle(node);
        inactive = (style.display === "none" && !pluginHidden)
          || (style.visibility === "hidden" && !spotlightInheritedHidden)
          || style.visibility === "collapse";
      }
      if (inactive) {
        if (useCache) {
          cache.set(node, false);
          for (let i = 0; i < visited.length; i += 1) {
            cache.set(visited[i], false);
          }
        }
        return false;
      }
      if (useCache) {
        visited.push(node);
      }
    }
    if (useCache) {
      for (let i = 0; i < visited.length; i += 1) {
        cache.set(visited[i], true);
      }
    }
    return true;
  }

  function isScrollableElement(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    const style = getComputedStyle(element);
    return /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 8;
  }

  function setMainComposerHidden(hidden) {
    const composer = hidden ? getComposerContainer() : null;

    document.querySelectorAll(`.${HIDDEN_COMPOSER_CLASS}`).forEach((node) => {
      if (!hidden || node !== composer) {
        node.classList.remove(HIDDEN_COMPOSER_CLASS);
        delete node.dataset.cgqaComposerHidden;
      }
    });

    if (!hidden) {
      return;
    }

    if (!composer || composer === document || composer.closest(".cgqa-root")) {
      return;
    }
    if (!composer.classList.contains(HIDDEN_COMPOSER_CLASS)) {
      composer.classList.add(HIDDEN_COMPOSER_CLASS);
    }
    if (composer.dataset.cgqaComposerHidden !== "true") {
      composer.dataset.cgqaComposerHidden = "true";
    }
  }

  function setNativeGenerationControlsHidden(hidden) {
    const candidates = new Set(hidden ? getNativeGenerationControlCandidates() : []);
    document.querySelectorAll(`.${HIDDEN_NATIVE_CONTROL_CLASS}`).forEach((node) => {
      if (!candidates.has(node)) {
        unhideNativeGenerationControl(node);
      }
    });
    candidates.forEach(hideNativeGenerationControl);
    clearNativeControlTooltips();
  }

  function syncPendingResponseState(state) {
    inputBlocker.setBlocked(Boolean(state && state.active));
  }

  function isResponseGenerating(context) {
    const button = findNativeGenerationButton();
    return Boolean(button && isVisibleIgnoringPluginHiddenClass(button)) || hasPendingImageGeneration(context);
  }

  function hasPendingImageGeneration(context) {
    const scopedTurns = getTurnScope(context);
    const turns = (!scopedTurns.length && context && (!context.tailTurn || !context.tailTurn.isConnected))
      ? getAllTurns()
      : scopedTurns;
    const turn = turns.at(-1);
    if (!turn || getTurnRole(turn) !== "assistant") {
      return false;
    }
    if (turn.matches(MESSAGE_UNIT_SELECTOR) && isGeneratedImageResponse(turn)
      && queryElements(turn, "img").some((image) => isInActivePageBranch(image)
        && Boolean(image.currentSrc || image.getAttribute("src")) && !image.complete)) {
      return true;
    }
    const thoughts = getThoughtBoundaryNodes(turn);
    return queryElements(turn, "[role='status'], [aria-busy='true']").some((node) =>
      isInActivePageBranch(node) && !node.closest(PLUGIN_UI_SELECTOR)
        && !thoughts.some((thought) => thought.contains(node))
        && [node.getAttribute("aria-label"), node.textContent].some((value) => {
          const text = String(value || "").replace(/\s+/g, " ").trim();
          return text.length <= 120 && /^(?:(?:creating|generating|rendering)\s+(?:(?:an?|the|your)\s+)?images?\b|(?:正在)?(?:生成|创建|绘制|制作)(?:一张)?(?:图片|图像))/i.test(text);
        }));
  }

  async function stopGeneration() {
    document.querySelectorAll(`.${HIDDEN_NATIVE_CONTROL_CLASS}`).forEach((node) => {
      unhideNativeGenerationControl(node);
    });
    const button = findNativeGenerationButton();
    if (!button) {
      return false;
    }
    unhideNativeGenerationControl(button);
    clickElement(button);
    clearNativeControlTooltips();
    await new Promise((resolve) => setTimeout(resolve, 250));
    return true;
  }

  function isVisibleIgnoringPluginHiddenClass(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    const hadHiddenClass = element.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS);
    if (hadHiddenClass) {
      element.classList.remove(HIDDEN_NATIVE_CONTROL_CLASS);
    }
    try {
      return isVisibleElement(element);
    } finally {
      if (hadHiddenClass) {
        element.classList.add(HIDDEN_NATIVE_CONTROL_CLASS);
      }
    }
  }

  function isVisibleElement(element) {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0
      && rect.height > 0
      && style.display !== "none"
      && style.visibility !== "hidden";
  }

  async function completePendingResponse() {
    // ChatGPT does not need provider-specific cleanup after capture.
  }

  function getNativeGenerationControlCandidates() {
    const nodes = Array.from(document.querySelectorAll([
      "button",
      "[role='button']"
    ].join(",")));
    return nodes.filter(isGenerationControlButton);
  }

  function findNativeGenerationButton() {
    const selectors = [
      "button[data-testid*='stop' i]",
      "[role='button'][data-testid*='stop' i]",
      "button[aria-label*='stop' i]",
      "[role='button'][aria-label*='stop' i]",
      "button[aria-label*='停止']",
      "[role='button'][aria-label*='停止']"
    ];
    for (const selector of selectors) {
      try {
        const match = Array.from(document.querySelectorAll(selector)).find(isGenerationControlButton);
        if (match) {
          return match;
        }
      } catch (_error) {
        // Ignore unsupported selector syntax.
      }
    }
    return Array.from(document.querySelectorAll("button, [role='button']")).find(isGenerationControlButton) || null;
  }

  function isGenerationControlButton(node) {
    if (
      !node
      || node.nodeType !== Node.ELEMENT_NODE
      || node.disabled
      || node.getAttribute("aria-disabled") === "true"
      || node.closest(PLUGIN_UI_SELECTOR)
    ) {
      return false;
    }
    const controlText = getNodeControlText(node);
    if (!isGenerationControlText(controlText) || !isInActivePageBranch(node)) {
      return false;
    }
    // Avoid mistaking arbitrary sidebar history links or non-composer buttons
    // whose text happens to include "stop"/"停止" for a generation stop button.
    const composer = getComposerContainer();
    if (composer && composer !== document && composer.contains(node)) {
      return true;
    }
    if (node.closest("nav, aside") || isContentCardControl(node)) {
      return false;
    }
    const explicitLabel = [
      node.getAttribute("aria-label") || "",
      node.getAttribute("title") || "",
      node.getAttribute("data-testid") || ""
    ].join(" ").toLowerCase();
    return Boolean(explicitLabel && isGenerationControlText(explicitLabel));
  }

  function getNodeControlText(node) {
    const textContent = String(node.textContent || "").replace(/\s+/g, " ").trim();
    return [
      node.getAttribute("aria-label") || "",
      node.getAttribute("title") || "",
      node.getAttribute("data-testid") || "",
      textContent.length <= 48 ? textContent : ""
    ].join(" ").toLowerCase();
  }

  function isGenerationControlText(text) {
    return (/(?:^|[\s_-])stop(?:$|[\s_-])|停止|中止/i.test(text) || /\bcancel\s+(generation|response|stream|image)\b/i.test(text))
      && !/上传|upload|附件|attach|麦克风|microphone|语音|voice/i.test(text);
  }

  function hideNativeGenerationControl(node) {
    if (!node || node.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS)) {
      return;
    }
    node.classList.add(HIDDEN_NATIVE_CONTROL_CLASS);
    node.dataset.cgqaNativeControlHidden = "true";
  }

  function unhideNativeGenerationControl(node) {
    if (!node) {
      return;
    }
    node.classList.remove(HIDDEN_NATIVE_CONTROL_CLASS);
    if (node.dataset.cgqaNativeControlHidden !== undefined) {
      delete node.dataset.cgqaNativeControlHidden;
    }
  }

  function getPromptText() {
    const editor = getPromptEditor();
    if (!editor) {
      return "";
    }
    if (editor.tagName === "TEXTAREA") {
      return editor.value || "";
    }
    return editor.innerText || editor.textContent || "";
  }

  function setPromptText(text) {
    const editor = getPromptEditor();
    if (!editor) {
      return false;
    }

    editor.focus();
    if (editor.tagName === "TEXTAREA") {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      if (setter && typeof setter.set === "function") {
        setter.set.call(editor, text);
      } else {
        editor.value = text;
      }
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);

    const inserted = document.execCommand && document.execCommand("insertText", false, text);
    if (!inserted) {
      editor.textContent = text;
      editor.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, inputType: "insertText", data: text }));
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    return true;
  }

  function findSendButton(options = {}) {
    const editor = getPromptEditor();
    const composer = editor ? findComposerScope(editor) : document;
    const scope = composer || document;
    const hasPromptText = Boolean(options.hasPromptText) || getPromptText().trim().length > 0;
    const allowVoiceLabel = Boolean(options.allowVoiceLabel);
    const preferred = scope.querySelector([
      "[data-testid='send-button']:not([disabled])",
      "[data-testid='composer-submit-button']:not([disabled])",
      "button[type='submit']:not([disabled])",
      "button[aria-label*='发送']:not([disabled])",
      "button[aria-label*='Send']:not([disabled])",
      "button[class*='composer-submit-button-color']:not([disabled])"
    ].join(","));
    if (preferred && isSendCandidate(preferred, { hasPromptText, allowVoiceLabel })) {
      return preferred;
    }

    const buttons = Array.from(scope.querySelectorAll("button:not([disabled])"));
    const editorRect = editor ? editor.getBoundingClientRect() : null;
    const candidates = buttons.filter((button) => {
      if (!isSendCandidate(button, { hasPromptText, allowVoiceLabel })) {
        return false;
      }
      if (!editorRect) {
        return true;
      }
      const rect = button.getBoundingClientRect();
      const nearComposer = rect.bottom >= editorRect.top - 80
        && rect.top <= editorRect.bottom + 120
        && rect.right >= editorRect.left
        && rect.left <= editorRect.right + 220;
      return nearComposer;
    });

    return candidates.sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      return rectB.left - rectA.left || rectB.top - rectA.top;
    })[0] || null;
  }

  function isSendCandidate(button, options) {
    const label = `${button.getAttribute("aria-label") || ""} ${button.textContent || ""}`.toLowerCase();
    const className = String(button.className || "");
    const hasSubmitClass = className.includes("composer-submit-button-color");

    if (/添加|文件|attach|听写|model|模型|工具|tool|分享|share|export/.test(label)) {
      return false;
    }
    if (/voice|语音/.test(label) && !options.allowVoiceLabel) {
      return false;
    }
    if (isExplicitSendButton(button)) {
      return true;
    }
    return Boolean(options.hasPromptText && hasSubmitClass);
  }

  function findComposerScope(editor) {
    return editor.closest("form[data-chatgpt-composer], form[data-type='unified-composer']")
      || editor.closest("form")
      || editor.closest("[data-composer-surface]")?.parentElement
      || editor.closest("[class*='composer']")
      || document;
  }

  function isExplicitSendButton(button) {
    const label = `${button.getAttribute("aria-label") || ""} ${button.textContent || ""}`.toLowerCase();
    return /send|发送|submit|提交/.test(label)
      || button.matches("[data-testid='send-button'], [data-testid='composer-submit-button'], button[type='submit']");
  }

  async function waitForSendButton(options = {}) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < 2500) {
      const allowVoiceLabel = Date.now() - startedAt > 900;
      const button = findSendButton({ ...options, allowVoiceLabel });
      if (button && !button.disabled && button.getAttribute("aria-disabled") !== "true") {
        return button;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
  }

  async function submitPrompt(text) {
    if (!setPromptText(text)) {
      throw new Error("找不到 ChatGPT 主输入框。");
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
    const initialUserTurnCount = getUserTurnCount();
    const button = await waitForSendButton({ hasPromptText: Boolean(text && text.trim()) });
    if (button) {
      clickElement(button);
      clearNativeControlTooltips();
      if (await waitForSubmissionStarted(initialUserTurnCount, text, 4200)) {
        blurActiveElement();
        return;
      }
      if (!shouldRetrySubmission(initialUserTurnCount, text)) {
        blurActiveElement();
        return;
      }
    }

    pressEnterOnPrompt();
    if (await waitForSubmissionStarted(initialUserTurnCount, text, 2200)) {
      clearNativeControlTooltips();
      blurActiveElement();
      return;
    }
    if (!shouldRetrySubmission(initialUserTurnCount, text)) {
      blurActiveElement();
      return;
    }

    submitComposerForm();
    if (await waitForSubmissionStarted(initialUserTurnCount, text, 2200)) {
      clearNativeControlTooltips();
      blurActiveElement();
      return;
    }

    throw new Error("无法触发 ChatGPT 发送，请手动点击主输入框发送按钮。");
  }

  function clickElement(element) {
    const rect = element.getBoundingClientRect();
    const eventInit = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2
    };
    element.dispatchEvent(new PointerEvent("pointerdown", { ...eventInit, pointerType: "mouse" }));
    element.dispatchEvent(new MouseEvent("mousedown", eventInit));
    element.dispatchEvent(new PointerEvent("pointerup", { ...eventInit, pointerType: "mouse" }));
    element.dispatchEvent(new MouseEvent("mouseup", eventInit));
    element.dispatchEvent(new MouseEvent("click", eventInit));
  }

  function clearNativeControlTooltips() {
    getNativeControlTooltipCandidates().forEach((node) => {
      node.setAttribute("data-cgqa-dismissed-tooltip", "true");
      node.style.setProperty("display", "none", "important");
      node.style.setProperty("pointer-events", "none", "important");
    });
  }

  function getNativeControlTooltipCandidates() {
    return Array.from(document.querySelectorAll([
      "[role='tooltip']",
      "[data-radix-popper-content-wrapper]",
      "[data-radix-tooltip-content-wrapper]",
      "[data-radix-tooltip-content]"
    ].join(","))).filter(isNativeControlTooltip);
  }

  function isNativeControlTooltip(node) {
    if (!node || node.closest(`${PLUGIN_UI_SELECTOR}, .cgqa-quick-settings-menu`)) {
      return false;
    }
    if (node.matches("[data-radix-popper-content-wrapper]")
      && !node.matches("[role='tooltip'], [data-radix-tooltip-content-wrapper], [data-radix-tooltip-content]")
      && (!node.querySelector("[role='tooltip'], [data-radix-tooltip-content]")
        || node.querySelector("[role='menu'], [role='dialog'], [role='listbox']"))) {
      return false;
    }
    const text = String(node.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!text || text.length > 64) {
      return false;
    }
    return isGenerationControlText(text)
      || isSendControlTooltipText(text)
      || isTopLeftFloatingTooltip(node, text);
  }

  function isSendControlTooltipText(text) {
    return (/(?:^|\b)(?:send|submit|enter|return)(?:\b|$)|发送|提交|↵/i.test(text))
      && !/上传|upload|附件|attach|麦克风|microphone|语音|voice|图片|image/i.test(text);
  }

  function isTopLeftFloatingTooltip(node, text) {
    const rect = node.getBoundingClientRect();
    return rect.width > 0
      && rect.height > 0
      && rect.left < 96
      && rect.top < 96
      && /(?:^|\b)(?:stop|send|enter|return)(?:\b|$)|答|发送|停止|↵/i.test(text);
  }

  function pressEnterOnPrompt() {
    const editor = getPromptEditor();
    if (!editor) {
      return;
    }
    editor.focus();
    const eventInit = {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    };
    editor.dispatchEvent(new KeyboardEvent("keydown", eventInit));
    editor.dispatchEvent(new KeyboardEvent("keypress", eventInit));
    editor.dispatchEvent(new KeyboardEvent("keyup", eventInit));
  }

  function submitComposerForm() {
    const editor = getPromptEditor();
    const form = editor ? editor.closest("form") : null;
    if (!form) {
      return;
    }
    if (typeof form.requestSubmit === "function") {
      try {
        form.requestSubmit();
        return;
      } catch (_error) {
        // Fall through to a synthetic submit event.
      }
    }
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }

  async function waitForSubmissionStarted(initialUserTurnCount, promptText, timeoutMs = 1800) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      if (hasSubmissionStarted(initialUserTurnCount, promptText)) {
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    return false;
  }

  function hasSubmissionStarted(initialUserTurnCount, promptText) {
    if (getUserTurnCount() > initialUserTurnCount || getPromptText().trim() === "") {
      return true;
    }

    const trackingToken = extractTrackingToken(promptText);
    if (trackingToken && getAllTurnRecords().some((record) => {
      return record.role === "user" && record.text.includes(trackingToken);
    })) {
      return true;
    }

    return getNativeGenerationControlCandidates().length > 0;
  }

  function normalizePromptComparisonText(text) {
    return normalizeText(String(text || "")).replace(/\s+/g, " ").trim();
  }

  function shouldRetrySubmission(initialUserTurnCount, promptText) {
    if (hasSubmissionStarted(initialUserTurnCount, promptText)) {
      return false;
    }

    const currentPrompt = getPromptText();
    if (!currentPrompt.trim()) {
      return false;
    }

    const trackingToken = extractTrackingToken(promptText);
    if (trackingToken && currentPrompt.includes(trackingToken)) {
      return true;
    }

    return normalizePromptComparisonText(currentPrompt) === normalizePromptComparisonText(promptText);
  }

  function extractTrackingToken(text) {
    const match = String(text || "").match(/\bCGQA_PROMPT:[\w:-]+/);
    return match ? match[0] : "";
  }

  function blurActiveElement() {
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest(PLUGIN_UI_SELECTOR) && typeof active.blur === "function") {
      active.blur();
    }
  }

  globalThis.CGQAChatGPTDom = {
    validateSelection,
    attachSelectionAction,
    createTurnScanContext,
    getPendingResponseWatchTarget,
    getAssistantWatchTarget,
    getConversationId,
    getTurnId,
    getMessageId,
    renderThreadMark,
    renderDraftThreadMark,
    clearRenderedMarks,
    removeThreadMark,
    promoteThreadMark,
    setActiveMark,
    updateMarkChip,
    getAllTurnRecords,
    getAssistantMessageRecords,
    getAssistantTurnBySignature,
    syncHiddenMainTurns,
    hideAddedPluginTurns,
    scheduleHiddenTrackLayout,
    setMainComposerHidden,
    setNativeGenerationControlsHidden,
    syncPendingResponseState,
    isResponseGenerating,
    stopGeneration,
    completePendingResponse,
    resolveCitationLinks,
    hasInteractiveWidgets,
    hydrateInteractiveWidgets,
    openInteractiveWidget,
    interactInteractiveWidget,
    getInteractiveWidgetPlayInfo,
    stepInteractiveWidget,
    observeInteractiveWidgetMutations,
    captureInteractiveWidgetSnapshot,
    holdInteractiveWidgetMeasureHost,
    pauseInteractiveWidget,
    closeInteractiveWidgetSpotlight,
    getScrollContainer,
    submitPrompt
  };
})();
