(function () {
  "use strict";

  const SIDEPANEL_PORT_NAME = "cgqa-sidepanel";
  const MAX_RECONNECT_ATTEMPTS = 4;
  const KEEPALIVE_INTERVAL_MS = 20000;

  const state = {
    windowId: null,
    tabId: null,
    tabStatus: "connecting",
    snapshot: null,
    viewMode: "auto", // "auto" | "list"
    renderedThreadId: "",
    renderedListKey: "",
    port: null,
    reconnecting: false,
    reconnectAttempts: 0,
    reconnectTimer: 0,
    keepaliveTimer: 0,
    destroyed: false
  };

  const providerBadgeEl = document.getElementById("sp-provider-badge");
  const titleEl = document.getElementById("sp-conversation-title");
  const toggleListBtn = document.getElementById("sp-toggle-list");
  const quickAskBtn = document.getElementById("sp-quick-ask");
  const toggleMainChatBtn = document.getElementById("sp-toggle-main-chat");
  const repairBtn = document.getElementById("sp-repair");
  const modeBannerEl = document.getElementById("sp-mode-banner");
  const enableSidePanelModeBtn = document.getElementById("sp-enable-sidepanel-mode");
  const emptyViewEl = document.getElementById("sp-empty-view");
  const emptyTitleEl = document.getElementById("sp-empty-title");
  const emptyDescEl = document.getElementById("sp-empty-desc");
  const retryConnectBtn = document.getElementById("sp-retry-connect");
  const openManagerBtn = document.getElementById("sp-open-manager");
  const listViewEl = document.getElementById("sp-list-view");
  const listCountEl = document.getElementById("sp-list-count");
  const threadListEl = document.getElementById("sp-thread-list");
  const threadViewEl = document.getElementById("sp-thread-view");
  const threadHostEl = document.getElementById("sp-thread-host");

  const sidebar = CGQASidebar.buildSidebar({
    onClose: () => {
      state.viewMode = "list";
      sendAction({ kind: "closeThread" });
    },
    onSend: (question) => {
      const threadId = state.snapshot && state.snapshot.activeThreadId || "";
      if (!threadId) {
        return false;
      }
      sendAction({
        kind: "sendQuestion",
        threadId,
        question
      });
      return true;
    },
    onStopGeneration: () => {
      const threadId = state.snapshot && state.snapshot.activeThreadId || "";
      if (threadId) {
        sendAction({ kind: "stopGeneration", threadId });
      }
    },
    onRefreshAssistantMessage: (threadId, messageIndex) => {
      sendAction({ kind: "refreshAssistantMessage", threadId, messageIndex });
    },
    onRegenerateAssistantMessage: (threadId, messageIndex) => {
      sendAction({ kind: "regenerateAssistantMessage", threadId, messageIndex });
    },
    onOpenCitation: (threadId, messageIndex, citationInfo = {}) => {
      sendAction({
        kind: "openCitation",
        threadId,
        messageIndex,
        citationIndex: citationInfo.citationIndex,
        label: citationInfo.label
      });
    },
    onOpenInteractiveWidget: (threadId, messageIndex, widgetInfo = {}) => {
      sendAction({
        kind: "openWidget",
        threadId,
        messageIndex,
        widgetIndex: widgetInfo.widgetIndex,
        widgetType: widgetInfo.widgetType
      });
    },
    onInteractWidget: (threadId, messageIndex, widgetInfo = {}, controlAction = {}) => {
      sendAction({
        kind: "interactWidget",
        threadId,
        messageIndex,
        widgetIndex: widgetInfo.widgetIndex,
        widgetType: widgetInfo.widgetType,
        controlAction
      });
    },
    onDeleteThread: () => {
      const threadId = state.snapshot && state.snapshot.activeThreadId || "";
      if (threadId) {
        sendAction({ kind: "deleteThread", threadId });
      }
    },
    getAssistantLabel: () => {
      return state.snapshot && state.snapshot.providerLabel || "AI";
    },
    getReplyStyle: () => {
      return state.snapshot && state.snapshot.replyStyle || { mode: "default", customPrompt: "" };
    },
    onReplyStyleChange: (replyStyle) => {
      if (state.snapshot) {
        state.snapshot = {
          ...state.snapshot,
          replyStyle
        };
      }
      sendAction({ kind: "setReplyStyle", replyStyle });
      return replyStyle;
    }
  }, {
    embedded: true,
    container: threadHostEl
  });

  function sendPortMessage(message) {
    if (!state.port) {
      return false;
    }
    try {
      state.port.postMessage(message);
      return true;
    } catch (_error) {
      return false;
    }
  }

  function sendAction(action) {
    if (!Number.isInteger(state.tabId)) {
      return false;
    }
    return sendPortMessage({
      type: "SIDEPANEL_ACTION",
      tabId: state.tabId,
      action
    });
  }

  function applyColorScheme(scheme) {
    const normalized = String(scheme || "").trim().toLowerCase();
    if (normalized === "dark" || normalized === "light") {
      document.documentElement.dataset.cgqaColorScheme = normalized;
    } else {
      delete document.documentElement.dataset.cgqaColorScheme;
    }
    if (typeof sidebar.setColorScheme === "function") {
      sidebar.setColorScheme(normalized);
    }
  }

  function applyTheme(theme) {
    if (globalThis.CGQATheme && typeof CGQATheme.applyTheme === "function") {
      CGQATheme.applyTheme(theme);
    }
  }

  function resetTabView(tabId, status = "connecting") {
    state.tabId = Number.isInteger(tabId) ? tabId : null;
    state.tabStatus = status;
    state.snapshot = null;
    state.viewMode = "auto";
    state.renderedThreadId = "";
    state.renderedListKey = "";
    sidebar.render(null);
    applyColorScheme("");
    render();
  }

  // The render reason belongs to one incoming snapshot. List toggles and
  // settings updates must not replay an earlier "open" or "send".
  function render(reason = "") {
    const snapshot = state.snapshot;
    if (!snapshot) {
      renderUnavailableState();
      return;
    }

    applyTheme(snapshot.theme);
    applyColorScheme(snapshot.colorScheme);
    modeBannerEl.hidden = snapshot.panelMode !== "floating";

    if (!snapshot.active) {
      renderInactiveProviderState(snapshot);
      return;
    }

    providerBadgeEl.textContent = snapshot.providerLabel || "AI";
    providerBadgeEl.hidden = false;
    titleEl.textContent = snapshot.conversationTitle || "当前会话";
    quickAskBtn.hidden = false;
    renderMainChatToggleButton(Boolean(snapshot.showPluginMainChatMessages), true);
    repairBtn.hidden = false;

    const threads = Array.isArray(snapshot.threads) ? snapshot.threads : [];
    const hasActiveThread = Boolean(snapshot.activeThread && snapshot.activeThreadId);
    const showingList = !hasActiveThread || state.viewMode === "list";

    toggleListBtn.hidden = !hasActiveThread;
    toggleListBtn.textContent = showingList ? "返回当前" : `列表 (${threads.length})`;
    toggleListBtn.classList.toggle("is-active", showingList);

    emptyViewEl.hidden = true;
    listViewEl.hidden = !showingList;
    threadViewEl.hidden = showingList;

    if (showingList) {
      renderThreadList(threads, snapshot.activeThreadId, snapshot.loading);
    }

    if (hasActiveThread) {
      const sendRejected = reason === "send-rejected";
      if (reason || !sidebar.isOpen()) {
        const sameThread = state.renderedThreadId === snapshot.activeThread.threadId;
        sidebar.render(snapshot.activeThread, {
          reason: reason || "update",
          preserveInput: sameThread && (sendRejected || (reason !== "open" && reason !== "send"))
        });
        state.renderedThreadId = snapshot.activeThread.threadId;
        if ((reason === "open" || sendRejected) && !showingList) {
          sidebar.focusInput();
        }
      } else if (typeof sidebar.updateReplyStyle === "function") {
        sidebar.updateReplyStyle(snapshot.replyStyle);
      }
    } else {
      state.renderedThreadId = "";
      sidebar.render(null);
    }
  }

  function renderMainChatToggleButton(showing, visible) {
    if (!toggleMainChatBtn) {
      return;
    }
    toggleMainChatBtn.hidden = !visible;
    toggleMainChatBtn.classList.toggle("is-active", Boolean(showing));
    toggleMainChatBtn.setAttribute("aria-pressed", showing ? "true" : "false");
    const label = showing
      ? "主页面插件提问：已显示（点击隐藏）"
      : "主页面插件提问：已隐藏（点击显示原生内容）";
    toggleMainChatBtn.title = label;
    toggleMainChatBtn.setAttribute("aria-label", label);
    toggleMainChatBtn.innerHTML = showing
      ? [
          '<svg viewBox="0 0 24 24" aria-hidden="true">',
          '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>',
          '<circle cx="12" cy="12" r="3"></circle>',
          '</svg>'
        ].join("")
      : [
          '<svg viewBox="0 0 24 24" aria-hidden="true">',
          '<path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-5.94"></path>',
          '<path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19"></path>',
          '<path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"></path>',
          '<path d="M1 1l22 22"></path>',
          '</svg>'
        ].join("");
  }

  function renderUnavailableState() {
    providerBadgeEl.hidden = true;
    titleEl.textContent = "AI 提问助手";
    toggleListBtn.hidden = true;
    quickAskBtn.hidden = true;
    renderMainChatToggleButton(false, false);
    repairBtn.hidden = true;
    modeBannerEl.hidden = true;
    listViewEl.hidden = true;
    threadViewEl.hidden = true;
    emptyViewEl.hidden = false;
    sidebar.render(null);

    if (state.tabStatus === "connecting") {
      emptyTitleEl.textContent = "正在连接当前标签页…";
      emptyDescEl.textContent = "正在检测当前页面是否为受支持的 AI 对话。";
      retryConnectBtn.hidden = true;
      return;
    }

    if (state.tabStatus === "disconnected") {
      emptyTitleEl.textContent = "与当前页面的连接已断开";
      emptyDescEl.textContent = "页面可能正在刷新或扩展刚刚更新。刷新当前 AI 页面后，点击重新连接即可继续。";
      retryConnectBtn.hidden = false;
      return;
    }

    emptyTitleEl.textContent = "当前标签页暂不支持提问助手";
    emptyDescEl.textContent = "请切换到 ChatGPT、Gemini 或 DeepSeek 的对话标签页；若刚更新插件，请先刷新该页面。";
    retryConnectBtn.hidden = !Number.isInteger(state.tabId);
  }

  function renderInactiveProviderState(snapshot) {
    providerBadgeEl.textContent = snapshot.providerLabel || "AI";
    providerBadgeEl.hidden = !snapshot.providerLabel;
    titleEl.textContent = snapshot.providerLabel ? `${snapshot.providerLabel} · 未进入会话` : "AI 提问助手";
    toggleListBtn.hidden = true;
    quickAskBtn.hidden = true;
    renderMainChatToggleButton(false, false);
    repairBtn.hidden = true;
    listViewEl.hidden = true;
    threadViewEl.hidden = true;
    emptyViewEl.hidden = false;
    retryConnectBtn.hidden = true;
    sidebar.render(null);

    if (snapshot.inactiveReason === "provider-disabled") {
      emptyTitleEl.textContent = `${snapshot.providerLabel || "当前站点"} 已暂停启用`;
      emptyDescEl.textContent = "你可以在浏览器工具栏的插件弹窗中重新开启该站点。";
      return;
    }

    emptyTitleEl.textContent = "请先进入具体对话页面";
    emptyDescEl.textContent = `当前位于 ${snapshot.providerLabel || "AI 站点"} 的非会话路径，打开任意会话后即可在此划选提问或发起隐藏提问。`;
  }

  function renderThreadList(items, activeThreadId, loading) {
    const nextListKey = JSON.stringify({ loading: Boolean(loading), activeThreadId: activeThreadId || "", items });
    if (nextListKey === state.renderedListKey && threadListEl.childElementCount > 0) {
      return;
    }
    state.renderedListKey = nextListKey;
    listCountEl.textContent = loading ? "加载中" : `${items.length} 个提问`;
    threadListEl.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "cgqa-thread-list-empty";
      empty.textContent = loading
        ? "正在加载当前会话的提问…"
        : "当前会话还没有提问。在页面中划选 AI 回复文字点击「提问」，或点击上方「隐藏提问」即可开始。";
      threadListEl.append(empty);
      return;
    }

    items.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cgqa-thread-list-item";
      const label = `${item.threadType === "quick" ? "隐藏提问" : "提问"} ${item.displayIndex}`;
      const preview = String(item.threadType === "quick" ? item.questionPreview || "尚未输入问题" : item.quoteText || "无引用文本")
        .replace(/\s+/g, " ")
        .trim();
      const active = activeThreadId === item.threadId;
      button.dataset.threadId = item.threadId;
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-generating", item.status === "generating");
      button.title = `${label}：${preview}`;

      const meta = document.createElement("span");
      meta.className = "cgqa-thread-list-meta";
      const labelEl = document.createElement("span");
      labelEl.className = "cgqa-thread-list-label";
      labelEl.textContent = label;
      const statusEl = document.createElement("span");
      statusEl.className = "cgqa-thread-list-status";
      statusEl.textContent = getThreadStatusLabel(item);
      meta.append(labelEl, statusEl);

      const previewEl = document.createElement("span");
      previewEl.className = "cgqa-thread-list-preview";
      previewEl.textContent = preview;

      button.append(meta, previewEl);
      button.addEventListener("click", () => {
        state.viewMode = "auto";
        sendAction({ kind: "openThread", threadId: item.threadId });
      });
      threadListEl.append(button);
    });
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

  function handlePortMessage(message) {
    if (state.destroyed || !message || typeof message !== "object") {
      return;
    }
    if (message.type === "SIDEPANEL_PONG") {
      state.reconnectAttempts = 0;
      state.reconnecting = false;
      return;
    }
    if (message.type === "TAB_BINDING") {
      state.reconnectAttempts = 0;
      if (Number.isInteger(message.windowId)) {
        state.windowId = message.windowId;
      }
      const nextTabId = Number.isInteger(message.tabId) ? message.tabId : null;
      if (nextTabId !== null && nextTabId === state.tabId && state.snapshot) {
        // Seamless same-tab reconnect (e.g. after MV3 SW idle restart):
        // keep current thread UI intact until the refreshed snapshot arrives.
        return;
      }
      state.reconnecting = false;
      resetTabView(nextTabId, nextTabId !== null ? "connecting" : "unsupported");
      return;
    }
    if (message.type === "TAB_STATUS") {
      if (message.tabId !== state.tabId) {
        return;
      }
      if (message.status === "connecting" && state.reconnecting && state.snapshot) {
        return;
      }
      state.reconnecting = false;
      state.tabStatus = message.status || "unsupported";
      if (state.tabStatus !== "connecting") {
        state.snapshot = null;
        state.renderedListKey = "";
      }
      render();
      return;
    }
    if (message.type === "CONTENT_EVENT") {
      if (message.tabId !== state.tabId || !message.payload) {
        return;
      }
      state.reconnectAttempts = 0;
      state.reconnecting = false;
      handleContentEvent(message.payload);
    }
  }

  function matchesConversation(payload) {
    return Boolean(state.snapshot && payload
      && payload.providerId === state.snapshot.providerId
      && payload.conversationId === state.snapshot.conversationId);
  }

  function getActiveAssistantMessage(payload) {
    const snapshot = state.snapshot;
    if (!matchesConversation(payload) || !snapshot.active || !snapshot.activeThread
      || payload.threadId !== snapshot.activeThreadId || payload.threadId !== snapshot.activeThread.threadId
      || !Number.isInteger(payload.messageIndex)) {
      return null;
    }
    const message = snapshot.activeThread.messages?.[payload.messageIndex];
    return message && message.role === "assistant" ? message : null;
  }

  function handleContentEvent(payload) {
    if (payload.kind === "stateSnapshot") {
      const nextSnapshot = payload.snapshot || null;
      const prevThreadId = state.snapshot && state.snapshot.activeThreadId || "";
      const nextThreadId = nextSnapshot && nextSnapshot.activeThreadId || "";
      if (nextSnapshot && (nextSnapshot.renderReason === "open" || (nextThreadId && nextThreadId !== prevThreadId))) {
        state.viewMode = "auto";
      }
      state.tabStatus = "connected";
      state.snapshot = nextSnapshot;
      render(nextSnapshot?.renderReason || "update");
      return;
    }
    if (payload.kind === "metadataUpdate") {
      if (matchesConversation(payload.metadata) && payload.metadata.active === state.snapshot.active) {
        Object.assign(state.snapshot, payload.metadata);
        render();
      }
      return;
    }
    if (payload.kind === "streamUpdate") {
      const message = getActiveAssistantMessage(payload);
      if (!message || message.status !== "generating" || message.createdAt !== payload.messageCreatedAt) {
        return;
      }
      const update = payload.update;
      message.content = typeof update === "string" ? update : String(update?.text || "");
      message.html = String(update?.html || "");
      message.contentFormat = message.html ? "html" : "text";
      sidebar.updateStreamingMessage(payload.threadId, payload.messageIndex, update);
      return;
    }
    if (payload.kind === "widgetUpdate") {
      if (getActiveAssistantMessage(payload) && typeof sidebar.updateInteractiveWidget === "function") {
        sidebar.updateInteractiveWidget(payload.threadId, payload.messageIndex, payload.widgetIndex, payload.widgetHtml, {
          sanitized: true,
          playing: Boolean(payload.playing),
          forcedPlayingControl: payload.forcedPlayingControl || null
        });
      }
      return;
    }
    if (payload.kind === "toast" && payload.message) {
      CGQASidebar.showToast(payload.message);
      return;
    }
    if (payload.kind === "replySourcePicker") {
      state.viewMode = "auto";
      render();
      sidebar.showReplySourcePicker(payload.threadId, payload.sources || [], (signature) => {
        sendAction({
          kind: "chooseReplySource",
          threadId: payload.threadId,
          messageIndex: payload.messageIndex,
          signature
        });
      });
      return;
    }
    if (payload.kind === "citationSources") {
      state.viewMode = "auto";
      render();
      sidebar.showCitationSourcesPopover(
        payload.threadId,
        payload.messageIndex,
        payload.citationIndex,
        payload.links || []
      );
    }
  }

  function queryActiveTab() {
    return new Promise((resolve) => {
      if (!chrome.tabs || typeof chrome.tabs.query !== "function") {
        resolve(null);
        return;
      }
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        void (chrome.runtime && chrome.runtime.lastError);
        resolve(Array.isArray(tabs) ? tabs[0] || null : null);
      });
    });
  }

  function clearKeepaliveTimer() {
    if (state.keepaliveTimer) {
      clearInterval(state.keepaliveTimer);
      state.keepaliveTimer = 0;
    }
  }

  function startKeepaliveTimer() {
    clearKeepaliveTimer();
    state.keepaliveTimer = setInterval(() => {
      if (state.destroyed || !state.port) {
        clearKeepaliveTimer();
        return;
      }
      sendPortMessage({ type: "SIDEPANEL_PING" });
    }, KEEPALIVE_INTERVAL_MS);
  }

  async function connectToBackground() {
    clearKeepaliveTimer();
    if (state.destroyed || !chrome.runtime || typeof chrome.runtime.connect !== "function") {
      state.reconnecting = false;
      resetTabView(null, "unsupported");
      return;
    }
    const activeTab = await queryActiveTab();
    if (state.destroyed) {
      return;
    }
    const previousTabId = state.tabId;
    const nextWindowId = activeTab && Number.isInteger(activeTab.windowId) ? activeTab.windowId : state.windowId;
    const nextTabId = activeTab && Number.isInteger(activeTab.id) ? activeTab.id : state.tabId;
    const sameTabAsCurrent = Number.isInteger(nextTabId) && nextTabId === previousTabId;
    if (activeTab) {
      state.windowId = nextWindowId;
      if (!sameTabAsCurrent && state.snapshot) {
        state.reconnecting = false;
        resetTabView(nextTabId, "connecting");
      } else {
        state.tabId = nextTabId;
      }
    }

    let port = null;
    try {
      port = chrome.runtime.connect({ name: SIDEPANEL_PORT_NAME });
    } catch (_error) {
      state.reconnecting = false;
      resetTabView(state.tabId, "disconnected");
      return;
    }

    state.port = port;
    startKeepaliveTimer();

    port.onMessage.addListener((message) => {
      if (state.port !== port) {
        return;
      }
      handlePortMessage(message);
    });

    port.onDisconnect.addListener(() => {
      void (chrome.runtime && chrome.runtime.lastError);
      if (state.port !== port) {
        return;
      }
      state.port = null;
      clearKeepaliveTimer();
      if (state.destroyed) {
        return;
      }
      if (state.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        state.reconnecting = true;
        state.reconnectAttempts += 1;
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = setTimeout(() => {
          state.reconnectTimer = 0;
          connectToBackground();
        }, 250 * state.reconnectAttempts);
        return;
      }
      state.reconnecting = false;
      resetTabView(state.tabId, "disconnected");
    });

    sendPortMessage({
      type: "SIDEPANEL_INIT",
      windowId: state.windowId,
      tabId: state.tabId,
      resumeThreadId: sameTabAsCurrent && state.viewMode !== "list" && state.renderedThreadId ? state.renderedThreadId : ""
    });
  }

  toggleListBtn.addEventListener("click", () => {
    state.viewMode = state.viewMode === "list" ? "auto" : "list";
    render();
  });

  quickAskBtn.addEventListener("click", () => {
    state.viewMode = "auto";
    sendAction({ kind: "openQuickAsk" });
  });

  if (toggleMainChatBtn) {
    toggleMainChatBtn.addEventListener("click", () => {
      const nextShow = !(state.snapshot && state.snapshot.showPluginMainChatMessages);
      if (state.snapshot) {
        state.snapshot = {
          ...state.snapshot,
          showPluginMainChatMessages: nextShow
        };
        renderMainChatToggleButton(nextShow, Boolean(state.snapshot.active));
      }
      sendAction({ kind: "setShowPluginMainChat", show: nextShow });
      CGQASidebar.showToast(nextShow ? "已在主页面显示插件提问内容。" : "已隐藏主页面中的插件提问内容。");
    });
  }

  repairBtn.addEventListener("click", () => {
    sendAction({ kind: "repairPage" });
  });

  enableSidePanelModeBtn.addEventListener("click", async () => {
    try {
      await CGQAStorage.savePanelModeSettings("sidepanel");
      if (state.snapshot) {
        state.snapshot = { ...state.snapshot, panelMode: "sidepanel" };
      }
      sendAction({ kind: "setPanelMode", panelMode: "sidepanel" });
      render();
      CGQASidebar.showToast("已切换为浏览器侧边栏模式。");
    } catch (_error) {
      CGQASidebar.showToast("切换面板模式失败。");
    }
  });

  retryConnectBtn.addEventListener("click", () => {
    if (!state.port) {
      connectToBackground();
      return;
    }
    state.tabStatus = "connecting";
    render();
    sendAction({ kind: "requestSnapshot" });
  });

  openManagerBtn.addEventListener("click", () => {
    if (chrome.tabs && typeof chrome.tabs.create === "function") {
      chrome.tabs.create({ url: chrome.runtime.getURL("manager.html") });
      return;
    }
    if (chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
      chrome.runtime.sendMessage({ type: "CGQA_OPEN_MANAGER" });
    }
  });

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes["cgqa:settings:v1"] || state.destroyed) {
        return;
      }
      CGQAStorage.getSettings().then((settings) => {
        if (state.destroyed) {
          return;
        }
        applyTheme(settings.theme);
        if (state.snapshot) {
          state.snapshot = {
            ...state.snapshot,
            theme: settings.theme,
            panelMode: settings.panelMode,
            showPluginMainChatMessages: Boolean(settings.showPluginMainChatMessages),
            replyStyle: settings.replyStyle
          };
          render();
        }
      }).catch(() => {});
    });
  }

  function teardownSidePanel() {
    if (state.destroyed) {
      return;
    }
    state.destroyed = true;
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = 0;
    clearKeepaliveTimer();
    sidebar.destroy();
    if (state.port) {
      const port = state.port;
      state.port = null;
      try {
        port.postMessage({ type: "SIDEPANEL_CLOSING" });
      } catch (_error) {
        // Ignore postMessage error during unload.
      }
      try {
        port.disconnect();
      } catch (_error) {
        // Ignore disconnect error on unload.
      }
    }
  }

  window.addEventListener("pagehide", teardownSidePanel);
  window.addEventListener("unload", teardownSidePanel);

  CGQAStorage.getSettings().then((settings) => {
    if (!state.destroyed) {
      applyTheme(settings.theme);
    }
  }).catch(() => {});

  render();
  connectToBackground();
})();
