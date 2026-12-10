(function () {
  "use strict";

  const MARK_SELECTOR = ".cgqa-quote-mark";
  const CHIP_SELECTOR = ".cgqa-quote-chip";
  const HIDDEN_TURN_CLASS = "cgqa-main-turn-hidden";
  const HIDDEN_COMPOSER_CLASS = "cgqa-composer-hidden";
  const HIDDEN_NATIVE_CONTROL_CLASS = "cgqa-native-control-hidden";
  const HIDDEN_THOUGHT_CONTROL_CLASS = "cgqa-thought-control-hidden";
  const ATTACHED_SELECTION_BUTTON_CLASS = "cgqa-selection-attached-button";
  const ATTACHED_SELECTION_GROUP_CLASS = "cgqa-selection-button-group";
  const OFFICIAL_SELECTION_ATTACH_TIMEOUT_MS = 900;
  const PLUGIN_UI_SELECTOR = ".cgqa-root, .cgqa-quick-ask-dock, .cgqa-dock-menu, .cgqa-selection-menu, .cgqa-provider-input-blocker, .cgqa-highlight-chip-layer, .cgqa-toast";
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
  const activeCitationChecks = new Set();
  const THOUGHT_SECTION_SELECTOR = "[data-testid*='thinking' i], [data-testid*='reasoning' i], [data-testid*='thought' i]";
  const STRUCTURED_BODY_SELECTOR = ["text", "title", "box", "row", "grid", "list", "table", "blockquote"]
    .map((component) => `[data-d-component='${component}']`).join(",");
  const RICH_COMPONENT_CLASSES = { box: "card", row: "row", grid: "grid", list: "list", title: "title", text: "text" };
  const BODY_SEED_SELECTOR = `${BODY_BLOCK_SELECTOR}, ${STRUCTURED_BODY_SELECTOR}, ${CODE_BLOCK_SHELL_SELECTOR}, details, figure, dl, math, .katex, ${MEDIA_SELECTOR}`;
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
    if (node.matches(MESSAGE_UNIT_SELECTOR) && isGeneratedImageResponse(node)) {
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
    return roles.size === 1 ? [...roles][0] : "";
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
      return messages.filter((message) => !messages.some((other) => other !== message && other.contains(message)));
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
    const candidates = [];
    if (message.matches && message.matches(ASSISTANT_CONTENT_ROOT_SELECTOR)) {
      candidates.push(message);
    }
    candidates.push(...message.querySelectorAll(ASSISTANT_CONTENT_ROOT_SELECTOR));
    const segments = uniqueElements(candidates).filter((root) => !getThoughtBoundaryNodes(root).length);
    const coveredRoots = segments.filter((root) => !segments.some((other) => other !== root && other.contains(root)))
      .filter(isUsableAssistantContentRoot);
    // Resolve all readable regions, including structured content alongside a
    // recognized Markdown body. A nested renderer must not hide its siblings.
    return uniqueElements([...coveredRoots, ...getFallbackAssistantContentRoots(message, coveredRoots)])
      .filter((root) => isUsableAssistantContentRoot(root) && !getThoughtBoundaryNodes(root).length);
  }

  function getFallbackAssistantContentRoots(message, coveredRoots) {
    const cleanContainers = new WeakMap();
    // Raw text is a valid body seed only inside this already identified
    // assistant message. New card renderers often use plain div/span nodes.
    const seeds = queryElements(message, BODY_SEED_SELECTOR);
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue.trim() && !isInsideNonContent(node.parentElement)) {
        seeds.push(node.parentElement);
      }
    }
    const uncoveredBlocks = uniqueElements(seeds)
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
      || /^thoughtfor(acoupleof)?\d*(seconds?|s)?$/.test(compact)
      || /^已思考\d*(秒|s)?$/.test(compact);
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

  function getCodeBlockContexts(root) {
    const contexts = queryElements(root, CODE_BLOCK_CANDIDATE_SELECTOR)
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

  function getSanitizedHtml(root) {
    return CGQASanitize.sanitizeMessageHtml(getContentSnapshotHtml(root));
  }

  function getContentSnapshotHtml(root) {
    if (!root) {
      return "";
    }
    const snapshot = createContentSnapshot(root, "html");
    const clone = snapshot.firstElementChild;
    return clone && snapshot.childNodes.length === 1 ? getContentRootHtml(clone) : snapshot.innerHTML;
  }

  function getContentRootHtml(root) {
    return root.matches(`${BODY_SEED_SELECTOR}, summary, figcaption, [class*='cgqa-rich-']`) ? root.outerHTML : root.innerHTML;
  }

  function createContentSnapshot(root, format, options = {}) {
    const codeBlocks = getCodeBlockContexts(root);
    const citations = getWebCitationContexts(root, codeBlocks);
    const snapshot = document.createElement("div");
    const clone = root.cloneNode(true);
    snapshot.append(clone);
    const sources = new Map();
    const clones = new Map();
    if (format === "html" || codeBlocks.length || citations.length) {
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
    for (let current = node; current && current !== scope; current = current.parentElement) {
      if (current.hidden || current.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS)
        || current.classList.contains(HIDDEN_THOUGHT_CONTROL_CLASS)) {
        return true;
      }
      if (current.isConnected) {
        const style = getComputedStyle(current);
        if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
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

  function getWebCitationContexts(root, codeBlocks = []) {
    const candidates = queryElements(root, CITATION_CANDIDATE_SELECTOR)
      .filter((node) => !codeBlocks.some(({ shell }) => shell === node || shell.contains(node)) && isWebCitation(node));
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
      const codeBlocks = getCodeBlockContexts(root);
      const citations = getWebCitationContexts(root, codeBlocks);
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
    const wasHiddenTurn = turn.classList.contains(HIDDEN_TURN_CLASS);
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
      const classes = [...node.classList].filter((name) => /^cgqa-rich-(card|row|grid|list|title|text|media|placeholder|math|citation)$/.test(name)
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

  function promoteQuotePart(element, thread) {
    delete element.dataset.draft;
    element.dataset.displayIndex = String(thread.displayIndex || "");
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

  function updateMarkChip(thread) {
    if (globalThis.CGQAQuoteHighlights) {
      CGQAQuoteHighlights.updateThread(thread);
    }
    document.querySelectorAll(getThreadChipSelector(thread.threadId)).forEach((chip) => {
      if (chip.classList.contains("cgqa-highlight-chip")) {
        return;
      }
      chip.textContent = getChipText(thread);
    });
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`).forEach((chip) => {
      chip.textContent = getChipText(thread);
      const bar = chip.closest(`.${BLOCK_REFERENCE_BAR_CLASS}`);
      if (bar) {
        updateBlockReferenceBar(bar);
      }
    });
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

  function promoteThreadMark(thread) {
    const promotedHighlight = Boolean(globalThis.CGQAQuoteHighlights && CGQAQuoteHighlights.promoteThread(thread));
    const marks = document.querySelectorAll(getThreadMarkSelector(thread.threadId));
    marks.forEach((mark) => promoteQuotePart(mark, thread));
    document.querySelectorAll(getThreadChipSelector(thread.threadId)).forEach((chip) => {
      if (!chip.classList.contains("cgqa-highlight-chip")) {
        promoteQuotePart(chip, thread);
      }
    });
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`).forEach((chip) => promoteQuotePart(chip, thread));
    updateMarkChip(thread);
    return promotedHighlight || marks.length > 0 || Boolean(document.querySelector(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`));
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
      const anchor = getChipInsertionAnchor(mark);
      anchor.parentNode.insertBefore(createChipElement(thread, options), anchor.nextSibling);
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

  function renderThreadMark(thread) {
    const turn = findTurnForThread(thread);
    if (!turn || hasThreadMark(thread.threadId)) {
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

  function findTurnForThread(thread) {
    const anchor = thread.anchor || {};
    return findAssistantTurnById("message", anchor.sourceMessageId || thread.sourceMessageId)
      || findAssistantTurnById("turn", anchor.sourceTurnId || thread.sourceTurnId);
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

  function getAllTurns(root = document) {
    const turns = queryElements(root, TURN_SELECTOR).filter((node) => !node.closest(PLUGIN_UI_SELECTOR) && isInActivePageBranch(node))
      .map(getTurnContainerForMessageNode);
    const uniqueTurns = uniqueElements(turns).filter((turn) => getTurnRole(turn));
    return sortElementsByDocumentOrder(uniqueTurns.filter((turn) => !uniqueTurns.some((other) => other !== turn && turn.contains(other))));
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

  function getAssistantWatchTarget(signature, context) {
    const turn = getAssistantTurnBySignature(signature, context);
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

  function getTurnText(turn) {
    const role = getTurnRole(turn);
    const message = getMessageNodeByRole(turn, role) || turn;
    if (role === "assistant") {
      return getAssistantContentText(getResponseContentRoots(turn));
    }
    return getReadableText(message, { allowUserContent: true }).trim();
  }

  function getThoughtBoundaryNodes(root) {
    return [...root.querySelectorAll(`button, [role='button'], details, ${THOUGHT_SECTION_SELECTOR}`)]
      .filter((node) => !node.closest(PLUGIN_UI_SELECTOR) && isThoughtSection(node));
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

  function getAssistantContentText(contentRoots) {
    return contentRoots.map((root) => getReadableText(root)).filter((text) => text.trim()).join("\n\n");
  }

  function getAssistantContentHtml(contentRoots, options = {}) {
    return contentRoots.map(options.mode === "stream" ? getContentSnapshotHtml : getSanitizedHtml).filter(Boolean).join("");
  }

  function buildAssistantMessageRecord(turn, index, options = {}) {
    const message = getMessageNode(turn);
    const contentRoots = getResponseContentRoots(turn);
    const text = getAssistantContentText(contentRoots, options);
    const html = getAssistantContentHtml(contentRoots, options);
    return {
      index,
      turn,
      turnId: getTurnId(turn),
      messageId: getMessageIdFromNode(message),
      responseKind: turn.matches(MESSAGE_UNIT_SELECTOR) && isGeneratedImageResponse(turn) ? "generated-image" : "answer",
      text,
      html,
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
    if (options.signature) {
      const turn = getAssistantTurnBySignature(options.signature, context);
      const record = turn ? buildAssistantMessageRecord(turn, 0, options) : null;
      return record && record.text ? [record] : [];
    }

    const turns = context ? getTurnScope(context).filter((turn) => getTurnRole(turn) === "assistant") : getAssistantTurns();
    return turns.map((turn, index) => {
      return buildAssistantMessageRecord(turn, index, options);
    }).filter((record) => record.text);
  }

  function syncHiddenMainTurns(targets, context) {
    const normalizedTargets = normalizeHiddenTargets(targets);
    const scopedTurns = getTurnsFromScanContext(context);
    const records = buildAllTurnRecords(scopedTurns || getAllTurns());
    const turnsToDecorate = new Map();

    records.forEach((record, index) => {
      if (record.role === "user") {
        const target = findHideTargetForUserRecord(record, normalizedTargets);
        if (!target) {
          return;
        }
        turnsToDecorate.set(record.turn, target);
        getAssistantRecordsBeforeNextUser(records, index).forEach((assistantRecord) => {
          turnsToDecorate.set(assistantRecord.turn, target);
        });
        return;
      }
      if (record.role === "assistant" && !turnsToDecorate.has(record.turn)) {
        const target = findHideTargetForAssistantRecord(record, normalizedTargets);
        if (target) {
          turnsToDecorate.set(record.turn, target);
        }
      }
    });

    const hiddenTurns = scopedTurns
      ? scopedTurns.filter((turn) => turn.classList.contains(HIDDEN_TURN_CLASS))
      : Array.from(document.querySelectorAll(`.${HIDDEN_TURN_CLASS}`));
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

  function getTurnRecordSignature(record) {
    if (record && record.messageId) {
      return `message:${record.messageId}`;
    }
    if (record && record.turnId) {
      return `turn:${record.turnId}`;
    }
    return "";
  }

  function findHideTargetForUserRecord(record, targets) {
    const text = record && record.text || "";
    const signature = getTurnRecordSignature(record);
    return targets.find((target) => {
      return Boolean(text && text.includes(target.promptToken))
        || Boolean(signature && target.nativePromptSignature && signature === target.nativePromptSignature);
    }) || null;
  }

  function findHideTargetForAssistantRecord(record, targets) {
    const signature = getTurnRecordSignature(record);
    if (!signature) {
      return null;
    }
    return targets.find((target) => target.assistantSignature && target.assistantSignature === signature) || null;
  }

  function getAssistantRecordsBeforeNextUser(records, startIndex) {
    const assistantRecords = [];
    for (let index = startIndex + 1; index < records.length; index += 1) {
      const record = records[index];
      if (record.role === "user") {
        break;
      }
      if (record.role === "assistant") {
        assistantRecords.push(record);
      }
    }
    return assistantRecords;
  }

  function hideMainTurn(turn, target) {
    if (!turn.classList.contains(HIDDEN_TURN_CLASS)) {
      turn.classList.add(HIDDEN_TURN_CLASS);
    }
    hideThoughtControlsForTurn(turn);
    if (turn.dataset.cgqaHiddenThreadId !== (target.threadId || "")) {
      turn.dataset.cgqaHiddenThreadId = target.threadId || "";
    }
    if (turn.dataset.cgqaHiddenPromptToken !== (target.promptToken || "")) {
      turn.dataset.cgqaHiddenPromptToken = target.promptToken || "";
    }
  }

  function unhideMainTurn(turn) {
    if (turn.classList.contains(HIDDEN_TURN_CLASS)) {
      turn.classList.remove(HIDDEN_TURN_CLASS);
    }
    if (turn.dataset.cgqaHiddenThreadId !== undefined) {
      delete turn.dataset.cgqaHiddenThreadId;
    }
    if (turn.dataset.cgqaHiddenPromptToken !== undefined) {
      delete turn.dataset.cgqaHiddenPromptToken;
    }
    unhideThoughtControlsForTurn(turn);
  }

  function hideThoughtControlsForTurn(turn) {
    getThoughtControlCandidates(turn).forEach((node) => {
      node.classList.add(HIDDEN_THOUGHT_CONTROL_CLASS);
      node.dataset.cgqaHiddenThoughtControl = "true";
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

  function isThoughtControl(button) {
    const labels = [button.getAttribute("aria-label"), button.getAttribute("title"), button.textContent];
    return labels.filter(Boolean).some((label) => {
      const text = label.replace(/\s+/g, " ").trim();
      return /^thought for\b/i.test(text)
      || /^thoughts?$/i.test(text)
      || /^(thinking|reasoning)(\.{1,3}|…)?$/i.test(text)
      || /^已思考(?:\s*\d+\s*(?:秒|s))?$/.test(text)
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

  function isInActivePageBranch(element) {
    if (!element || !element.isConnected) {
      return false;
    }
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      // Plugin-hidden main-chat replies still belong to the current branch
      // and must remain capturable. A hidden host workspace never does.
      const pluginHidden = node.classList.contains(HIDDEN_TURN_CLASS)
        || node.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS)
        || node.classList.contains(HIDDEN_THOUGHT_CONTROL_CLASS);
      if (node.hidden || node.matches(HIDDEN_UI_SELECTOR)
        || style.display === "none" && !pluginHidden || style.visibility === "hidden" || style.visibility === "collapse") {
        return false;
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
    document.querySelectorAll(`.${HIDDEN_NATIVE_CONTROL_CLASS}`).forEach((node) => {
      unhideNativeGenerationControl(node);
    });

    if (!hidden) {
      clearNativeControlTooltips();
      return;
    }

    getNativeGenerationControlCandidates().forEach((node) => {
      hideNativeGenerationControl(node);
    });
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
      || node.closest(PLUGIN_UI_SELECTOR)
      || !isInActivePageBranch(node)
      || node.disabled
      || node.getAttribute("aria-disabled") === "true"
    ) {
      return false;
    }
    const controlText = getNodeControlText(node);
    if (!isGenerationControlText(controlText)) {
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
    syncHiddenMainTurns,
    setMainComposerHidden,
    setNativeGenerationControlsHidden,
    syncPendingResponseState,
    isResponseGenerating,
    stopGeneration,
    completePendingResponse,
    resolveCitationLinks,
    getScrollContainer,
    submitPrompt
  };
})();
