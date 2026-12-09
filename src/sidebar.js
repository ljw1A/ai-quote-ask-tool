(function () {
  "use strict";

  const PANEL_POSITION_KEY = "cgqa:panel-position";
  const QUICK_ASK_DOCK_POSITION_KEY = "cgqa:quick-ask-dock-position";
  const PANEL_MARGIN = 12;
  const PANEL_DEFAULT_RIGHT = 28;
  const PANEL_DEFAULT_TOP = 140;
  const PANEL_DEFAULT_WIDTH = 408;
  const PANEL_DEFAULT_HEIGHT = 720;
  const PANEL_MIN_WIDTH = 320;
  const PANEL_MIN_HEIGHT = 480;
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
  let dockMenu = null;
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
      eye: ["M2 12C6 3 18 3 22 12c-4 9-16 9-20 0z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
      power: ["M12 2v10", "M18.4 6.6a9 9 0 1 1-12.8 0"],
      quote: ["M4 7h6v6H4z", "M10 13c0 4-2 5-5 5", "M14 7h6v6h-6z", "M20 13c0 4-2 5-5 5"],
      refresh: ["M21 12a9 9 0 0 1-15.4 6.4L3 16", "M3 21v-5h5", "M3 12A9 9 0 0 1 18.4 5.6L21 8", "M21 3v5h-5"],
      resize: ["M8 20 20 8", "M14 20l6-6"],
      settings: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M2 14h4", "M10 8h4", "M18 16h4"],
      sparkles: [
        "M12 3l1.6 4.6L18 9.2l-4.4 1.6L12 15l-1.6-4.2L6 9.2l4.4-1.6L12 3z",
        "M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"
      ],
      square: ["M6 6h12v12H6z"],
      message: [
        "M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z",
        "M8 9h8",
        "M8 13h5"
      ],
      list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"]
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
      "z-index: 2147483646 !important",
      "display: flex !important",
      "flex-direction: column !important",
      `width: min(${PANEL_DEFAULT_WIDTH}px, calc(100vw - 24px)) !important`,
      `height: min(${PANEL_DEFAULT_HEIGHT}px, calc(100vh - 24px)) !important`,
      "max-width: calc(100vw - 24px) !important",
      "max-height: calc(100vh - 24px) !important",
      "overflow: hidden !important",
      "visibility: visible !important",
      "opacity: 1 !important",
      "pointer-events: auto !important",
      "color: var(--cgqa-panel-text) !important",
      "background: var(--cgqa-panel-bg) !important",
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
    let autoScrollMessages = true;
    let streamingFrame = 0;
    let pendingStreamingUpdate = null;
    let formattedStreamingTimer = 0;
    let deferredFormattedUpdate = null;
    let streamingRenderStates = new Map();
    let panelSize = null;
    let panelInteractions = null;
    let quoteView = null;
    let quoteState = createQuoteViewState();
    let replySourcePicker = null;

    function render(thread, options = {}) {
      clearPanelInteractions();
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      if (!thread) {
        removePanel();
        root = null;
        input = null;
        activeThreadId = "";
        autoScrollMessages = true;
        panelSize = null;
        quoteState = createQuoteViewState();
        clearProgrammaticScrollReset();
        return;
      }

      const previousMessages = root && root.querySelector(".cgqa-messages");
      const scrollSnapshot = getMessageScrollSnapshot(previousMessages);
      const sameThread = activeThreadId === thread.threadId;
      const reason = options.reason || "update";
      const disclosureStates = new Map();
      if (sameThread && reason !== "open" && previousMessages) {
        previousMessages.querySelectorAll(".cgqa-message").forEach((message) => {
          disclosureStates.set(message.dataset.messageIndex, readDisclosureStates(message));
        });
      }
      if (!sameThread || reason === "open") {
        autoScrollMessages = true;
        panelSize = null;
        quoteState = createQuoteViewState();
      }

      const panelView = createPanel(callbacks, thread, {
        quoteState,
        onQuoteLayoutChange: () => {
          autoScrollMessages = isMessageScrollNearBottom(getMessageScrollElement(root));
          syncCurrentMessageScrollStatus();
        },
        onRequestMessageScrollToBottom: requestMessageScrollToBottom
      });
      root = panelView.root;
      quoteView = panelView.quoteView;
      input = root.querySelector(".cgqa-input");
      activeThreadId = thread.threadId;
      syncPanelToViewport(root, panelSize || getDefaultPanelSize());
      autoResizeInput(input);
      syncQuoteView();
      panelInteractions = bindPanelInteractions(root, (size) => {
        panelSize = size;
        autoResizeInput(input);
        syncQuoteView();
        syncCurrentMessageScrollStatus();
      });
      const messages = root.querySelector(".cgqa-messages");
      messages.querySelectorAll(".cgqa-message").forEach((message) => {
        restoreDisclosureStates(message, disclosureStates.get(message.dataset.messageIndex));
      });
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
      closeReplySourcePicker();
      if (root && root.isConnected) {
        panelInteractions.cancel();
        syncPanelToViewport(root, panelSize || getDefaultPanelSize());
        autoResizeInput(input);
        syncQuoteView();
        syncCurrentMessageScrollStatus();
      }
    }

    function destroy() {
      window.removeEventListener("resize", handleResize);
      clearPanelInteractions();
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      clearProgrammaticScrollReset();
      removePanel();
      root = null;
      input = null;
      activeThreadId = "";
      autoScrollMessages = true;
      panelSize = null;
      quoteState = createQuoteViewState();
    }

    function clearPanelInteractions() {
      closeReplySourcePicker();
      if (quoteView) {
        quoteView.destroy();
        quoteView = null;
      }
      if (panelInteractions) {
        panelInteractions.destroy();
        panelInteractions = null;
      }
    }

    function syncQuoteView() {
      if (quoteView) {
        quoteView.sync();
      }
    }

    function closeReplySourcePicker(restoreFocus = false) {
      const picker = replySourcePicker;
      if (!picker) {
        return;
      }
      replySourcePicker = null;
      document.removeEventListener("pointerdown", picker.onOutsidePointer, true);
      document.removeEventListener("keydown", picker.onEscape, true);
      picker.dialog.remove();
      if (restoreFocus && picker.previousFocus?.isConnected) {
        picker.previousFocus.focus({preventScroll: true});
      }
    }

    function showReplySourcePicker(threadId, sources, onChoose) {
      closeReplySourcePicker();
      if (!root?.isConnected || threadId !== activeThreadId || !sources.length) {
        return false;
      }
      if (quoteView) {
        quoteView.close();
      }
      const panel = root;
      const previousFocus = document.activeElement;
      const dialog = createElement("section", "cgqa-reply-source-picker");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-label", "选择对应的图片");
      const header = createElement("header", "cgqa-reply-source-header");
      header.append(createElement("strong", "", "选择对应的图片"));
      const close = createElement("button", "cgqa-icon-button", "×");
      close.type = "button";
      close.setAttribute("aria-label", "关闭图片选择");
      close.addEventListener("click", () => closeReplySourcePicker(true));
      header.append(close);
      const description = createElement("p", "cgqa-reply-source-description", "主页面提问已不可用，请选中这次生成的图片。");
      const choices = createElement("div", "cgqa-reply-source-choices");
      sources.forEach((source) => {
        const choice = createElement("button", "cgqa-reply-source-choice");
        choice.type = "button";
        const preview = createElement("div", "cgqa-message-html cgqa-reply-source-preview");
        preview.innerHTML = CGQASanitize.sanitizeMessageHtml(source.html || "");
        const image = preview.querySelector("img");
        if (image) {
          image.loading = "eager";
          preview.replaceChildren(image);
        } else {
          preview.textContent = source.text || "图片预览";
        }
        choice.append(preview, createElement("span", "cgqa-reply-source-label", "使用这张图片"));
        choice.addEventListener("click", () => {
          if (replySourcePicker?.dialog !== dialog || root !== panel || activeThreadId !== threadId) {
            return;
          }
          closeReplySourcePicker();
          onChoose(source.key);
        });
        choices.append(choice);
      });
      const onOutsidePointer = (event) => {
        if (!dialog.contains(event.target)) closeReplySourcePicker();
      };
      const onEscape = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeReplySourcePicker(true);
        }
      };
      dialog.append(header, description, choices);
      dialog.style.setProperty("--cgqa-reply-source-top", `${panel.querySelector(".cgqa-panel-header").offsetHeight + 8}px`);
      panel.append(dialog);
      replySourcePicker = {dialog, previousFocus, onOutsidePointer, onEscape};
      document.addEventListener("pointerdown", onOutsidePointer, true);
      document.addEventListener("keydown", onEscape, true);
      choices.querySelector("button").focus({preventScroll: true});
      return true;
    }

    window.addEventListener("resize", handleResize);

    return { render, focusInput, isOpen, updateReplyStyle, updateStreamingMessage, showReplySourcePicker, destroy };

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
      // Images can change message height after the HTML snapshot is rendered.
      // These listeners belong to this message container and leave with it.
      messages.addEventListener("load", () => {
        if (autoScrollMessages) {
          scrollMessagesToBottom(messages);
        }
        syncCurrentMessageScrollStatus();
      }, true);
      messages.addEventListener("toggle", syncCurrentMessageScrollStatus, true);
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
      clearFormattedStreamingUpdate();
    }

    function clearFormattedStreamingUpdate() {
      if (formattedStreamingTimer) {
        clearTimeout(formattedStreamingTimer);
        formattedStreamingTimer = 0;
      }
      deferredFormattedUpdate = null;
    }

    function deferFormattedStreamingUpdate(update, state) {
      deferredFormattedUpdate = update;
      if (formattedStreamingTimer) {
        return;
      }
      const delay = state.lastFormattedAt
        ? Math.max(0, STREAM_FORMAT_MIN_INTERVAL_MS - (Date.now() - state.lastFormattedAt))
        : STREAM_FORMAT_MIN_INTERVAL_MS;
      formattedStreamingTimer = setTimeout(() => {
        formattedStreamingTimer = 0;
        const next = deferredFormattedUpdate;
        deferredFormattedUpdate = null;
        if (next) {
          applyStreamingMessageUpdate({ ...next, forceFormatted: true });
        }
      }, delay);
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
        clearFormattedStreamingUpdate();
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
        return;
      }

      if (update.forceFormatted || shouldRenderFormattedStreamingUpdate(update, state)) {
        clearFormattedStreamingUpdate();
        renderFormattedStreamingUpdate(body, update, state);
        return;
      }

      deferFormattedStreamingUpdate(update, state);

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
        return Boolean(update.html) || text.length >= STREAM_FORMAT_MIN_TEXT_DELTA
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
    const titleRow = createElement("div", "cgqa-panel-title-row");
    const subtitle = createElement("div", "cgqa-panel-subtitle", quickAsk ? "通过侧栏提问，不污染主对话" : "围绕该内容继续追问");
    const close = createElement("button", "cgqa-icon-button", "×");
    close.type = "button";
    close.title = "关闭";
    close.addEventListener("click", () => callbacks.onClose());
    titleRow.append(title);
    titleWrap.append(titleRow, subtitle);
    header.append(titleWrap, close);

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
    panel.append(header, messagesShell, footer);
    const quoteView = quickAsk ? null : createPanelQuoteView(panel, thread, options);
    bindMessageScroll(messages, options, scrollStatus, generating);
    appendOverlayRoot(panel);
    autoResizeInput(input);
    updateSendState(input, send, inputDisabled);
    updateMessageScrollStatus(messages, scrollStatus, generating);
    return { root: panel, quoteView };
  }

  function createQuoteViewState() {
    return { expanded: false, peekOpen: false };
  }

  function createPanelQuoteView(panel, thread, options) {
    const state = options.quoteState;
    const messages = getMessageScrollElement(panel);
    const quote = createElement("blockquote", "cgqa-quote-preview");
    const text = createElement("div", "cgqa-quote-text", thread.quoteText || "");
    const expand = createElement("button", "cgqa-quote-expand");
    expand.type = "button";
    expand.hidden = true;
    text.id = `cgqa-quote-text-${thread.threadId}`;
    expand.setAttribute("aria-controls", text.id);
    quote.append(text, expand);
    messages.prepend(quote);

    const peekToggle = createElement("button", "cgqa-quote-peek-toggle");
    peekToggle.type = "button";
    peekToggle.title = "查看引用原文";
    peekToggle.setAttribute("aria-haspopup", "dialog");
    peekToggle.append(createSvgIcon("quote"), createElement("span", "", "查看引用"));
    panel.querySelector(".cgqa-panel-title-row").append(peekToggle);
    const popover = createElement("section", "cgqa-quote-popover");
    popover.id = `cgqa-quote-popover-${thread.threadId}`;
    popover.hidden = true;
    popover.tabIndex = -1;
    popover.setAttribute("role", "dialog");
    peekToggle.setAttribute("aria-controls", popover.id);
    const popoverHeader = createElement("header", "cgqa-quote-popover-header");
    const popoverTitle = createElement("span", "cgqa-quote-popover-title", "引用原文");
    popoverTitle.id = `${popover.id}-title`;
    popover.setAttribute("aria-labelledby", popoverTitle.id);
    const close = createElement("button", "cgqa-icon-button", "×");
    close.type = "button";
    close.title = "关闭引用预览";
    close.setAttribute("aria-label", close.title);
    const popoverText = createElement("div", "cgqa-quote-popover-text", thread.quoteText || "");
    popoverText.tabIndex = 0;
    popoverText.setAttribute("role", "region");
    popoverText.setAttribute("aria-label", "引用原文内容");
    popoverHeader.append(popoverTitle, close);
    popover.append(popoverHeader, popoverText);
    panel.append(popover);
    let listening = false;

    function sync() {
      quote.classList.toggle("is-expanded", state.expanded);
      expand.textContent = state.expanded ? "收起" : "展开";
      expand.setAttribute("aria-expanded", String(state.expanded));
      const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
      expand.hidden = text.scrollHeight <= lineHeight * 2 + 1;
      setPeekOpen(state.peekOpen);
    }

    function setPeekOpen(open, focus = false) {
      state.peekOpen = Boolean(open);
      popover.hidden = !state.peekOpen;
      peekToggle.setAttribute("aria-expanded", String(state.peekOpen));
      if (state.peekOpen) {
        const header = panel.querySelector(".cgqa-panel-header");
        popover.style.setProperty("--cgqa-quote-popover-top", `${header.offsetTop + header.offsetHeight + 4}px`);
        if (!listening) {
          document.addEventListener("pointerdown", closeOnOutsidePointer, true);
          document.addEventListener("keydown", closeOnEscape, true);
          listening = true;
        }
        if (focus) {
          popoverText.focus({ preventScroll: true });
        }
      } else {
        stopListening();
      }
    }

    function stopListening() {
      if (listening) {
        document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
        document.removeEventListener("keydown", closeOnEscape, true);
        listening = false;
      }
    }

    function closeOnOutsidePointer(event) {
      if (!popover.contains(event.target) && !peekToggle.contains(event.target)) {
        setPeekOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setPeekOpen(false);
        peekToggle.focus({ preventScroll: true });
      }
    }

    function toggleExpanded() {
      const scrollTop = messages.scrollTop;
      state.expanded = !state.expanded;
      sync();
      messages.scrollTop = scrollTop;
      options.onQuoteLayoutChange();
    }

    function togglePeek(event) {
      setPeekOpen(!state.peekOpen, event.detail === 0);
    }

    function closePeek() {
      setPeekOpen(false);
      peekToggle.focus({ preventScroll: true });
    }

    expand.addEventListener("click", toggleExpanded);
    peekToggle.addEventListener("click", togglePeek);
    close.addEventListener("click", closePeek);
    return {
      sync,
      close: closePeek,
      destroy() {
        stopListening();
        expand.removeEventListener("click", toggleExpanded);
        peekToggle.removeEventListener("click", togglePeek);
        close.removeEventListener("click", closePeek);
      }
    };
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
    const disclosureStates = readDisclosureStates(htmlBody);
    htmlBody.innerHTML = nextHtml;
    restoreDisclosureStates(htmlBody, disclosureStates);
    body.classList.add("is-html");
  }

  function readDisclosureStates(root) {
    return [...root.querySelectorAll("details")].map((node) => ({
      summary: node.querySelector(":scope > summary")?.textContent || "",
      open: node.open
    }));
  }

  function restoreDisclosureStates(root, states = []) {
    root.querySelectorAll("details").forEach((node, index) => {
      const previous = states[index];
      if (previous && previous.summary === (node.querySelector(":scope > summary")?.textContent || "")) {
        node.open = previous.open;
      }
    });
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

  function bindPanelInteractions(panel, onResize) {
    const header = panel.querySelector(".cgqa-panel-header");
    header.classList.add("cgqa-panel-drag-handle");
    header.title = "拖动标题栏移动窗口";
    const handles = ["n", "e", "s", "w", "ne", "se", "sw", "nw"].map((direction) => {
      const handle = createElement("div", "cgqa-panel-resize-handle");
      handle.dataset.direction = direction;
      handle.title = "拖动调整窗口大小";
      handle.setAttribute("aria-hidden", "true");
      if (direction === "se") {
        handle.append(createSvgIcon("resize"));
      }
      panel.append(handle);
      return handle;
    });
    let gesture = null;

    function start(event) {
      if (event.button !== 0 || !event.isPrimary || gesture) {
        return;
      }
      const resizeHandle = event.target.closest(".cgqa-panel-resize-handle");
      if (!resizeHandle && (!header.contains(event.target) || isInteractiveDragTarget(event.target))) {
        return;
      }
      const rect = panel.getBoundingClientRect();
      const direction = resizeHandle ? resizeHandle.dataset.direction : "";
      gesture = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        rect,
        direction
      };
      panel.classList.add(direction ? "is-resizing" : "is-dragging");
      if (direction) {
        panel.style.setProperty("--cgqa-panel-resize-cursor", `${direction}-resize`);
      }
      panel.setPointerCapture(event.pointerId);
      event.preventDefault();
      event.stopPropagation();
    }

    function move(event) {
      if (!gesture || event.pointerId !== gesture.pointerId) {
        return;
      }
      const deltaX = event.clientX - gesture.startX;
      const deltaY = event.clientY - gesture.startY;
      if (gesture.direction) {
        const bounds = getResizedPanelBounds(gesture.rect, gesture.direction, deltaX, deltaY);
        applyPanelSize(panel, bounds);
        panelPosition = { x: bounds.x, y: bounds.y };
        applyPanelPosition(panel, panelPosition);
        onResize({ width: bounds.width, height: bounds.height });
      } else {
        const nextPosition = clampPanelPosition(panel, {
          x: gesture.rect.left + deltaX,
          y: gesture.rect.top + deltaY
        });
        panelPosition = nextPosition;
        applyPanelPosition(panel, nextPosition);
      }
      event.preventDefault();
    }

    function stop(event) {
      if (!gesture || (event && event.pointerId !== gesture.pointerId)) {
        return;
      }
      const pointerId = gesture.pointerId;
      gesture = null;
      panel.classList.remove("is-dragging", "is-resizing");
      panel.style.removeProperty("--cgqa-panel-resize-cursor");
      if (panel.hasPointerCapture(pointerId)) {
        panel.releasePointerCapture(pointerId);
      }
      savePanelPosition(panelPosition);
    }

    panel.addEventListener("pointerdown", start);
    panel.addEventListener("pointermove", move);
    panel.addEventListener("pointerup", stop);
    panel.addEventListener("pointercancel", stop);
    panel.addEventListener("lostpointercapture", stop);
    return {
      cancel: () => stop(),
      destroy() {
        stop();
        panel.removeEventListener("pointerdown", start);
        panel.removeEventListener("pointermove", move);
        panel.removeEventListener("pointerup", stop);
        panel.removeEventListener("pointercancel", stop);
        panel.removeEventListener("lostpointercapture", stop);
        handles.forEach((handle) => handle.remove());
      }
    };
  }

  function getPanelSizeLimits() {
    const maxWidth = Math.max(1, window.innerWidth - PANEL_MARGIN * 2);
    const maxHeight = Math.max(1, window.innerHeight - PANEL_MARGIN * 2);
    return {
      minWidth: Math.min(PANEL_MIN_WIDTH, maxWidth),
      minHeight: Math.min(PANEL_MIN_HEIGHT, maxHeight),
      maxWidth,
      maxHeight
    };
  }

  function getDefaultPanelSize() {
    return { width: PANEL_DEFAULT_WIDTH, height: PANEL_DEFAULT_HEIGHT };
  }

  function applyPanelSize(panel, size) {
    const limits = getPanelSizeLimits();
    panel.style.setProperty("width", `${Math.round(clamp(size.width, limits.minWidth, limits.maxWidth))}px`, "important");
    panel.style.setProperty("height", `${Math.round(clamp(size.height, limits.minHeight, limits.maxHeight))}px`, "important");
  }

  function getResizedPanelBounds(rect, direction, deltaX, deltaY) {
    const limits = getPanelSizeLimits();
    let { left, right, top, bottom } = rect;
    if (direction.includes("e")) {
      right = left + clamp(rect.width + deltaX, limits.minWidth, window.innerWidth - PANEL_MARGIN - left);
    }
    if (direction.includes("w")) {
      left = right - clamp(rect.width - deltaX, limits.minWidth, right - PANEL_MARGIN);
    }
    if (direction.includes("s")) {
      bottom = top + clamp(rect.height + deltaY, limits.minHeight, window.innerHeight - PANEL_MARGIN - top);
    }
    if (direction.includes("n")) {
      top = bottom - clamp(rect.height - deltaY, limits.minHeight, bottom - PANEL_MARGIN);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function isInteractiveDragTarget(target) {
    return Boolean(target && target.closest && target.closest("button, input, textarea, select, a, [contenteditable='true']"));
  }

  function syncPanelToViewport(panel, size = getPanelSize(panel)) {
    applyPanelSize(panel, size);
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
      width: rect.width || Math.min(PANEL_DEFAULT_WIDTH, window.innerWidth - PANEL_MARGIN * 2),
      height: rect.height || Math.min(PANEL_DEFAULT_HEIGHT, window.innerHeight - PANEL_MARGIN * 2)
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
    button.title = "当前会话提问（右键打开快捷设置）";
    button.setAttribute("aria-label", "当前会话提问");
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.append(
      createSvgIcon("list", "cgqa-svg-icon cgqa-quick-ask-panel-icon")
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() < suppressClickUntil) {
        return;
      }
      toggleDockMenu("threads", dock, button, options, event.detail === 0);
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      toggleDockMenu("settings", dock, button, options, true);
    });
    dock.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleDockMenu("settings", dock, button, options);
    });

    dock.append(button);
    appendOverlayRoot(dock);
    syncQuickAskDockToViewport(dock);
    const destroyDrag = bindQuickAskDockDrag(dock, button, {
      onDragStart: hideDockMenu,
      onDragged: () => {
        suppressClickUntil = Date.now() + 250;
      }
    });

    const handleResize = () => syncQuickAskDockToViewport(dock);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      destroyDrag();
      hideDockMenu();
      dock.remove();
    };
  }

  function toggleDockMenu(kind, dock, button, callbacks, focusFirst = false) {
    if (dockMenu && dockMenu.kind === kind) {
      hideDockMenu();
      return;
    }
    showDockMenu(kind, dock, button, callbacks, focusFirst);
  }

  function showDockMenu(kind, dock, button, callbacks, focusFirst) {
    hideDockMenu();

    const menu = createElement("div", `cgqa-dock-menu ${kind === "threads" ? "cgqa-thread-list-menu" : "cgqa-quick-settings-menu"}`);
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", kind === "threads" ? "当前会话提问" : "快捷设置");
    menu.tabIndex = -1;
    dockMenu = { kind, root: menu, dock, callbacks, snapshotKey: "", cleanup: null };
    if (kind === "threads") {
      refreshThreadList();
    } else {
      renderQuickSettingsMenu(menu, callbacks);
    }
    appendOverlayRoot(menu);
    positionDockMenu(menu, dock);
    button.setAttribute("aria-expanded", "true");

    const closeOnPointerDown = (event) => {
      if (
        menu.contains(event.target)
        || dock.contains(event.target)
      ) {
        return;
      }
      hideDockMenu();
    };
    const closeOnKeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        hideDockMenu();
        button.focus({ preventScroll: true });
      } else if (menu.contains(event.target)) {
        navigateDockMenu(menu, event);
      }
    };
    const closeOnResize = () => hideDockMenu();

    document.addEventListener("pointerdown", closeOnPointerDown, true);
    document.addEventListener("keydown", closeOnKeydown, true);
    window.addEventListener("resize", closeOnResize);
    dockMenu.cleanup = () => {
      document.removeEventListener("pointerdown", closeOnPointerDown, true);
      document.removeEventListener("keydown", closeOnKeydown, true);
      window.removeEventListener("resize", closeOnResize);
      button.setAttribute("aria-expanded", "false");
    };
    if (focusFirst) {
      (menu.querySelector("button") || menu).focus({ preventScroll: true });
    }
  }

  function hideDockMenu() {
    const current = dockMenu;
    dockMenu = null;
    if (current) {
      if (current.cleanup) {
        current.cleanup();
      }
      current.root.remove();
    }
  }

  function navigateDockMenu(menu, event) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    const buttons = [...menu.querySelectorAll("button:not(:disabled)")];
    if (!buttons.length) {
      return;
    }
    const currentIndex = buttons.indexOf(document.activeElement);
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (currentIndex + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault();
    event.stopPropagation();
    buttons[nextIndex].focus();
  }

  function refreshThreadList() {
    const current = dockMenu;
    if (!current || current.kind !== "threads") {
      return;
    }
    const snapshot = current.callbacks.getThreadList ? current.callbacks.getThreadList() : { items: [] };
    const snapshotKey = JSON.stringify(snapshot);
    if (snapshotKey === current.snapshotKey) {
      return;
    }
    current.snapshotKey = snapshotKey;
    const list = current.root.querySelector(".cgqa-thread-list");
    const scrollTop = list ? list.scrollTop : 0;
    const focusedItem = current.root.contains(document.activeElement) ? document.activeElement.dataset.threadId : "";
    renderThreadListMenu(current.root, current.callbacks, snapshot);
    current.root.querySelector(".cgqa-thread-list").scrollTop = scrollTop;
    if (focusedItem) {
      const nextFocus = [...current.root.querySelectorAll(".cgqa-thread-list-item")]
        .find((item) => item.dataset.threadId === focusedItem);
      (nextFocus || current.root.querySelector("button") || current.root).focus({ preventScroll: true });
    }
    if (current.root.isConnected) {
      positionDockMenu(current.root, current.dock);
    }
  }

  function renderThreadListMenu(menu, callbacks, snapshot) {
    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    const header = createElement("header", "cgqa-thread-list-header");
    const title = createElement("div", "cgqa-thread-list-title");
    title.append(createSvgIcon("list"), createElement("span", "", "当前会话提问"));
    header.append(title, createElement("span", "cgqa-thread-list-count", snapshot.loading ? "加载中" : `${items.length} 个提问`));
    const list = createElement("div", "cgqa-thread-list");
    if (!items.length) {
      list.append(createElement("div", "cgqa-thread-list-empty", snapshot.loading
        ? "正在加载当前会话的提问…"
        : "当前会话还没有提问。划选回复文字即可提问，也可以在右键快捷设置中发起隐藏提问。"));
    }
    items.forEach((item) => {
      const button = createElement("button", "cgqa-thread-list-item");
      const label = `${item.threadType === "quick" ? "隐藏提问" : "提问"} ${item.displayIndex}`;
      const preview = String(item.threadType === "quick" ? item.questionPreview || "尚未输入问题" : item.quoteText || "无引用文本")
        .replace(/\s+/g, " ").trim();
      const active = snapshot.activeThreadId === item.threadId;
      button.type = "button";
      button.dataset.threadId = item.threadId;
      button.setAttribute("role", "menuitem");
      button.setAttribute("aria-label", `打开${label}：${preview}`);
      if (active) {
        button.setAttribute("aria-current", "true");
      }
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-generating", item.status === "generating");
      const meta = createElement("span", "cgqa-thread-list-meta");
      meta.append(createElement("span", "cgqa-thread-list-label", label), createElement("span", "cgqa-thread-list-status", getThreadStatusLabel(item)));
      button.append(meta, createElement("span", "cgqa-thread-list-preview", preview));
      button.title = `${label}：${preview}`;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        hideDockMenu();
        if (typeof callbacks.onOpenThread === "function") {
          callbacks.onOpenThread(item.threadId);
        }
      });
      list.append(button);
    });
    menu.replaceChildren(header, list);
  }

  function getThreadStatusLabel(item) {
    if (item.status === "generating") {
      return "生成中";
    }
    if (item.status === "draft") {
      return "草稿";
    }
    const count = Number(item.questionCount) || 0;
    return count > 0 ? `${count} 问` : "未提问";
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
        icon: "sparkles",
        label: "隐藏提问",
        action: { type: "openQuickAsk" },
        closeAfterAction: true
      }),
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
    const current = dockMenu;
    if (!current || current.kind !== "settings" || current.root.classList.contains("is-busy")
      || !callbacks || typeof callbacks.onQuickSettingAction !== "function") {
      return;
    }
    current.root.classList.add("is-busy");
    try {
      await callbacks.onQuickSettingAction(action);
      if (dockMenu !== current) {
        return;
      }
      if (options.closeAfterAction) {
        hideDockMenu();
        return;
      }
      renderQuickSettingsMenu(current.root, callbacks);
      positionDockMenu(current.root, current.dock);
    } catch (error) {
      console.error("[CGQA] quick setting action failed", error);
      showToast("快捷设置操作失败，请重试。");
    } finally {
      current.root.classList.remove("is-busy");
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

  function positionDockMenu(menu, dock) {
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
    let cancelDrag = null;
    const start = (event) => {
      if (event.button !== 0 || !event.isPrimary || cancelDrag) {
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
          if (typeof options.onDragStart === "function") {
            options.onDragStart();
          }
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
        if (stopEvent && stopEvent.pointerId !== pointerId) {
          return;
        }
        cancelDrag = null;
        dock.classList.remove("is-dragging");
        if (moved) {
          quickAskDockPosition = settleQuickAskDockPosition(dock, quickAskDockPosition);
          applyQuickAskDockPosition(dock, quickAskDockPosition);
          saveQuickAskDockPosition(quickAskDockPosition);
          if (typeof options.onDragged === "function") {
            options.onDragged();
          }
        }
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
        handle.removeEventListener("lostpointercapture", stop);
        if (handle.hasPointerCapture(pointerId)) {
          handle.releasePointerCapture(pointerId);
        }
      };

      cancelDrag = () => stop();
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
      handle.addEventListener("lostpointercapture", stop);
    };
    handle.addEventListener("pointerdown", start);
    return () => {
      if (cancelDrag) {
        cancelDrag();
      }
      handle.removeEventListener("pointerdown", start);
    };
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
    refreshThreadList,
    hideDockMenu,
    showSelectionMenu,
    showThreadChoiceMenu,
    hideSelectionMenu,
    showToast
  };
})();
