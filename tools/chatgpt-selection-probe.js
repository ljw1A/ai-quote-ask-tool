// Read-only ChatGPT selection diagnostic. Paste into DevTools Console, then
// select ordinary assistant text. It prints structural metadata, never quote
// text or conversation IDs, and stops after 60 seconds. No requests or storage
// writes. Stop early with window.CGQAChatGPTSelectionProbe.stop().
(function () {
  "use strict";

  const KEY = "CGQAChatGPTSelectionProbe";
  const CONTENT_SELECTOR = [
    "[data-markdown-text-style='assistant-message']",
    "[class*='MarkdownRoot-']", "[class*='DilResponseRoot-']",
    ".markdown.prose", ".markdown-new-styling", ".markdown", ".prose:not(.markdown)",
    "[data-testid*='canvas' i] [data-testid*='content' i]",
    "[data-testid*='artifact' i] [data-testid*='content' i]",
    "[data-testid*='textdoc' i]", "[data-testid*='document-content' i]"
  ].join(",");
  if (window[KEY] && typeof window[KEY].stop === "function") {
    window[KEY].stop();
  }
  let immediateTimer = 0;
  let settledTimer = 0;
  let expiryTimer = 0;
  let selectedAtMouseup = null;

  function elementOf(node) {
    return node && (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);
  }

  function describe(node) {
    const element = elementOf(node);
    if (!element) {
      return null;
    }
    const testId = element.getAttribute("data-testid") || "";
    const role = element.getAttribute("data-message-author-role") || element.getAttribute("data-turn") || "";
    return {
      tag: element.tagName.toLowerCase(),
      classes: [...element.classList].slice(0, 12).map((name) => name.slice(0, 64)),
      role: element.getAttribute("role"),
      messageRole: ["assistant", "user", "system"].includes(role) ? role : null,
      conversationTurnTestId: testId.startsWith("conversation-turn-"),
      hasMessageId: element.hasAttribute("data-message-id"),
      hasTurnId: element.hasAttribute("data-turn-id"),
      hasSelectionMessageId: element.hasAttribute("data-chatgpt-selection-message-id"),
      hasSearchMessageIds: element.hasAttribute("data-chatgpt-search-message-ids"),
      assistantTextStyle: element.getAttribute("data-markdown-text-style") === "assistant-message",
      userMessageBubble: element.hasAttribute("data-user-message-bubble"),
      matchesCurrentContentSelector: element.matches(CONTENT_SELECTOR)
    };
  }

  function ancestors(node) {
    const result = [];
    for (let element = elementOf(node); element && result.length < 40; element = element.parentElement) {
      result.push(describe(element));
    }
    return result;
  }

  function visualState(element) {
    const rect = element.getBoundingClientRect();
    let hiddenByAncestor = false;
    for (let current = element; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      hiddenByAncestor ||= style.display === "none" || style.visibility !== "visible" || Number(style.opacity) === 0;
    }
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const atCenter = document.elementFromPoint(centerX, centerY);
    return {
      connected: element.isConnected,
      hasArea: rect.width > 0 && rect.height > 0,
      inViewport: rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth,
      hiddenByAncestor,
      hitAtCenter: Boolean(atCenter && (atCenter === element || element.contains(atCenter)))
    };
  }

  function selectionSnapshot() {
    const selection = getSelection();
    const range = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
    return {
      collapsed: !selection || selection.isCollapsed,
      textLength: selection ? selection.toString().length : 0,
      startAncestors: range ? ancestors(range.startContainer) : [],
      endAncestors: range ? ancestors(range.endContainer) : []
    };
  }

  function read(phase = "manual") {
    const toolbarCandidates = [...document.querySelectorAll("button")].filter((button) => {
      return !button.closest(".cgqa-root, .cgqa-dock-menu, .cgqa-selection-menu")
        && !button.classList.contains("cgqa-selection-attached-button")
        && /Ask\s*ChatGPT|询问\s*ChatGPT|Quote|引用/i.test(`${button.getAttribute("aria-label") || ""} ${button.textContent || ""}`);
    }).slice(0, 8);
    let driverValidation = "not visible in this DevTools context; isolated content-script globals may be inaccessible";
    if (globalThis.CGQAChatGPTDom) {
      const result = CGQAChatGPTDom.validateSelection(getSelection());
      driverValidation = { ok: result.ok, reason: result.reason || "", code: result.code || "" };
    }
    const report = {
      schemaVersion: 3,
      phase,
      routeKind: /^\/c(?:\/|$)/.test(location.pathname) ? "conversation"
        : /^\/g(?:\/|$)/.test(location.pathname) ? "gpt-or-project"
        : location.pathname === "/" ? "home-or-temporary-chat" : "other",
      counts: {
        assistantMessageRoles: document.querySelectorAll("[data-message-author-role='assistant']").length,
        assistantTurns: document.querySelectorAll("[data-turn='assistant']").length,
        visualAssistantTurns: document.querySelectorAll(".agent-turn").length,
        selectionMessageIds: document.querySelectorAll("[data-chatgpt-selection-message-id]").length,
        messageUnits: document.querySelectorAll("[data-chatgpt-search-message-ids]").length,
        assistantTextStyles: document.querySelectorAll("[data-markdown-text-style='assistant-message']").length,
        userMessageBubbles: document.querySelectorAll("[data-user-message-bubble]").length,
        modernComposers: document.querySelectorAll("form[data-chatgpt-composer] [data-composer-markdown][contenteditable='true']").length,
        markdownBodies: document.querySelectorAll("[class*='MarkdownRoot-']").length,
        rendererBodies: document.querySelectorAll("[class*='DilResponseRoot-']").length,
        contentCandidates: document.querySelectorAll(CONTENT_SELECTOR).length,
        dock: document.querySelectorAll(".cgqa-quick-ask-dock").length,
        attachedActions: document.querySelectorAll(".cgqa-selection-attached-button").length,
        floatingMenus: document.querySelectorAll(".cgqa-floating-selection-menu").length
      },
      selection: selectionSnapshot(),
      selectedAtMouseup,
      driverValidation,
      nativeToolbarCandidates: toolbarCandidates.map((button) => ({
        element: describe(button), parent: describe(button.parentElement), visual: visualState(button)
      })),
      pluginActions: [...document.querySelectorAll(".cgqa-selection-attached-button")].map((button) => ({
        element: describe(button), parent: describe(button.parentElement), visual: visualState(button)
      }))
    };
    console.log("[CGQA selection diagnostic]\n" + JSON.stringify(report, null, 2));
    return report;
  }

  function onMouseup() {
    clearTimeout(immediateTimer);
    clearTimeout(settledTimer);
    immediateTimer = setTimeout(() => {
      immediateTimer = 0;
      selectedAtMouseup = selectionSnapshot();
      if (selectedAtMouseup.collapsed) {
        return;
      }
      read("after-selection");
      settledTimer = setTimeout(() => {
        settledTimer = 0;
        read("after-toolbar-timeout");
      }, 1100);
    }, 0);
  }

  function stop() {
    document.removeEventListener("mouseup", onMouseup, true);
    clearTimeout(immediateTimer);
    clearTimeout(settledTimer);
    clearTimeout(expiryTimer);
    selectedAtMouseup = null;
    delete window[KEY];
  }

  document.addEventListener("mouseup", onMouseup, true);
  expiryTimer = setTimeout(stop, 60000);
  window[KEY] = { read, stop };
  console.info("[CGQA selection diagnostic] Select assistant text within 60 seconds. Copy the after-toolbar-timeout report. No chat text is logged.");
})();
