(function () {
  "use strict";

  const PANEL_POSITION_KEY = "cgqa:panel-position";
  const QUICK_ASK_DOCK_POSITION_KEY = "cgqa:quick-ask-dock-position";
  const PANEL_MARGIN = 12;
  const PANEL_DEFAULT_RIGHT = 28;
  const PANEL_DEFAULT_TOP = 140;
  const QUICK_ASK_DOCK_MARGIN = 6;
  const QUICK_ASK_DOCK_DEFAULT_TOP_RATIO = 0.48;
  const QUICK_ASK_DOCK_VISIBLE_WIDTH = 16;
  const QUICK_ASK_DOCK_HIDE_THRESHOLD = 22;
  const INPUT_MAX_HEIGHT = 96;
  const MESSAGE_SCROLL_BOTTOM_THRESHOLD = 24;
  const ATTACHED_SELECTION_BUTTON_CLASS = "cgqa-selection-attached-button";
  const STREAM_FORMAT_MIN_INTERVAL_MS = 400;
  const STREAM_FORMAT_MIN_TEXT_DELTA = 120;

  let panelPosition = readPanelPosition();
  let quickAskDockPosition = readQuickAskDockPosition();
  let selectionCleanup = null;
  let quickSettingsMenu = null;
  let quickSettingsCleanup = null;
  let programmaticScrollResetTimer = 0;

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function createSvgIcon(name, className = "cgqa-svg-icon") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    getIconPaths(name).forEach((pathData) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      svg.append(path);
    });

    return svg;
  }

  function getIconPaths(name) {
    const icons = {
      arrowDown: ["M12 5v14", "M19 12l-7 7-7-7"],
      arrowUp: ["M12 19V5", "M5 12l7-7 7 7"],
      chevronUp: ["M6 15l6-6 6 6"],
      check: ["M20 6L9 17l-5-5"],
      clock: ["M12 6v6l4 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"],
      externalLink: ["M7 17 17 7", "M9 7h8v8"],
      eye: ["M2 12s3.5-7 10-7 10 7-10 7-10-7z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
      panel: ["M4 5h16v14H4z", "M9 5v14", "M13 9h4", "M13 13h3"],
      power: ["M12 2v10", "M18.4 6.6a9 9 0 1 1-12.8 0"],
      refresh: ["M21 12a9 9 0 0 1-15.4 6.4L3 16", "M3 21v-5h5", "M3 12A9 9 0 0 1 18.4 5.6L21 8", "M21 3v5h-5"],
      settings: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M2 14h4", "M10 8h4", "M18 16h4"],
      map: ["M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3z", "M9 3v15", "M15 6v15"],
      sparkles: [
        "M12 3l1.6 4.6L18 9.2l-4.4 1.6L12 15l-1.6-4.2L6 9.2l4.4-1.6L12 3z",
        "M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"
      ],
      square: ["M6 6h12v12H6z"],
      message: [
        "M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z",
        "M8 9h8",
        "M8 13h5"
      ]
    };
    return icons[name] || [];
  }

  function appendOverlayRoot(node) {
    (document.body || document.documentElement).appendChild(node);
  }

  function removePanel() {
    document.querySelectorAll(".cgqa-root").forEach((node) => node.remove());
  }

  function applyPanelStyle(panel) {
    panel.style.cssText = [
      "all: initial !important",
      "box-sizing: border-box !important",
      "position: fixed !important",
      "top: 0 !important",
      "left: 0 !important",
      "right: auto !important",
      "z-index: 2147483647 !important",
      "display: flex !important",
      "flex-direction: column !important",
      "width: min(408px, calc(100vw - 24px)) !important",
      "height: min(720px, calc(100vh - 24px)) !important",
      "max-height: min(720px, calc(100vh - 24px)) !important",
      "overflow: hidden !important",
      "visibility: visible !important",
      "opacity: 1 !important",
      "pointer-events: auto !important",
      "color: #1f2933 !important",
      "background: rgba(255,255,255,0.97) !important",
      "border: 1px solid rgba(218,226,223,0.96) !important",
      "border-radius: 24px !important",
      "box-shadow: 0 26px 70px rgba(15,23,42,0.13), 0 12px 30px rgba(15,23,42,0.08), 0 2px 8px rgba(15,23,42,0.05) !important",
      "font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important"
    ].join(";");
  }

  function buildSidebar(callbacks) {
    let root = null;
    let input = null;
    let activeThreadId = "";
    let quoteMapExpanded = false;
    let autoScrollMessages = true;
    let streamingFrame = 0;
    let pendingStreamingUpdate = null;
    let streamingRenderStates = new Map();

    function render(thread, options = {}) {
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      if (!thread) {
        removePanel();
        root = null;
        input = null;
        activeThreadId = "";
        quoteMapExpanded = false;
        autoScrollMessages = true;
        clearProgrammaticScrollReset();
        return;
      }

      const previousMessages = root && root.querySelector(".cgqa-messages");
      const scrollSnapshot = getMessageScrollSnapshot(previousMessages);
      const sameThread = activeThreadId === thread.threadId;
      const reason = options.reason || "update";
      if (!sameThread || reason === "open") {
        quoteMapExpanded = false;
      }
      if (!sameThread || reason === "open") {
        autoScrollMessages = true;
      }

      root = createPanel(callbacks, thread, {
        quoteMapExpanded,
        onToggleQuoteMap: toggleQuoteMapExpanded,
        onOpenThreadFromQuoteMap: openThreadFromQuoteMap,
        onRequestMessageScrollToBottom: requestMessageScrollToBottom
      });
      input = root.querySelector(".cgqa-input");
      activeThreadId = thread.threadId;
      const messages = root.querySelector(".cgqa-messages");
      bindMessageScrollState(messages);
      applyMessageScrollState(messages, scrollSnapshot, {
        sameThread,
        reason,
        shouldAutoScroll: autoScrollMessages,
        onAutoScrollChange: (enabled) => {
          autoScrollMessages = enabled;
        }
      });
      syncCurrentMessageScrollStatus();
      syncPanelToViewport(root);
    }

    function toggleQuoteMapExpanded() {
      quoteMapExpanded = !quoteMapExpanded;
      applyQuoteMapExpandedState(root, quoteMapExpanded);
      syncCurrentMessageScrollStatus();
    }

    function openThreadFromQuoteMap(threadId) {
      quoteMapExpanded = false;
      applyQuoteMapExpandedState(root, false);
      syncCurrentMessageScrollStatus();
      if (typeof callbacks.onOpenThread === "function") {
        callbacks.onOpenThread(threadId);
      }
    }

    function requestMessageScrollToBottom() {
      const messages = getMessageScrollElement(root);
      autoScrollMessages = true;
      if (messages) {
        scrollMessagesToBottom(messages);
        syncCurrentMessageScrollStatus();
      }
    }

    function focusInput() {
      if (!input) {
        return;
      }
      if (root && root.dataset.cgqaInputDisabled === "true") {
        return;
      }
      input.disabled = false;
      input.focus();
    }

    function isOpen() {
      return Boolean(root && root.isConnected);
    }

    function updateReplyStyle(replyStyle) {
      if (!root || !root.isConnected) {
        return;
      }
      const control = root.querySelector(".cgqa-reply-style");
      if (control) {
        updateReplyStyleControl(control, replyStyle);
      }
    }

    function updateStreamingMessage(threadId, messageIndex, update) {
      if (!root || !root.isConnected || threadId !== activeThreadId) {
        return false;
      }
      pendingStreamingUpdate = {
        threadId,
        messageIndex,
        ...normalizeStreamingUpdate(update)
      };
      if (streamingFrame) {
        return true;
      }
      streamingFrame = requestAnimationFrame(() => {
        streamingFrame = 0;
        const update = pendingStreamingUpdate;
        pendingStreamingUpdate = null;
        if (update) {
          applyStreamingMessageUpdate(update);
        }
      });
      return true;
    }

    function handleResize() {
      if (root && root.isConnected) {
        syncPanelToViewport(root);
      }
    }

    function destroy() {
      window.removeEventListener("resize", handleResize);
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      clearProgrammaticScrollReset();
      removePanel();
      root = null;
      input = null;
      activeThreadId = "";
      quoteMapExpanded = false;
      autoScrollMessages = true;
    }

    window.addEventListener("resize", handleResize);

    return { render, focusInput, isOpen, updateReplyStyle, updateStreamingMessage, destroy };

    function bindMessageScrollState(messages) {
      if (!messages) {
        return;
      }
      messages.addEventListener("scroll", () => {
        if (messages.dataset.cgqaProgrammaticScroll === "true") {
          return;
        }
        autoScrollMessages = isMessageScrollNearBottom(messages);
      }, { passive: true });
    }

    function applyStreamingMessageUpdate(update) {
      if (!root || !root.isConnected || update.threadId !== activeThreadId) {
        return;
      }
      const messages = root.querySelector(".cgqa-messages");
      const body = getMessageBodyByIndex(messages, update.messageIndex);
      if (!body) {
        return;
      }
      applyMixedStreamingMessageUpdate(body, update);
      if (autoScrollMessages) {
        scrollMessagesToBottom(messages);
      }
      syncCurrentMessageScrollStatus();
    }

    function syncCurrentMessageScrollStatus() {
      if (!root || !root.isConnected) {
        return;
      }
      const messages = root.querySelector(".cgqa-messages");
      const status = root.querySelector(".cgqa-message-scroll-status");
      updateMessageScrollStatus(messages, status, root.dataset.cgqaInputDisabled === "true");
    }

    function cancelPendingStreamingUpdate() {
      if (streamingFrame) {
        cancelAnimationFrame(streamingFrame);
        streamingFrame = 0;
      }
      pendingStreamingUpdate = null;
    }

    function clearStreamingRenderStates() {
      streamingRenderStates.clear();
    }

    function getStreamingRenderState(update) {
      const key = `${update.threadId}:${update.messageIndex}`;
      let state = streamingRenderStates.get(key);
      if (!state) {
        state = {
          lastFormattedText: "",
          lastFormattedAt: 0,
          formattedView: false
        };
        streamingRenderStates.set(key, state);
      }
      return state;
    }

    function applyMixedStreamingMessageUpdate(body, update) {
      const state = getStreamingRenderState(update);
      if (!hasFormattedStreamingPayload(update)) {
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
        return;
      }

      if (shouldRenderFormattedStreamingUpdate(update, state)) {
        renderFormattedStreamingUpdate(body, update, state);
        return;
      }

      if (!state.formattedView) {
        replaceMessageBodyText(body, update.text);
      }
    }

    function hasFormattedStreamingPayload(update) {
      return Boolean(update && (update.html || update.markdown));
    }

    function shouldRenderFormattedStreamingUpdate(update, state) {
      const now = Date.now();
      const text = update.text || "";
      const textDelta = Math.abs(text.length - (state.lastFormattedText || "").length);
      if (!state.lastFormattedAt) {
        return text.length >= STREAM_FORMAT_MIN_TEXT_DELTA
          || hasStreamingStructureBoundary(text, "");
      }
      return now - state.lastFormattedAt >= STREAM_FORMAT_MIN_INTERVAL_MS
        || textDelta >= STREAM_FORMAT_MIN_TEXT_DELTA
        || hasStreamingStructureBoundary(text, state.lastFormattedText || "");
    }

    function renderFormattedStreamingUpdate(body, update, state) {
      try {
        if (update.html) {
          replaceMessageBodyHtml(body, update.html, { sanitized: update.htmlSanitized });
        } else if (update.markdown) {
          replaceMessageBodyMarkdown(body, update.text);
        } else {
          replaceMessageBodyText(body, update.text);
          state.formattedView = false;
          return;
        }
        state.lastFormattedText = update.text || "";
        state.lastFormattedAt = Date.now();
        state.formattedView = true;
      } catch (error) {
        console.warn("[CGQA] streaming formatted render failed", error);
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
      }
    }
  }

  function createPanel(callbacks, thread, options = {}) {
    removePanel();

    const panel = createElement("aside", "cgqa-root is-open");
    panel.id = "cgqa-root";
    panel.setAttribute("aria-live", "polite");
    applyPanelStyle(panel);
    const quickAsk = isQuickAskThread(thread);
    panel.classList.toggle("is-quick-ask", quickAsk);
    const inputDisabled = hasGeneratingMessage(thread);
    panel.dataset.cgqaInputDisabled = inputDisabled ? "true" : "false";

    const header = createElement("header", "cgqa-panel-header");
    const titleWrap = createElement("div", "cgqa-panel-title-wrap");
    const title = createElement("h2", "cgqa-panel-title", quickAsk ? `隐藏提问 ${thread.displayIndex}` : `提问 ${thread.displayIndex}`);
    const subtitle = createElement("div", "cgqa-panel-subtitle", quickAsk ? "通过侧栏提问，不污染主对话" : "围绕该内容继续追问");
    const close = createElement("button", "cgqa-icon-button", "×");
    close.type = "button";
    close.title = "关闭";
    close.addEventListener("click", () => callbacks.onClose());
    titleWrap.append(title, subtitle);
    header.append(titleWrap, close);
    bindPanelDrag(panel, header);

    const quoteMap = quickAsk ? null : createQuoteMap(callbacks, thread, {
      expanded: options.quoteMapExpanded,
      onToggle: options.onToggleQuoteMap,
      onOpenThread: options.onOpenThreadFromQuoteMap
    });
    panel.classList.toggle("has-quote-map", Boolean(quoteMap));
    panel.classList.toggle("has-expanded-quote-map", Boolean(quoteMap && options.quoteMapExpanded));
    const quote = quickAsk ? null : createElement("blockquote", "cgqa-quote-preview", thread.quoteText || "");
    const messagesShell = createElement("div", "cgqa-messages-shell");
    const messages = createElement("div", "cgqa-messages");
    const assistantLabel = getAssistantLabel(callbacks, thread);
    const generating = hasGeneratingMessage(thread);
    if (!thread.messages || thread.messages.length === 0) {
      messages.append(createElement("div", "cgqa-empty", quickAsk ? "还没有隐藏提问。" : "还没有围绕这段内容的提问。"));
    } else {
      thread.messages.forEach((message, index) => {
        messages.append(renderMessage(message, assistantLabel, callbacks, thread, index));
      });
    }

    const footer = createElement("footer", "cgqa-panel-footer");
    const inputRow = createElement("div", "cgqa-input-row");
    const input = createElement("textarea", "cgqa-input");
    input.placeholder = quickAsk ? "输入问题..." : "继续追问...";
    input.rows = 1;
    input.disabled = inputDisabled;
    const send = createElement("button", "cgqa-send-button");
    send.type = "button";
    renderSendButtonState(send, inputDisabled);
    send.disabled = true;
    const submitQuestion = () => {
      if (inputDisabled) {
        if (typeof callbacks.onStopGeneration === "function") {
          callbacks.onStopGeneration();
        }
        return;
      }
      if (!canSubmitInput(input, inputDisabled)) {
        updateSendState(input, send, inputDisabled);
        return;
      }
      if (typeof options.onRequestMessageScrollToBottom === "function") {
        options.onRequestMessageScrollToBottom();
      }
      if (callbacks.onBeforeSend) {
        callbacks.onBeforeSend();
      }
      send.disabled = true;
      input.disabled = true;
      callbacks.onSend(input.value);
    };
    send.addEventListener("click", submitQuestion);
    input.addEventListener("input", () => {
      autoResizeInput(input);
      updateSendState(input, send, inputDisabled);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submitQuestion();
      }
    });
    inputRow.append(input, send);

    const actions = createElement("div", "cgqa-panel-actions");
    const deleteThread = createElement("button", "cgqa-text-button", "删除提问");
    deleteThread.type = "button";
    deleteThread.addEventListener("click", () => callbacks.onDeleteThread());
    const replyStyle = createReplyStyleControls(callbacks);
    actions.append(deleteThread, replyStyle.control, replyStyle.editor);
    footer.append(inputRow, actions);

    const scrollStatus = createMessageScrollStatusButton(generating, () => {
      scrollMessagesToBottom(messages);
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, generating);
    });
    messagesShell.append(messages, scrollStatus);
    panel.append(header);
    if (quoteMap) {
      panel.append(quoteMap);
    }
    if (quote) {
      panel.append(quote);
    }
    panel.append(messagesShell, footer);
    bindMessageScroll(messages, options, scrollStatus, generating);
    appendOverlayRoot(panel);
    autoResizeInput(input);
    updateSendState(input, send, inputDisabled);
    updateMessageScrollStatus(messages, scrollStatus, generating);
    return panel;
  }

  function createQuoteMap(callbacks, activeThread, options = {}) {
    const items = normalizeQuoteMapItems(callbacks.getQuoteMapItems && callbacks.getQuoteMapItems());
    if (items.length <= 1) {
      return null;
    }

    const expanded = Boolean(options.expanded);
    const activeItem = getActiveQuoteMapItem(items, activeThread);
    const map = createElement("nav", "cgqa-quote-map");
    map.classList.toggle("is-expanded", expanded);
    map.setAttribute("aria-label", "引用地图");

    const toggle = createElement("button", "cgqa-quote-map-toggle");
    toggle.type = "button";
    toggle.title = expanded ? "收起引用地图" : "展开引用地图";
    toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    toggle.addEventListener("click", () => {
      if (typeof options.onToggle === "function") {
        options.onToggle();
      }
    });

    const heading = createElement("span", "cgqa-quote-map-heading");
    heading.append(
      createElement("span", "cgqa-quote-map-title", "引用地图"),
      createElement("span", "cgqa-quote-map-summary", getQuoteMapSummaryLabel(activeItem))
    );
    toggle.append(
      createSvgIcon("map", "cgqa-svg-icon cgqa-quote-map-icon"),
      heading,
      createElement("span", "cgqa-quote-map-total", `${items.length} 个引用`),
      createSvgIcon("chevronUp", "cgqa-svg-icon cgqa-quote-map-chevron")
    );

    const list = createElement("div", "cgqa-quote-map-list");
    list.hidden = !expanded;
    items.forEach((item) => {
      list.append(createQuoteMapItem(callbacks, activeThread, item, options));
    });

    map.append(toggle, list);
    return map;
  }

  function applyQuoteMapExpandedState(root, expanded) {
    const map = root && root.querySelector(".cgqa-quote-map");
    if (!map) {
      return;
    }
    const toggle = map.querySelector(".cgqa-quote-map-toggle");
    const list = map.querySelector(".cgqa-quote-map-list");
    map.classList.toggle("is-expanded", expanded);
    root.classList.toggle("has-expanded-quote-map", expanded);
    if (toggle) {
      toggle.title = expanded ? "收起引用地图" : "展开引用地图";
      toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
    if (list) {
      list.hidden = !expanded;
    }
    syncPanelToViewport(root);
  }

  function normalizeQuoteMapItems(items) {
    if (!Array.isArray(items)) {
      return [];
    }
    return items
      .filter((item) => item && item.threadId)
      .sort((first, second) => {
        return (Number(first.displayIndex) || 0) - (Number(second.displayIndex) || 0);
      });
  }

  function getActiveQuoteMapItem(items, activeThread) {
    if (activeThread && activeThread.threadId) {
      const activeItem = items.find((item) => item.threadId === activeThread.threadId);
      if (activeItem) {
        return activeItem;
      }
    }
    return items[0] || null;
  }

  function createQuoteMapItem(callbacks, activeThread, item, options = {}) {
    const active = Boolean(activeThread && activeThread.threadId === item.threadId);
    const button = createElement("button", "cgqa-quote-map-item");
    button.type = "button";
    button.dataset.threadId = item.threadId;
    button.classList.toggle("is-active", active);
    button.classList.toggle("is-draft", item.status === "draft");
    button.classList.toggle("is-generating", item.status === "generating");
    if (active) {
      button.setAttribute("aria-current", "true");
    }
    button.setAttribute("aria-label", `打开提问 ${item.displayIndex || ""}`.trim());
    button.title = getQuoteMapFullTitle(item);
    button.addEventListener("click", () => {
      if (active) {
        return;
      }
      if (typeof options.onOpenThread === "function") {
        options.onOpenThread(item.threadId);
      } else if (typeof callbacks.onOpenThread === "function") {
        callbacks.onOpenThread(item.threadId);
      }
    });

    const meta = createElement("span", "cgqa-quote-map-meta");
    meta.append(
      createElement("span", "cgqa-quote-map-index", `提问 ${item.displayIndex || "?"}`),
      createElement("span", "cgqa-quote-map-count", getQuoteMapStatusLabel(item))
    );
    button.append(meta, createElement("span", "cgqa-quote-map-quote", getQuoteMapSnippet(item.quoteText)));
    return button;
  }

  function getQuoteMapSummaryLabel(item) {
    if (!item) {
      return "";
    }
    return `当前：提问 ${item.displayIndex || "?"} · ${getQuoteMapStatusLabel(item)}`;
  }

  function getQuoteMapStatusLabel(item) {
    if (item.status === "generating") {
      return "生成中";
    }
    if (item.status === "draft") {
      return "草稿";
    }
    const count = Number(item.questionCount) || 0;
    return count > 0 ? `${count} 问` : "未提问";
  }

  function getQuoteMapSnippet(text) {
    const value = String(text || "").replace(/\s+/g, " ").trim();
    if (!value) {
      return "无引用文本";
    }
    return value.length > 58 ? `${value.slice(0, 58)}...` : value;
  }

  function getQuoteMapFullTitle(item) {
    const quote = String(item.quoteText || "").replace(/\s+/g, " ").trim();
    return quote ? `提问 ${item.displayIndex || "?"}: ${quote}` : `提问 ${item.displayIndex || "?"}`;
  }

  function getMessageScrollElement(root) {
    return root && root.querySelector(".cgqa-messages");
  }

  function captureMessagesScroll(messages) {
    if (!messages) {
      return null;
    }
    return {
      top: messages.scrollTop,
      nearBottom: isMessageScrollNearBottom(messages)
    };
  }

  function getMessageScrollSnapshot(messages) {
    return captureMessagesScroll(messages);
  }

  function applyMessageScrollState(messages, snapshot, options = {}) {
    if (!messages) {
      return;
    }

    const forceBottom = !options.sameThread || options.reason === "open" || options.reason === "send";
    if (forceBottom || options.shouldAutoScroll || snapshot && snapshot.nearBottom) {
      const freezeAfterSend = options.reason === "send";
      scrollMessagesToBottom(messages, { silent: freezeAfterSend });
      if (freezeAfterSend) {
        setMessageAutoScroll(options, false);
      }
      return;
    }

    if (snapshot) {
      messages.scrollTop = Math.min(snapshot.top, messages.scrollHeight);
    }
  }

  function isMessageScrollNearBottom(messages) {
    if (!messages) {
      return true;
    }
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight <= MESSAGE_SCROLL_BOTTOM_THRESHOLD;
  }

  function scrollMessagesToBottom(messages, options = {}) {
    if (!messages) {
      return;
    }
    if (options.silent) {
      messages.dataset.cgqaProgrammaticScroll = "true";
    }
    messages.scrollTop = messages.scrollHeight;
    if (options.silent) {
      clearProgrammaticScrollReset();
      programmaticScrollResetTimer = window.setTimeout(() => {
        programmaticScrollResetTimer = 0;
        if (messages && messages.dataset) {
          delete messages.dataset.cgqaProgrammaticScroll;
        }
      }, 120);
    }
  }

  function clearProgrammaticScrollReset() {
    if (programmaticScrollResetTimer) {
      clearTimeout(programmaticScrollResetTimer);
      programmaticScrollResetTimer = 0;
    }
  }

  function setMessageAutoScroll(options, enabled) {
    if (options && typeof options.onAutoScrollChange === "function") {
      options.onAutoScrollChange(Boolean(enabled));
    }
  }

  function isMessageScrollAtBottom(messages) {
    return isMessageScrollNearBottom(messages);
  }

  function bindMessageScroll(messages, options = {}, scrollStatus, generating) {
    messages.addEventListener("scroll", () => {
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, generating);
    }, { passive: true });
    messages.addEventListener("wheel", (event) => {
      const deltaY = getWheelDeltaY(event, messages);
      if (!deltaY) {
        return;
      }
      const previousTop = messages.scrollTop;
      const maxTop = Math.max(0, messages.scrollHeight - messages.clientHeight);
      const nextTop = Math.min(Math.max(0, previousTop + deltaY), maxTop);
      if (nextTop === previousTop) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      messages.scrollTop = nextTop;
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, generating);
    }, { passive: false });
  }

  function getWheelDeltaY(event, messages) {
    if (!event) {
      return 0;
    }
    if (event.deltaMode === 2) {
      return event.deltaY * messages.clientHeight;
    }
    if (event.deltaMode === 1) {
      return event.deltaY * 18;
    }
    return event.deltaY;
  }

  function reportMessageScroll(messages, options = {}) {
    if (typeof options.onMessageScroll === "function") {
      options.onMessageScroll(captureMessagesScroll(messages));
    }
  }

  function createMessageScrollStatusButton(generating, onClick) {
    const button = createElement("button", "cgqa-message-scroll-status");
    button.type = "button";
    button.addEventListener("click", onClick);
    renderMessageScrollStatusButton(button, generating);
    return button;
  }

  function updateMessageScrollStatus(messages, button, generating) {
    if (!button || !messages) {
      return;
    }
    button.hidden = !hasHiddenMessageContentBelow(messages);
    renderMessageScrollStatusButton(button, generating);
  }

  function hasHiddenMessageContentBelow(messages) {
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight > MESSAGE_SCROLL_BOTTOM_THRESHOLD;
  }

  function renderMessageScrollStatusButton(button, generating) {
    const state = generating ? "generating" : "ready";
    if (button.dataset.state !== state || !button.firstChild) {
      button.replaceChildren(generating ? createStatusDots() : createSvgIcon("arrowDown", "cgqa-svg-icon cgqa-message-scroll-icon"));
      button.dataset.state = state;
    }
    const label = generating ? "正在生成，点击滚动到底部" : "滚动到底部";
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  function createStatusDots() {
    const dots = createElement("span", "cgqa-scroll-status-dots");
    for (let index = 0; index < 3; index += 1) {
      dots.append(createElement("span", "cgqa-scroll-status-dot"));
    }
    return dots;
  }

  function hasStreamingStructureBoundary(text, previousText) {
    const nextText = String(text || "");
    const oldText = String(previousText || "");
    const addedText = nextText.startsWith(oldText) ? nextText.slice(oldText.length) : nextText;
    const sample = `${oldText.slice(-24)}${addedText}`;
    return /\n\s*\n/.test(sample)
      || /(^|\n)\s*```/.test(sample)
      || /(^|\n)\s{0,3}#{1,6}\s+\S/.test(sample)
      || /(^|\n)\s*([-*+]\s+|\d+[.)]\s+)/.test(sample)
      || /(^|\n)\s*>\s+\S/.test(sample)
      || /(^|\n)\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*($|\n)/.test(sample);
  }

  function getMessageBodyByIndex(messages, messageIndex) {
    if (!messages || !Number.isInteger(messageIndex)) {
      return null;
    }
    const item = messages.querySelector(`.cgqa-message[data-message-index='${messageIndex}']`);
    return item ? item.querySelector(".cgqa-message-body") : null;
  }

  function replaceMessageBodyText(body, text) {
    if (body.classList.contains("is-html") && body.querySelector(".cgqa-message-html")) {
      return;
    }
    let content = body.querySelector(".cgqa-message-stream-text");
    const time = body.querySelector(".cgqa-message-time");
    if (!content) {
      body.classList.remove("is-html");
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      content = createElement("span", "cgqa-message-stream-text");
      body.insertBefore(content, time || null);
    }
    if (content.firstChild && content.firstChild.nodeType === Node.TEXT_NODE) {
      content.firstChild.nodeValue = text;
      return;
    }
    content.textContent = text;
  }

  function replaceMessageBodyHtml(body, html, options = {}) {
    const time = body.querySelector(".cgqa-message-time");
    let htmlBody = body.querySelector(".cgqa-message-html");
    if (!htmlBody) {
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      htmlBody = createElement("div", "cgqa-message-html");
      body.insertBefore(htmlBody, time || null);
    }
    const nextHtml = options.sanitized ? String(html || "") : CGQASanitize.sanitizeMessageHtml(html);
    if (htmlBody.__cgqaHtml === nextHtml) {
      body.classList.add("is-html");
      return;
    }
    htmlBody.__cgqaHtml = nextHtml;
    htmlBody.innerHTML = nextHtml;
    body.classList.add("is-html");
  }

  function replaceMessageBodyMarkdown(body, text) {
    if (
      !globalThis.CGQASanitize
      || typeof CGQASanitize.renderStreamingMarkdown !== "function"
    ) {
      replaceMessageBodyText(body, text);
      return;
    }

    const time = body.querySelector(".cgqa-message-time");
    let htmlBody = body.querySelector(".cgqa-message-html");
    if (!htmlBody) {
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      htmlBody = createElement("div", "cgqa-message-html");
      body.classList.add("is-html");
      body.insertBefore(htmlBody, time || null);
    }
    htmlBody.innerHTML = CGQASanitize.renderStreamingMarkdown(text);
  }

  function normalizeStreamingUpdate(update) {
    if (update && typeof update === "object") {
      return {
        text: String(update.text || ""),
        html: String(update.html || ""),
        markdown: Boolean(update.markdown),
        htmlSanitized: Boolean(update.htmlSanitized)
      };
    }
    return {
      text: String(update || ""),
      html: "",
      markdown: false,
      htmlSanitized: false
    };
  }

  function canSubmitInput(input, inputDisabled) {
    return Boolean(input && !inputDisabled && !input.disabled && input.value.trim());
  }

  function createReplyStyleControls(callbacks) {
    const current = normalizeReplyStyle(callbacks.getReplyStyle && callbacks.getReplyStyle());
    const wrap = createElement("div", "cgqa-reply-style");
    const editor = createReplyStyleInlineEditor(callbacks, wrap);
    const toggle = createElement("button", "cgqa-reply-style-toggle");
    toggle.type = "button";
    toggle.title = "回复风格";
    toggle.setAttribute("aria-haspopup", "menu");
    toggle.setAttribute("aria-expanded", "false");
    const toggleLabel = createElement("span", "cgqa-reply-style-label");
    toggle.append(toggleLabel, createSvgIcon("chevronUp", "cgqa-svg-icon cgqa-reply-style-icon"));

    const menu = createElement("div", "cgqa-reply-style-menu");
    menu.hidden = true;
    menu.setAttribute("role", "menu");

    getReplyStyleOptions().forEach((option) => {
      const item = createElement("button", "cgqa-reply-style-option");
      item.type = "button";
      item.setAttribute("role", "menuitemradio");
      item.dataset.mode = option.mode;
      item.setAttribute("aria-checked", option.mode === current.mode ? "true" : "false");
      item.textContent = option.label;
      item.addEventListener("click", () => {
        const latest = normalizeReplyStyle(callbacks.getReplyStyle && callbacks.getReplyStyle());
        setReplyStyleMenuOpen(wrap, false);
        if (option.mode === "custom") {
          startReplyStyleEditing(editor, latest.customPrompt);
          return;
        }
        applyReplyStyleSelection(callbacks, wrap, {
          mode: option.mode,
          customPrompt: latest.customPrompt
        });
      });
      menu.append(item);
    });

    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      setReplyStyleMenuOpen(wrap, !expanded);
    });
    wrap.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        setReplyStyleMenuOpen(wrap, false);
        toggle.focus();
      }
    });
    wrap.append(toggle, menu);
    updateReplyStyleControl(wrap, current);
    return { control: wrap, editor };
  }

  function createReplyStyleInlineEditor(callbacks, wrap) {
    const editor = createElement("div", "cgqa-reply-style-editor");
    editor.hidden = true;
    const input = createElement("input", "cgqa-reply-style-editor-input");
    input.type = "text";
    input.placeholder = "输入你希望遵循的回复风格...";
    const save = createElement("button", "cgqa-reply-style-editor-save", "↵");
    save.type = "button";
    save.title = "保存回复风格";

    const finish = (saveValue) => finishReplyStyleEditing(callbacks, wrap, editor, saveValue);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
      }
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
    save.addEventListener("mousedown", (event) => event.preventDefault());
    save.addEventListener("click", () => finish(true));
    editor.append(input, save);
    return editor;
  }

  function startReplyStyleEditing(editor, initialValue) {
    const actions = editor.closest(".cgqa-panel-actions");
    const input = editor.querySelector(".cgqa-reply-style-editor-input");
    if (!actions || !input) {
      return;
    }
    actions.classList.add("is-reply-style-editing");
    editor.hidden = false;
    editor.dataset.editing = "true";
    input.value = initialValue || "";
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }

  function finishReplyStyleEditing(callbacks, wrap, editor, saveValue) {
    if (editor.dataset.editing !== "true") {
      return;
    }

    editor.dataset.editing = "false";
    const actions = editor.closest(".cgqa-panel-actions");
    const input = editor.querySelector(".cgqa-reply-style-editor-input");
    const value = input ? input.value.trim() : "";
    if (actions) {
      actions.classList.remove("is-reply-style-editing");
    }
    editor.hidden = true;

    if (!saveValue) {
      updateReplyStyleControl(wrap, callbacks.getReplyStyle && callbacks.getReplyStyle());
      return;
    }

    applyReplyStyleSelection(callbacks, wrap, value ? {
      mode: "custom",
      customPrompt: value
    } : {
      mode: "default",
      customPrompt: ""
    });
  }

  function getReplyStyleOptions() {
    return [
      { mode: "default", label: "默认" },
      { mode: "longer", label: "长一点" },
      { mode: "shorter", label: "短一点" },
      { mode: "custom", label: "自定义" }
    ];
  }

  function normalizeReplyStyle(replyStyle) {
    const modes = new Set(getReplyStyleOptions().map((option) => option.mode));
    const customPrompt = String(replyStyle && replyStyle.customPrompt || "").trim();
    const selectedMode = modes.has(replyStyle && replyStyle.mode) ? replyStyle.mode : "default";
    const mode = selectedMode === "custom" && !customPrompt ? "default" : selectedMode;
    return {
      mode,
      customPrompt
    };
  }

  function getReplyStyleLabel(mode) {
    const option = getReplyStyleOptions().find((item) => item.mode === mode);
    return option ? option.label : "默认";
  }

  function setReplyStyleMenuOpen(wrap, open) {
    const toggle = wrap.querySelector(".cgqa-reply-style-toggle");
    const menu = wrap.querySelector(".cgqa-reply-style-menu");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    menu.hidden = !open;
  }

  function updateReplyStyleControl(wrap, replyStyle) {
    const style = normalizeReplyStyle(replyStyle);
    const label = wrap.querySelector(".cgqa-reply-style-label");
    const displayLabel = getReplyStyleDisplayLabel(style);
    label.textContent = displayLabel;
    label.title = displayLabel;
    wrap.querySelector(".cgqa-reply-style-toggle").title = displayLabel;
    wrap.querySelectorAll(".cgqa-reply-style-option").forEach((option) => {
      option.setAttribute("aria-checked", option.dataset.mode === style.mode ? "true" : "false");
    });
    wrap.classList.toggle("is-custom", style.mode === "custom");
  }

  function getReplyStyleDisplayLabel(style) {
    if (style.mode === "custom" && style.customPrompt) {
      return `自定义：${style.customPrompt}`;
    }
    return getReplyStyleLabel(style.mode);
  }

  function applyReplyStyleSelection(callbacks, wrap, replyStyle) {
    const next = normalizeReplyStyle(replyStyle);
    updateReplyStyleControl(wrap, next);
    Promise.resolve(callbacks.onReplyStyleChange && callbacks.onReplyStyleChange(next))
      .then((saved) => {
        if (saved) {
          updateReplyStyleControl(wrap, saved);
        }
      })
      .catch((error) => console.error("[CGQA] reply style update failed", error));
  }

  function updateSendState(input, send, inputDisabled) {
    if (!send) {
      return;
    }
    renderSendButtonState(send, inputDisabled);
    send.disabled = inputDisabled ? false : !canSubmitInput(input, inputDisabled);
  }

  function renderSendButtonState(send, generating) {
    const state = generating ? "generating" : "ready";
    if (send.dataset.state !== state || !send.firstChild) {
      send.replaceChildren(createSvgIcon(generating ? "square" : "arrowUp", "cgqa-svg-icon cgqa-send-icon"));
      send.dataset.state = state;
    }
    send.classList.toggle("is-generating", generating);
    send.title = generating ? "正在生成" : "发送";
    send.setAttribute("aria-label", send.title);
  }

  function autoResizeInput(input) {
    if (!input) {
      return;
    }
    input.style.height = "auto";
    const nextHeight = Math.min(input.scrollHeight, INPUT_MAX_HEIGHT);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > INPUT_MAX_HEIGHT ? "auto" : "hidden";
  }

  function bindPanelDrag(panel, handle) {
    handle.classList.add("cgqa-panel-drag-handle");
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || isInteractiveDragTarget(event.target)) {
        return;
      }

      const rect = panel.getBoundingClientRect();
      const pointerId = event.pointerId;
      const offsetX = event.clientX - rect.left;
      const offsetY = event.clientY - rect.top;

      panel.classList.add("is-dragging");
      handle.setPointerCapture(pointerId);

      const move = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) {
          return;
        }
        const nextPosition = clampPanelPosition(panel, {
          x: moveEvent.clientX - offsetX,
          y: moveEvent.clientY - offsetY
        });
        panelPosition = nextPosition;
        applyPanelPosition(panel, nextPosition);
      };

      const stop = (stopEvent) => {
        if (stopEvent.pointerId !== pointerId) {
          return;
        }
        panel.classList.remove("is-dragging");
        savePanelPosition(panelPosition);
        if (handle.hasPointerCapture(pointerId)) {
          handle.releasePointerCapture(pointerId);
        }
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
      };

      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
      event.preventDefault();
    });
  }

  function isInteractiveDragTarget(target) {
    return Boolean(target && target.closest && target.closest("button, input, textarea, select, a, [contenteditable='true']"));
  }

  function syncPanelToViewport(panel) {
    const nextPosition = clampPanelPosition(panel, panelPosition || getDefaultPanelPosition(panel));
    panelPosition = nextPosition;
    applyPanelPosition(panel, nextPosition);
  }

  function getDefaultPanelPosition(panel) {
    const size = getPanelSize(panel);
    return {
      x: window.innerWidth - size.width - PANEL_DEFAULT_RIGHT,
      y: PANEL_DEFAULT_TOP
    };
  }

  function getPanelSize(panel) {
    const rect = panel.getBoundingClientRect();
    return {
      width: rect.width || Math.min(408, window.innerWidth - PANEL_MARGIN * 2),
      height: rect.height || Math.min(720, window.innerHeight - PANEL_MARGIN * 2)
    };
  }

  function clampPanelPosition(panel, position) {
    const size = getPanelSize(panel);
    const maxX = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxY = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    return {
      x: clamp(Number(position && position.x), PANEL_MARGIN, maxX),
      y: clamp(Number(position && position.y), PANEL_MARGIN, maxY)
    };
  }

  function clamp(value, min, max) {
    if (!Number.isFinite(value)) {
      return min;
    }
    return Math.min(Math.max(value, min), max);
  }

  function applyPanelPosition(panel, position) {
    panel.style.setProperty("left", `${Math.round(position.x)}px`, "important");
    panel.style.setProperty("top", `${Math.round(position.y)}px`, "important");
    panel.style.setProperty("right", "auto", "important");
  }

  function syncQuickAskDockToViewport(dock) {
    const nextPosition = settleQuickAskDockPosition(dock, quickAskDockPosition || getDefaultQuickAskDockPosition(dock));
    quickAskDockPosition = nextPosition;
    applyQuickAskDockPosition(dock, nextPosition);
  }

  function getDefaultQuickAskDockPosition(dock) {
    const size = getQuickAskDockSize(dock);
    return {
      x: window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH,
      y: Math.round((window.innerHeight - size.height) * QUICK_ASK_DOCK_DEFAULT_TOP_RATIO)
    };
  }

  function getQuickAskDockSize(dock) {
    const rect = dock.getBoundingClientRect();
    return {
      width: rect.width || 50,
      height: rect.height || 50
    };
  }

  function clampQuickAskDockPosition(dock, position) {
    const size = getQuickAskDockSize(dock);
    const minX = QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width;
    const maxX = Math.max(minX, window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH);
    const maxY = Math.max(QUICK_ASK_DOCK_MARGIN, window.innerHeight - size.height - QUICK_ASK_DOCK_MARGIN);
    return {
      x: clamp(Number(position && position.x), minX, maxX),
      y: clamp(Number(position && position.y), QUICK_ASK_DOCK_MARGIN, maxY)
    };
  }

  function settleQuickAskDockPosition(dock, position) {
    const clamped = clampQuickAskDockPosition(dock, position);
    const size = getQuickAskDockSize(dock);
    const leftX = QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width;
    const rightX = Math.max(leftX, window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH);
    const nearLeftEdge = clamped.x <= QUICK_ASK_DOCK_HIDE_THRESHOLD;
    const nearRightEdge = clamped.x + size.width >= window.innerWidth - QUICK_ASK_DOCK_HIDE_THRESHOLD;
    if (!nearLeftEdge && !nearRightEdge) {
      return {
        x: clamped.x,
        y: clamped.y
      };
    }
    return {
      x: nearLeftEdge ? leftX : rightX,
      y: clamped.y
    };
  }

  function applyQuickAskDockPosition(dock, position) {
    const size = getQuickAskDockSize(dock);
    const leftEdge = position.x <= QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width + 1;
    const rightEdge = position.x >= window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH - 1;
    dock.classList.toggle("is-left-edge", leftEdge);
    dock.classList.toggle("is-right-edge", rightEdge);
    dock.style.setProperty("left", `${Math.round(position.x)}px`);
    dock.style.setProperty("top", `${Math.round(position.y)}px`);
    dock.style.setProperty("right", "auto");
  }

  function readPanelPosition() {
    return readStoredPosition(PANEL_POSITION_KEY);
  }

  function readQuickAskDockPosition() {
    return readStoredPosition(QUICK_ASK_DOCK_POSITION_KEY);
  }

  function readStoredPosition(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return parsed;
      }
    } catch (_error) {
      // Ignore invalid saved positions.
    }
    return null;
  }

  function savePanelPosition(position) {
    saveStoredPosition(PANEL_POSITION_KEY, position);
  }

  function saveQuickAskDockPosition(position) {
    saveStoredPosition(QUICK_ASK_DOCK_POSITION_KEY, position);
  }

  function saveStoredPosition(key, position) {
    if (!position) {
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(position));
    } catch (_error) {
      // Position persistence is a convenience; dragging should still work.
    }
  }

  function hasGeneratingMessage(thread) {
    return Boolean(thread && Array.isArray(thread.messages) && thread.messages.some((message) => {
      return message.role === "assistant" && message.status === "generating";
    }));
  }

  function isQuickAskThread(thread) {
    return Boolean(thread && thread.threadType === "quick");
  }

  function getAssistantLabel(callbacks, thread) {
    const value = callbacks.getAssistantLabel && callbacks.getAssistantLabel();
    return String(value || thread && thread.sourceProviderLabel || "AI").trim() || "AI";
  }

  function renderMessage(message, assistantLabel, callbacks, thread, messageIndex) {
    const item = createElement("article", `cgqa-message cgqa-message-${message.role}`);
    item.dataset.messageIndex = String(messageIndex);
    const content = createElement("div", "cgqa-message-content");
    const labelRow = createElement("div", "cgqa-message-label-row");
    const meta = createElement("div", "cgqa-message-meta", message.role === "user" ? "你" : assistantLabel);
    const body = createElement("div", "cgqa-message-body");
    const createdAt = getValidDate(message.createdAt);
    const time = createElement("time", "cgqa-message-time", formatMessageTime(createdAt));
    if (createdAt) {
      time.dateTime = createdAt.toISOString();
    }
    if (message.status === "generating") {
      body.classList.add("is-generating");
    }
    if (message.status === "failed") {
      body.classList.add("is-failed");
    }
    renderMessageBody(body, message);
    labelRow.append(meta);
    body.append(time);
    content.append(labelRow, body);
    if (shouldShowAssistantActions(message, callbacks)) {
      content.append(renderAssistantActions(callbacks, thread, messageIndex, message));
    }
    item.append(content);
    return item;
  }

  function shouldShowAssistantActions(message, callbacks) {
    return shouldShowRefreshButton(message, callbacks) || shouldShowRegenerateButton(message, callbacks);
  }

  function shouldShowRefreshButton(message, callbacks) {
    return Boolean(
      message
      && message.role === "assistant"
      && message.status !== "generating"
      && typeof callbacks.onRefreshAssistantMessage === "function"
    );
  }

  function shouldShowRegenerateButton(message, callbacks) {
    return Boolean(
      message
      && message.role === "assistant"
      && message.status !== "generating"
      && typeof callbacks.onRegenerateAssistantMessage === "function"
    );
  }

  function renderAssistantActions(callbacks, thread, messageIndex, message) {
    const actions = createElement("div", "cgqa-message-actions");
    if (shouldShowRefreshButton(message, callbacks)) {
      actions.append(renderAssistantActionButton({
        className: "cgqa-message-action-button cgqa-message-refresh",
        iconName: "refresh",
        label: "重新获取回复",
        onClick: () => callbacks.onRefreshAssistantMessage(thread.threadId, messageIndex)
      }));
    }
    if (shouldShowRegenerateButton(message, callbacks)) {
      actions.append(renderAssistantActionButton({
        className: "cgqa-message-action-button cgqa-message-regenerate",
        iconName: "sparkles",
        label: "重新生成",
        onClick: () => callbacks.onRegenerateAssistantMessage(thread.threadId, messageIndex)
      }));
    }
    return actions;
  }

  function renderAssistantActionButton(options) {
    const button = createElement("button", options.className);
    button.type = "button";
    button.title = options.label;
    button.setAttribute("aria-label", options.label);
    button.append(createSvgIcon(options.iconName, "cgqa-svg-icon cgqa-message-action-icon"));
    button.addEventListener("click", () => {
      button.disabled = true;
      button.classList.add("is-loading");
      Promise.resolve(options.onClick()).finally(() => {
        button.disabled = false;
        button.classList.remove("is-loading");
      });
    });
    return button;
  }

  function renderMessageBody(body, message) {
    const html = getRenderableMessageHtml(message);
    if (html) {
      const htmlBody = createElement("div", "cgqa-message-html");
      htmlBody.innerHTML = html;
      body.classList.add("is-html");
      body.append(htmlBody);
      return;
    }

    body.append(document.createTextNode(message.content || ""));
  }

  function getRenderableMessageHtml(message) {
    if (
      !message
      || message.role !== "assistant"
      || message.contentFormat !== "html"
      || !message.html
      || !globalThis.CGQASanitize
      || typeof CGQASanitize.sanitizeMessageHtml !== "function"
    ) {
      return "";
    }
    return CGQASanitize.sanitizeMessageHtml(message.html);
  }

  function getValidDate(timestamp) {
    if (!timestamp) {
      return null;
    }
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatMessageTime(date) {
    if (!date) {
      return "";
    }
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function mountQuickAskDock(options = {}) {
    document.querySelectorAll(".cgqa-quick-ask-dock").forEach((node) => node.remove());

    const dock = createElement("div", "cgqa-quick-ask-dock");
    const button = createElement("button", "cgqa-quick-ask-button");
    let suppressClickUntil = 0;
    button.type = "button";
    button.title = "隐藏提问";
    button.setAttribute("aria-label", "隐藏提问");
    button.setAttribute("aria-haspopup", "menu");
    button.append(
      createSvgIcon("panel", "cgqa-svg-icon cgqa-quick-ask-panel-icon"),
      createSvgIcon("sparkles", "cgqa-svg-icon cgqa-quick-ask-spark-icon")
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() < suppressClickUntil) {
        return;
      }
      hideQuickSettingsMenu();
      if (typeof options.onOpen === "function") {
        options.onOpen();
      }
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      toggleQuickSettingsMenu(dock, button, options);
    });
    dock.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleQuickSettingsMenu(dock, button, options);
    });

    dock.append(button);
    appendOverlayRoot(dock);
    syncQuickAskDockToViewport(dock);
    bindQuickAskDockDrag(dock, button, {
      onDragged: () => {
        suppressClickUntil = Date.now() + 250;
      }
    });

    const handleResize = () => syncQuickAskDockToViewport(dock);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      hideQuickSettingsMenu();
      dock.remove();
    };
  }

  function toggleQuickSettingsMenu(dock, button, callbacks) {
    if (quickSettingsMenu) {
      hideQuickSettingsMenu();
      return;
    }
    showQuickSettingsMenu(dock, button, callbacks);
  }

  function showQuickSettingsMenu(dock, button, callbacks) {
    hideQuickSettingsMenu();

    const menu = createElement("div", "cgqa-quick-settings-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "快捷设置");
    renderQuickSettingsMenu(menu, callbacks);
    appendOverlayRoot(menu);
    positionQuickSettingsMenu(menu, dock);
    quickSettingsMenu = menu;
    button.setAttribute("aria-expanded", "true");

    const closeOnPointerDown = (event) => {
      if (
        !quickSettingsMenu
        || quickSettingsMenu.contains(event.target)
        || dock.contains(event.target)
      ) {
        return;
      }
      hideQuickSettingsMenu();
    };
    const closeOnKeydown = (event) => {
      if (event.key === "Escape") {
        hideQuickSettingsMenu();
      }
    };
    const closeOnResize = () => hideQuickSettingsMenu();

    document.addEventListener("pointerdown", closeOnPointerDown, true);
    document.addEventListener("keydown", closeOnKeydown, true);
    window.addEventListener("resize", closeOnResize);
    quickSettingsCleanup = () => {
      document.removeEventListener("pointerdown", closeOnPointerDown, true);
      document.removeEventListener("keydown", closeOnKeydown, true);
      window.removeEventListener("resize", closeOnResize);
      button.removeAttribute("aria-expanded");
    };
  }

  function hideQuickSettingsMenu() {
    if (quickSettingsCleanup) {
      quickSettingsCleanup();
      quickSettingsCleanup = null;
    }
    if (quickSettingsMenu) {
      quickSettingsMenu.remove();
      quickSettingsMenu = null;
    }
  }

  function renderQuickSettingsMenu(menu, callbacks) {
    const settings = getQuickSettings(callbacks);
    menu.replaceChildren(
      createQuickSettingsHeader(),
      createQuickSettingsActionGroup(callbacks),
      createQuickSettingsProviderGroup(callbacks, settings),
      createQuickSettingsCompatibilityGroup(callbacks, settings),
      createQuickSettingsThemeGroup(callbacks, settings)
    );
  }

  function createQuickSettingsHeader() {
    const header = createElement("header", "cgqa-quick-settings-header");
    header.append(
      createSvgIcon("settings", "cgqa-svg-icon cgqa-quick-settings-header-icon"),
      createElement("span", "cgqa-quick-settings-title", "快捷设置")
    );
    return header;
  }

  function createQuickSettingsActionGroup(callbacks) {
    const group = createElement("section", "cgqa-quick-settings-group");
    group.append(
      createQuickSettingsItem(callbacks, {
        icon: "externalLink",
        label: "打开提问管理",
        action: { type: "openManager" },
        closeAfterAction: true
      }),
      createQuickSettingsItem(callbacks, {
        icon: "refresh",
        label: "整理当前页面",
        action: { type: "repairPage" },
        closeAfterAction: true
      })
    );
    return group;
  }

  function createQuickSettingsProviderGroup(callbacks, settings) {
    const provider = settings.provider || {};
    const label = String(provider.label || "当前页面").trim() || "当前页面";
    const group = createQuickSettingsGroup("启用页面");
    group.append(createQuickSettingsItem(callbacks, {
      icon: "power",
      label,
      checked: provider.enabled !== false,
      action: {
        type: "setCurrentProviderEnabled",
        enabled: provider.enabled === false
      }
    }));
    return group;
  }

  function createQuickSettingsCompatibilityGroup(callbacks, settings) {
    const compatibility = settings.compatibility || {};
    const keepVisible = Boolean(compatibility.keepProviderUiVisibleDuringSend);
    const delayedHide = Boolean(compatibility.hideProviderUiAfterCaptureDelay);
    const group = createQuickSettingsGroup("兼容选项");
    group.append(
      createQuickSettingsItem(callbacks, {
        icon: "eye",
        label: "发送时保留原生界面",
        checked: keepVisible,
        action: {
          type: "setCompatibility",
          compatibility: {
            keepProviderUiVisibleDuringSend: !keepVisible,
            hideProviderUiAfterCaptureDelay: !keepVisible ? false : delayedHide
          }
        }
      }),
      createQuickSettingsItem(callbacks, {
        icon: "clock",
        label: "完成后延迟隐藏原生消息",
        checked: delayedHide,
        action: {
          type: "setCompatibility",
          compatibility: {
            keepProviderUiVisibleDuringSend: !delayedHide ? false : keepVisible,
            hideProviderUiAfterCaptureDelay: !delayedHide
          }
        }
      })
    );
    return group;
  }

  function createQuickSettingsThemeGroup(callbacks, settings) {
    const group = createQuickSettingsGroup("主题色");
    const themes = Array.isArray(settings.themes) ? settings.themes : [];
    const list = createElement("div", "cgqa-quick-settings-theme-list");
    themes.forEach((theme) => {
      list.append(createQuickSettingsThemeButton(callbacks, theme, settings.theme));
    });
    group.append(list);
    return group;
  }

  function createQuickSettingsGroup(title) {
    const group = createElement("section", "cgqa-quick-settings-group");
    group.append(createElement("div", "cgqa-quick-settings-group-title", title));
    return group;
  }

  function createQuickSettingsItem(callbacks, options) {
    const button = createElement("button", "cgqa-quick-settings-item");
    const checked = Boolean(options.checked);
    button.type = "button";
    button.setAttribute("role", options.checked === undefined ? "menuitem" : "menuitemcheckbox");
    if (options.checked !== undefined) {
      button.setAttribute("aria-checked", checked ? "true" : "false");
    }
    button.append(
      createSvgIcon(options.icon || "settings", "cgqa-svg-icon cgqa-quick-settings-item-icon"),
      createElement("span", "cgqa-quick-settings-item-label", options.label || ""),
      createQuickSettingsItemStatus(checked, options.checked !== undefined)
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runQuickSettingAction(callbacks, options.action, {
        closeAfterAction: Boolean(options.closeAfterAction)
      });
    });
    return button;
  }

  function createQuickSettingsItemStatus(checked, visible) {
    const status = createElement("span", "cgqa-quick-settings-item-status");
    if (!visible) {
      status.setAttribute("aria-hidden", "true");
      return status;
    }
    status.textContent = checked ? "开" : "关";
    status.classList.toggle("is-on", checked);
    return status;
  }

  function createQuickSettingsThemeButton(callbacks, theme, activeTheme) {
    const button = createElement("button", "cgqa-quick-settings-theme");
    const active = theme.id === activeTheme;
    const swatch = createElement("span", "cgqa-quick-settings-theme-swatch");
    button.type = "button";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", active ? "true" : "false");
    button.classList.toggle("is-active", active);
    button.title = theme.label || "";
    if (theme.color) {
      swatch.style.setProperty("--cgqa-theme-swatch", theme.color);
    }
    button.append(
      swatch,
      createElement("span", "cgqa-quick-settings-theme-label", theme.label || theme.id || "主题"),
      active ? createSvgIcon("check", "cgqa-svg-icon cgqa-quick-settings-theme-check") : createElement("span", "cgqa-quick-settings-theme-check")
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runQuickSettingAction(callbacks, {
        type: "setTheme",
        theme: theme.id
      });
    });
    return button;
  }

  async function runQuickSettingAction(callbacks, action, options = {}) {
    if (!quickSettingsMenu || !callbacks || typeof callbacks.onQuickSettingAction !== "function") {
      return;
    }
    quickSettingsMenu.classList.add("is-busy");
    try {
      await callbacks.onQuickSettingAction(action);
      if (options.closeAfterAction) {
        hideQuickSettingsMenu();
        return;
      }
      if (quickSettingsMenu && quickSettingsMenu.isConnected) {
        renderQuickSettingsMenu(quickSettingsMenu, callbacks);
      }
    } catch (error) {
      console.error("[CGQA] quick setting action failed", error);
      showToast("快捷设置保存失败。");
    } finally {
      if (quickSettingsMenu) {
        quickSettingsMenu.classList.remove("is-busy");
      }
    }
  }

  function getQuickSettings(callbacks) {
    if (!callbacks || typeof callbacks.getQuickSettings !== "function") {
      return {};
    }
    try {
      return callbacks.getQuickSettings() || {};
    } catch (error) {
      console.error("[CGQA] quick settings snapshot failed", error);
      return {};
    }
  }

  function positionQuickSettingsMenu(menu, dock) {
    const margin = 10;
    const dockRect = dock.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const openToLeft = dockRect.left + dockRect.width / 2 > window.innerWidth / 2;
    const preferredLeft = openToLeft ? dockRect.left - menuRect.width - margin : dockRect.right + margin;
    const preferredTop = dockRect.top + dockRect.height / 2 - menuRect.height / 2;
    const left = clamp(preferredLeft, margin, Math.max(margin, window.innerWidth - menuRect.width - margin));
    const top = clamp(preferredTop, margin, Math.max(margin, window.innerHeight - menuRect.height - margin));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function bindQuickAskDockDrag(dock, handle, options = {}) {
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) {
        return;
      }

      const rect = dock.getBoundingClientRect();
      quickAskDockPosition = clampQuickAskDockPosition(dock, {
        x: rect.left,
        y: rect.top
      });
      applyQuickAskDockPosition(dock, quickAskDockPosition);
      const pointerId = event.pointerId;
      const offsetX = event.clientX - quickAskDockPosition.x;
      const offsetY = event.clientY - quickAskDockPosition.y;
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;

      dock.classList.add("is-dragging");
      handle.setPointerCapture(pointerId);

      const move = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) {
          return;
        }
        if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 3) {
          moved = true;
        }
        const nextPosition = clampQuickAskDockPosition(dock, {
          x: moveEvent.clientX - offsetX,
          y: moveEvent.clientY - offsetY
        });
        quickAskDockPosition = nextPosition;
        applyQuickAskDockPosition(dock, nextPosition);
        moveEvent.preventDefault();
      };

      const stop = (stopEvent) => {
        if (stopEvent.pointerId !== pointerId) {
          return;
        }
        dock.classList.remove("is-dragging");
        if (moved) {
          quickAskDockPosition = settleQuickAskDockPosition(dock, quickAskDockPosition);
          applyQuickAskDockPosition(dock, quickAskDockPosition);
          saveQuickAskDockPosition(quickAskDockPosition);
          if (typeof options.onDragged === "function") {
            options.onDragged();
          }
        }
        if (handle.hasPointerCapture(pointerId)) {
          handle.releasePointerCapture(pointerId);
        }
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
      };

      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
    });
  }

  function showSelectionMenu(rect, onAnnotate, options = {}) {
    hideSelectionMenu();
    const button = createSelectionButton(onAnnotate);
    const context = {
      rect,
      onFallback: () => showFloatingSelectionButton(rect, button),
      showToast
    };

    if (typeof options.attachSelectionAction === "function") {
      const cleanup = options.attachSelectionAction(button, context);
      selectionCleanup = typeof cleanup === "function" ? cleanup : null;
      return;
    }

    showFloatingSelectionButton(rect, button);
  }

  function createSelectionButton(onAnnotate) {
    const button = createElement("button", ATTACHED_SELECTION_BUTTON_CLASS);
    button.type = "button";
    const label = createElement("span", "cgqa-selection-label", "提问");
    button.append(createSvgIcon("message", "cgqa-svg-icon cgqa-selection-icon"), label);
    const submit = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (button.dataset.submitted === "true") {
        return;
      }
      button.dataset.submitted = "true";
      onAnnotate();
    };
    button.addEventListener("pointerdown", submit);
    button.addEventListener("click", submit);
    return button;
  }

  function showFloatingSelectionButton(rect, button) {
    const menu = createElement("div", "cgqa-selection-menu cgqa-floating-selection-menu");
    button.classList.add("cgqa-selection-floating-button");
    menu.append(button);
    appendOverlayRoot(menu);

    const position = getFloatingSelectionMenuPosition(rect, menu);
    menu.style.top = `${position.top}px`;
    menu.style.left = `${position.left}px`;
    return menu;
  }

  function getFloatingSelectionMenuPosition(rect, menu) {
    const viewportMargin = 8;
    const sourceRect = rect && Number.isFinite(rect.left) ? rect : {
      left: window.innerWidth / 2,
      right: window.innerWidth / 2,
      top: window.innerHeight / 2,
      bottom: window.innerHeight / 2
    };
    const top = window.scrollY + sourceRect.top - menu.offsetHeight - 8;
    const fallbackTop = window.scrollY + sourceRect.bottom + 8;
    const maxTop = window.scrollY + window.innerHeight - menu.offsetHeight - viewportMargin;
    const maxLeft = window.scrollX + window.innerWidth - menu.offsetWidth - viewportMargin;
    return {
      top: Math.max(viewportMargin, Math.min(top > window.scrollY ? top : fallbackTop, maxTop)),
      left: Math.max(viewportMargin, Math.min(window.scrollX + sourceRect.left, maxLeft))
    };
  }

  function hideSelectionMenu() {
    if (selectionCleanup) {
      selectionCleanup();
      selectionCleanup = null;
    }
    document.querySelectorAll(`.${ATTACHED_SELECTION_BUTTON_CLASS}`).forEach((node) => node.remove());
    document.querySelectorAll(".cgqa-selection-menu").forEach((node) => node.remove());
  }

  function showThreadChoiceMenu(rect, threads, onChoose) {
    hideSelectionMenu();
    const menu = createElement("div", "cgqa-selection-menu cgqa-thread-choice-menu");
    threads.forEach((thread) => {
      const button = createElement("button", "", `提问 ${thread.displayIndex}: ${(thread.quoteText || "").slice(0, 28)}`);
      button.type = "button";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        hideSelectionMenu();
        onChoose(thread.threadId);
      });
      menu.append(button);
    });
    appendOverlayRoot(menu);

    const top = Math.min(window.scrollY + rect.bottom + 8, window.scrollY + window.innerHeight - menu.offsetHeight - 12);
    const left = Math.min(window.scrollX + rect.left, window.scrollX + window.innerWidth - menu.offsetWidth - 12);
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${Math.max(8, left)}px`;
  }

  function showToast(message) {
    let toast = document.querySelector(".cgqa-toast");
    if (!toast) {
      toast = createElement("div", "cgqa-toast");
      appendOverlayRoot(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  globalThis.CGQASidebar = {
    buildSidebar,
    mountQuickAskDock,
    showSelectionMenu,
    showThreadChoiceMenu,
    hideSelectionMenu,
    showToast
  };
})();
