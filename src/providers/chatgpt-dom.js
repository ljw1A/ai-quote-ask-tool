(function () {
  "use strict";

  const MARK_SELECTOR = ".cgqa-quote-mark";
  const CHIP_SELECTOR = ".cgqa-quote-chip";
  const HIDDEN_TURN_CLASS = "cgqa-main-turn-hidden";
  const HIDDEN_COMPOSER_CLASS = "cgqa-composer-hidden";
  const HIDDEN_NATIVE_CONTROL_CLASS = "cgqa-native-control-hidden";
  const ATTACHED_SELECTION_BUTTON_CLASS = "cgqa-selection-attached-button";
  const ATTACHED_SELECTION_GROUP_CLASS = "cgqa-selection-button-group";
  const OFFICIAL_SELECTION_ATTACH_TIMEOUT_MS = 900;
  const PLUGIN_UI_SELECTOR = ".cgqa-root, .cgqa-selection-menu, .cgqa-dock-menu, .cgqa-toast";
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
  const imageSnapshots = new WeakMap();
  const THOUGHT_SECTION_SELECTOR = "[data-testid*='thinking' i], [data-testid*='reasoning' i], [data-testid*='thought' i]";
  const STRUCTURED_BODY_SELECTOR = ["text", "title", "box", "row", "grid", "list", "table", "blockquote"]
    .map((component) => `[data-d-component='${component}']`).join(",");
  const RICH_COMPONENT_CLASSES = { box: "card", row: "row", grid: "grid", list: "list", title: "title", text: "text" };
  const BODY_SEED_SELECTOR = `${BODY_BLOCK_SELECTOR}, ${STRUCTURED_BODY_SELECTOR}, ${CODE_BLOCK_SHELL_SELECTOR}, details, figure, dl, math, .katex, ${MEDIA_SELECTOR}`;
  const NON_CONTENT_SELECTOR = [
    PLUGIN_UI_SELECTOR, "[role='toolbar']", "[role='menu']",
    "[role='status']", "[role='alert']", "input", "textarea", "select", "script", "style",
    "[hidden]", HIDDEN_UI_SELECTOR,
    ".sr-only:not(.katex-mathml)", THOUGHT_SECTION_SELECTOR,
    "[aria-label='回复操作']", "[aria-label='你的消息操作']",
    "[data-testid*='copy']", "[data-testid*='feedback']", "[data-testid*='share']",
    "[data-message-author-role='user']", "[data-turn='user']", USER_BUBBLE_SELECTOR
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
    const label = `${node.getAttribute("aria-label") || ""} ${node.textContent || ""}`.trim();
    if (/^(copy|share|like|dislike|retry|regenerate|read aloud|复制|分享|赞|踩|重试|重新生成|朗读)(\s|$|answer|response|link|code|回答|回复)/i.test(label)) {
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

  function isNonContentElement(node) {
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
        return siblings.length === 1 && isCodeBlockHeader(siblings[0])
          && Boolean(siblings[0].compareDocumentPosition(branch) & Node.DOCUMENT_POSITION_FOLLOWING)
          ? parent : null;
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

  function normalizeCodeBlocks(snapshot, contexts, clones, sources) {
    contexts.forEach(({ shell, payload }) => {
      const clone = clones.get(shell);
      const body = clones.get(payload);
      if (!clone || !body || !snapshot.contains(clone)) {
        return;
      }
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      const languageClass = [...payload.classList, ...shell.classList].find((name) => /^language-[\w-]+$/.test(name));
      const language = payload.getAttribute("data-language") || shell.getAttribute("data-language") || "";
      if (languageClass || /^[\w-]+$/.test(language)) {
        code.className = languageClass || `language-${language}`;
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

  function getReadableText(root) {
    return normalizeText(createContentSnapshot(root, "text").textContent || "");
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

  function createContentSnapshot(root, format) {
    const codeBlocks = getCodeBlockContexts(root);
    const citations = queryElements(root, `${WEB_CITATION_SELECTOR}, ${CITATION_TRIGGER_SELECTOR}`).filter(isWebCitation);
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
    // The entry root can also be a user bubble read for prompt matching;
    // cleanup excludes its descendants without discarding that trusted root.
    removeNonContentNodes(clone);
    normalizeCodeBlocks(snapshot, codeBlocks, clones, sources);
    snapshot.querySelectorAll(MARK_SELECTOR).forEach(unwrapElement);
    normalizeWebCitations(snapshot, citations, clones, sources, format);
    normalizeFormulaNodes(snapshot, format);
    normalizeMediaNodes(snapshot, sources, format);
    if (format === "html") {
      normalizeSnapshotLayout(snapshot, sources);
    }
    return snapshot;
  }

  function removeNonContentNodes(root) {
    root.querySelectorAll(`${NON_CONTENT_SELECTOR}, ${CHIP_SELECTOR}, .${BLOCK_REFERENCE_BAR_CLASS}, button, [role='button'], details`)
      .forEach((node) => {
        if (isNonContentElement(node)) {
          node.remove();
        }
      });
    root.querySelectorAll(BODY_BLOCK_SELECTOR).forEach((node) => {
      if (isTransientAssistantContent(node, normalizeText(node.textContent || ""))) {
        node.remove();
      }
    });
  }

  function isWebCitation(node) {
    return node.matches(WEB_CITATION_SELECTOR) || node.matches(CITATION_TRIGGER_SELECTOR)
      && Boolean(node.querySelector(`${CITATION_BADGE_SELECTOR} [data-d-component='favicon']`));
  }

  function getCitationPopovers(citation) {
    const triggers = [citation, ...citation.querySelectorAll("[aria-controls], [aria-describedby], [popovertarget]")];
    const ids = triggers.flatMap((trigger) => ["aria-controls", "aria-describedby", "popovertarget"]
      .flatMap((name) => (trigger.getAttribute(name) || "").trim().split(/\s+/).filter(Boolean)));
    return uniqueElements(ids.map((id) => citation.ownerDocument.getElementById(id)))
      .filter((panel) => panel.matches(CITATION_POPOVER_SELECTOR) && !panel.contains(citation)
        && !panel.closest(PLUGIN_UI_SELECTOR));
  }

  function getCitationHref(citation, popovers) {
    for (const region of [citation, ...popovers]) {
      for (const anchor of queryElements(region, "a[href]")) {
        const raw = anchor.getAttribute("href").trim();
        const href = raw.startsWith("#") ? "" : resolveSnapshotUrl(raw, anchor.baseURI);
        if (/^https?:\/\//i.test(href) && !isPluginQuoteControl(anchor)) {
          return href;
        }
      }
    }
    return "";
  }

  function normalizeWebCitations(snapshot, citations, clones, sources, format) {
    for (const citation of citations) {
      const clone = clones.get(citation);
      // In DOM order an outer pill replaces its nested native citation link.
      if (!clone || !snapshot.contains(clone)) {
        continue;
      }
      const popovers = getCitationPopovers(citation);
      popovers.forEach((panel) => clones.get(panel)?.remove());
      const badge = clone.querySelector(CITATION_BADGE_SELECTOR) || clone;
      const icon = badge.querySelector("img");
      const label = (badge.textContent.trim() || icon?.getAttribute("alt") || "来源")
        .replace(/\s+/g, " ").replace(/\s*(\+\d+)$/, " $1").trim();
      if (format === "text") {
        clone.replaceWith(document.createTextNode(`[${label}]`));
        continue;
      }
      const href = getCitationHref(citation, popovers);
      const pill = document.createElement(href ? "a" : "span");
      pill.className = "cgqa-rich-citation";
      if (href) {
        pill.href = href;
        const title = citation.getAttribute("title") || new URL(href).hostname;
        pill.title = title;
      }
      if (icon) {
        const portableIcon = document.createElement("img");
        portableIcon.src = getPortableImageSource(sources.get(icon), icon);
        portableIcon.alt = "";
        pill.append(portableIcon);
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
    const component = RICH_COMPONENT_CLASSES[source?.getAttribute("data-d-component")];
    if (component) {
      return `cgqa-rich-${component}`;
    }
    if (source && isContentCardControl(source)) {
      return "cgqa-rich-card";
    }
    // Translate explicit live layout into our own vocabulary. Never retain
    // host utility classes or its style rules in the persisted response.
    if (source?.isConnected && source.matches("div, section") && source.children.length > 1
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
      if (node.matches("button")) {
        const card = document.createElement("div");
        card.className = richClass || "cgqa-rich-card";
        card.append(...node.childNodes);
        node.replaceWith(card);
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
        button.closest(".cgqa-root, .cgqa-selection-menu")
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

  function updateMarkChip(thread) {
    document.querySelectorAll(getThreadChipSelector(thread.threadId)).forEach((chip) => {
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
    document.querySelectorAll(getThreadChipSelector(threadId)).forEach((chip) => chip.remove());
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(threadId)}']`).forEach(removeBlockReferenceChip);
    document.querySelectorAll(getThreadMarkSelector(threadId)).forEach(unwrapMark);
  }

  function promoteThreadMark(thread) {
    const marks = document.querySelectorAll(getThreadMarkSelector(thread.threadId));
    marks.forEach((mark) => promoteQuotePart(mark, thread));
    document.querySelectorAll(getThreadChipSelector(thread.threadId)).forEach((chip) => promoteQuotePart(chip, thread));
    document.querySelectorAll(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`).forEach((chip) => promoteQuotePart(chip, thread));
    updateMarkChip(thread);
    return marks.length > 0 || Boolean(document.querySelector(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(thread.threadId)}']`));
  }

  function hasThreadMark(threadId) {
    return Boolean(threadId && (
      document.querySelector(getThreadMarkSelector(threadId))
      || document.querySelector(`.${BLOCK_REFERENCE_CHIP_CLASS}[data-thread-id='${CSS.escape(threadId)}']`)
    ));
  }

  function setActiveMark(threadId) {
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
      const anchor = getInlineCodeAncestor(mark) || mark;
      anchor.parentNode.insertBefore(createChipElement(thread, options), anchor.nextSibling);
    }
  }

  function markSurfaceBlock(markdown, range, thread, options = {}) {
    const complex = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    const block = complex ? complex.closest(SURFACE_SELECTOR) : null;
    if (!block || !markdown.contains(block) || block.closest(MARK_SELECTOR) || block.querySelector(MARK_SELECTOR)) {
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
      ? [markdowns[preferredIndex]]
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
    return getReadableText(message).trim();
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
      if (record.role !== "user" || !record.text) {
        return;
      }

      const target = findHideTargetForText(record.text, normalizedTargets);
      if (!target) {
        return;
      }

      turnsToDecorate.set(record.turn, target);
      getAssistantRecordsBeforeNextUser(records, index).forEach((assistantRecord) => {
        turnsToDecorate.set(assistantRecord.turn, target);
      });
    });

    const hiddenTurns = scopedTurns
      ? scopedTurns.filter((turn) => turn.classList.contains(HIDDEN_TURN_CLASS))
      : Array.from(document.querySelectorAll(`.${HIDDEN_TURN_CLASS}`));
    hiddenTurns.forEach((turn) => {
      if (!turnsToDecorate.has(turn)) {
        unhideMainTurn(turn);
      }
    });

    turnsToDecorate.forEach((target, turn) => {
      if (target.unload) {
        removeMainTurn(turn);
        return;
      }
      hideMainTurn(turn, target);
    });
    return {
      local: Boolean(scopedTurns),
      matched: turnsToDecorate.size > 0,
      scanned: records.length
    };
  }

  function syncKnownHiddenMainTurns(targets) {
    const targetByPromptToken = new Map(normalizeHiddenTargets(targets).map((target) => {
      return [target.promptToken, target];
    }));

    document.querySelectorAll(`.${HIDDEN_TURN_CLASS}`).forEach((turn) => {
      const target = targetByPromptToken.get(turn.dataset.cgqaHiddenPromptToken || "");
      if (!target) {
        return;
      }
      if (target.unload) {
        removeMainTurn(turn);
        return;
      }
      hideMainTurn(turn, target);
    });
  }

  function normalizeHiddenTargets(targets) {
    const seen = new Set();
    return (Array.isArray(targets) ? targets : []).map((target) => {
      const value = target && typeof target === "object" ? target : {};
      return {
        ...value,
        unload: Boolean(value.unload)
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

  function findHideTargetForText(text, targets) {
    return targets.find((target) => text.includes(target.promptToken)) || null;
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

  function removeMainTurn(turn) {
    if (!turn || turn.closest(".cgqa-root")) {
      return;
    }
    hideThoughtControlsForTurn(turn);
    turn.remove();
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
      node.classList.add(HIDDEN_NATIVE_CONTROL_CLASS);
      node.dataset.cgqaHiddenThoughtControl = "true";
    });
  }

  function unhideThoughtControlsForTurn(turn) {
    getThoughtControlCandidates(turn).forEach((node) => {
      if (node.dataset.cgqaHiddenThoughtControl === "true") {
        node.classList.remove(HIDDEN_NATIVE_CONTROL_CLASS);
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
      const pluginHidden = node.classList.contains(HIDDEN_TURN_CLASS) || node.classList.contains(HIDDEN_NATIVE_CONTROL_CLASS);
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
    const turn = getTurnScope(context).at(-1);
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
    if (typeof button.click === "function") {
      button.click();
    }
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
    return selectors.map((selector) => {
      try {
        return document.querySelector(selector);
      } catch (_error) {
        return null;
      }
    }).find(isGenerationControlButton)
      || Array.from(document.querySelectorAll("button, [role='button']")).find(isGenerationControlButton)
      || null;
  }

  function isGenerationControlButton(node) {
    return Boolean(
      node
      && node.nodeType === Node.ELEMENT_NODE
      && !node.closest(".cgqa-root, .cgqa-selection-menu, .cgqa-toast")
      && isInActivePageBranch(node)
      && !node.disabled
      && node.getAttribute("aria-disabled") !== "true"
      && isGenerationControlText(getNodeControlText(node))
    );
  }

  function getNodeControlText(node) {
    return [
      node.getAttribute("aria-label") || "",
      node.getAttribute("title") || "",
      node.getAttribute("data-testid") || "",
      node.getAttribute("class") || "",
      node.textContent || ""
    ].join(" ").toLowerCase();
  }

  function isGenerationControlText(text) {
    return (/停止|stop|中止/.test(text) || /cancel\s+(generation|response|stream|image)/.test(text))
      && !/上传|upload|附件|attach|麦克风|microphone|语音|voice/.test(text);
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
      editor.value = text;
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
      if (!shouldRetrySubmission(text)) {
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
    if (!shouldRetrySubmission(text)) {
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
      node.remove();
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
    if (!node || node.closest(".cgqa-root, .cgqa-selection-menu, .cgqa-toast, .cgqa-quick-settings-menu")) {
      return false;
    }
    const text = String(node.textContent || "").trim().toLowerCase();
    return isGenerationControlText(text)
      || isSendControlTooltipText(text)
      || isTopLeftFloatingTooltip(node, text);
  }

  function isSendControlTooltipText(text) {
    return /发送|send|submit|提交|enter|return|↵/.test(text)
      && !/上传|upload|附件|attach|麦克风|microphone|语音|voice|图片|image/.test(text);
  }

  function isTopLeftFloatingTooltip(node, text) {
    const rect = node.getBoundingClientRect();
    return rect.width > 0
      && rect.height > 0
      && rect.left < 96
      && rect.top < 96
      && /答|发送|停止|stop|send|enter|return|↵/.test(text);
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

  function shouldRetrySubmission(promptText) {
    if (hasSubmissionStarted(getUserTurnCount(), promptText)) {
      return false;
    }

    const currentPrompt = getPromptText().trim();
    if (!currentPrompt || currentPrompt !== String(promptText || "").trim()) {
      return false;
    }

    return Boolean(findSendButton({ hasPromptText: true }));
  }

  function extractTrackingToken(text) {
    const match = String(text || "").match(/\bCGQA_PROMPT:[\w:-]+/);
    return match ? match[0] : "";
  }

  function blurActiveElement() {
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === "function") {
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
    syncKnownHiddenMainTurns,
    setMainComposerHidden,
    setNativeGenerationControlsHidden,
    syncPendingResponseState,
    isResponseGenerating,
    stopGeneration,
    completePendingResponse,
    getScrollContainer,
    submitPrompt
  };
})();
