(function () {
  "use strict";

  const CONTENT_VERSION = "0.8.0-highlights-sidepanel";
  const RUNTIME_KEY = "CGQAContentRuntime";
  const SIDEPANEL_BRIDGE_PORT_NAME = "cgqa-sidepanel-bridge";
  const CLICK_DRAG_THRESHOLD_PX = 5;

  const existingRuntime = globalThis[RUNTIME_KEY];
  if (existingRuntime && existingRuntime.version === CONTENT_VERSION) {
    return;
  }
  if (existingRuntime && typeof existingRuntime.destroy === "function") {
    existingRuntime.destroy();
  }

  const state = {
    providerId: "",
    providerLabel: "",
    conversationId: "",
    threads: [],
    activeThreadId: "",
    pendingSelection: null,
    pendingResponse: null,
    pendingCaptureObserver: null,
    pendingCaptureWatchTarget: null,
    restoreTimers: [],
    locationCheckTimers: [],
    recheckProviderSettings: false,
    pendingCaptureTimer: 0,
    pendingCaptureMutationTimer: 0,
    pendingDecorationTimer: 0,
    pendingStableTimer: 0,
    pendingStreamSaveTimer: 0,
    pendingStreamSaveThreadId: "",
    delayedMainChatVisibilityTimer: 0,
    scrollSyncTimer: 0,
    lastScrollSyncAt: 0,
    scrollObserver: null,
    scrollObserverTarget: null,
    scrollObserverTimer: 0,
    active: false,
    creatingThread: false,
    loadingConversation: false,
    reconcileRequested: false,
    submittingPrompt: false,
    deletedMainChatTargets: [],
    deletedThreadIds: new Set(),
    pendingAsyncWidgetUpgrades: new Set(),
    widgetUpgradeTimers: new Map(),
    checkedWidgetUpgradeMessages: new WeakSet(),
    attemptedWidgetControlUpgrades: new WeakSet(),
    widgetMessageTurns: new WeakMap(),
    widgetInteractInFlight: false,
    queuedWidgetInteract: null,
    activeWidgetWarmLease: null,
    activeWidgetStream: null,
    pendingWidgetHtmlCommits: new Map(),
    pendingWidgetSaveTimer: 0,
    pendingWidgetSaveThreadId: "",
    replyStyle: {
      mode: "default",
      customPrompt: ""
    },
    compatibility: {
      keepProviderUiVisibleDuringSend: false,
      hideProviderUiAfterCaptureDelay: false
    },
    panelMode: "floating",
    showPluginMainChatMessages: false,
    theme: "green",
    sidePanelPort: null,
    sidePanelConnected: false,
    sidePanelMetaKey: "",
    sidePanelReconnectTimer: 0,
    sidePanelInitialAttachTimer: 0,
    suspendedSidePanelThreadId: "",
    pointerDownOrigin: null,
    pendingReplySourceAction: null,
    cleanupTasks: [],
    activeCleanupTasks: []
  };

  const RESPONSE_STABLE_DELAY_MS = 2500;
  const RESPONSE_SUBMISSION_TIMEOUT_MS = 15000;
  const PENDING_MUTATION_CAPTURE_DELAY_MS = 50;
  const PENDING_FULL_SCAN_INTERVAL_MS = 1000;
  const PENDING_DECORATION_SYNC_DELAY_MS = 250;
  const RESPONSE_IDLE_TIMEOUT_MS = 120000;
  const DELAYED_MAIN_CHAT_HIDE_MS = 3000;
  const SIDE_PANEL_BRIDGE_RECONNECT_GRACE_MS = 2000;
  const SIDE_PANEL_INITIAL_ATTACH_FALLBACK_MS = 120;
  const STREAM_SAVE_DELAY_MS = 2000;
  const WIDGET_WARM_LEASE_IDLE_MS = 4000;
  const WIDGET_STREAM_FRAME_MIN_MS = 50;
  const WIDGET_STREAM_HEARTBEAT_MS = 140;
  const WIDGET_STREAM_QUIET_POLL_MS = WIDGET_STREAM_HEARTBEAT_MS * 3;
  const WIDGET_STREAM_NATIVE_STALL_MS = 1600;
  const WIDGET_STREAM_STEP_INTERVAL_MS = 700;
  const WIDGET_STREAM_MAX_DURATION_MS = 60000;
  const WIDGET_STREAM_MAX_IDLE_MS = 3600;
  const WIDGET_SAVE_DEBOUNCE_MS = 500;
  const RESTORE_DELAYS_MS = [300, 1200, 3000, 6000, 12000];
  const SCROLL_VISIBILITY_SYNC_DEBOUNCE_MS = 220;
  const SCROLL_VISIBILITY_SYNC_THROTTLE_MS = 240;
  const SCROLL_OBSERVER_IDLE_MS = 650;
  const LOCATION_CHECK_DELAYS_MS = [0, 250, 1000];
  const PROMPT_TOKEN_PREFIX = "CGQA_PROMPT";

  let sidebar = null;
  let provider = null;
  let pendingScrollLock = null;
  let destroyed = false;
  const resolvedAssistantSignatures = new WeakMap();

  function rememberMessageAssistantSignature(message, record) {
    if (!message || !record) {
      return;
    }
    const signature = getAssistantRecordSignature(record);
    if (/^(message|turn):.+/.test(signature)) {
      resolvedAssistantSignatures.set(message, signature);
    }
  }

  function resolveRememberedAssistantRecord(thread, message, options = {}) {
    if (!message) {
      return null;
    }
    const signature = resolvedAssistantSignatures.get(message) || "";
    if (!/^(message|turn):.+/.test(signature)) {
      return null;
    }
    const record = findAssistantRecordBySignature(signature, null, options);
    return record && isUsableAssistantAnswer(record.text, thread) ? record : null;
  }

  function uid(prefix) {
    if (crypto && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  async function init() {
    if (!canRun()) {
      return;
    }
    bindRuntimeMessages();
    bindSidePanelBridge();
    bindNavigationEvents();
    bindSettingsEvents();
    notifyContentReady();
    await reconcileLocation();
  }

  async function activateProvider(nextProvider) {
    await loadRuntimeSettings();
    if (!canRun()) {
      return;
    }
    provider = nextProvider;
    globalThis.CGQAProvider = provider;
    state.active = true;
    pendingScrollLock = CGQAScrollLock.create({
      getTarget: () => provider && provider.getScrollContainer ? provider.getScrollContainer() : null
    });
    syncProviderState();
    sidebar = CGQASidebar.buildSidebar({
      onClose: closeSidebar,
      onBeforeSend: lockPendingScroll,
      onSend: sendQuestion,
      onStopGeneration: stopActiveGeneration,
      onRefreshAssistantMessage: refreshAssistantMessage,
      onRegenerateAssistantMessage: regenerateAssistantMessage,
      onOpenCitation: openAssistantCitation,
      onOpenInteractiveWidget: openAssistantWidget,
      onInteractWidget: interactAssistantWidget,
      onDeleteThread: deleteActiveThread,
      getAssistantLabel: () => state.providerLabel,
      getReplyStyle: () => state.replyStyle,
      onReplyStyleChange: saveReplyStyle
    });
    if (CGQASidebar.mountQuickAskDock) {
      const destroyQuickAskDock = CGQASidebar.mountQuickAskDock({
        getThreadList: getThreadListSnapshot,
        onOpenThread: openThread,
        getQuickSettings: getQuickSettingsSnapshot,
        onQuickSettingAction: handleQuickSettingAction
      });
      state.activeCleanupTasks.push(destroyQuickAskDock);
    }

    await loadThreads();
    if (!canRun()) {
      return;
    }
    bindEvents();
    provider.clearRenderedMarks();
    scheduleRestoreBurst();
    syncPageDecorations();
  }

  function getPageProvider() {
    const providers = Array.isArray(globalThis.CGQAProviders) ? globalThis.CGQAProviders : [];
    return providers.find((item) => {
      return item && typeof item.matchesLocation === "function" && item.matchesLocation(location);
    }) || null;
  }

  function getHostProvider() {
    const providers = Array.isArray(globalThis.CGQAProviders) ? globalThis.CGQAProviders : [];
    return providers.find((item) => {
      return item && typeof item.matchesHost === "function" && item.matchesHost(location);
    }) || null;
  }

  function syncProviderState() {
    state.providerId = provider.id;
    state.providerLabel = provider.label;
    state.conversationId = provider.getConversationId();
  }

  async function loadRuntimeSettings() {
    let settings;
    try {
      settings = await CGQAStorage.getSettings();
    } catch (error) {
      if (!reportRuntimeError("load settings failed", error)) {
        return;
      }
    }
    if (!canRun()) {
      return;
    }
    const previousPanelMode = state.panelMode;
    state.replyStyle = normalizeReplyStyle(settings?.replyStyle);
    state.compatibility = normalizeCompatibilitySettings(settings?.compatibility);
    state.panelMode = normalizePanelMode(settings?.panelMode);
    applyMainChatVisibilitySetting(settings?.showPluginMainChatMessages);
    applyTheme(settings?.theme);
    if (sidebar && typeof sidebar.updateReplyStyle === "function") {
      sidebar.updateReplyStyle(state.replyStyle);
    }
    if (previousPanelMode !== state.panelMode) {
      handlePanelModeChanged(previousPanelMode, state.panelMode);
    }
    pushSidePanelMetadata();
  }

  function applyTheme(theme) {
    state.theme = normalizeTheme(theme);
    if (globalThis.CGQATheme && typeof CGQATheme.applyTheme === "function") {
      CGQATheme.applyTheme(state.theme);
      if (typeof CGQATheme.syncDocumentColorScheme === "function") {
        CGQATheme.syncDocumentColorScheme();
      }
    } else {
      document.documentElement.dataset.cgqaTheme = state.theme;
    }
    if (globalThis.CGQAQuoteHighlights && typeof CGQAQuoteHighlights.syncLayout === "function") {
      CGQAQuoteHighlights.syncLayout();
    }
  }

  async function loadThreads() {
    syncProviderState();
    const storedThreads = await CGQAStorage.listThreads(getConversationRef());
    if (canRun()) {
      state.threads = storedThreads.map(normalizeThread).filter(Boolean);
    }
  }

  function getConversationRef() {
    return {
      providerId: state.providerId,
      providerLabel: state.providerLabel,
      conversationId: state.conversationId
    };
  }

  function normalizeThread(thread) {
    if (!isCurrentThreadShape(thread)) {
      return null;
    }

    return {
      ...thread,
      sourceProviderId: thread.sourceProviderId || state.providerId,
      sourceProviderLabel: thread.sourceProviderLabel || state.providerLabel,
      quoteText: String(thread.quoteText || ""),
      messages: normalizeStoredMessages(thread.messages),
      mainChatItems: getMainChatItems(thread)
    };
  }

  function normalizeStoredMessages(messages) {
    return (Array.isArray(messages) ? messages : []).map((message) => {
      if (!message || typeof message !== "object") {
        return message;
      }
      if (message.role !== "assistant" || message.status !== "generating") {
        return message;
      }

      const hasPartialContent = String(message.content || "").trim() && message.content !== "生成中...";
      return {
        ...message,
        content: hasPartialContent ? message.content : "上次回复在页面刷新或扩展重载后中断。",
        status: "interrupted"
      };
    });
  }

  function isCurrentThreadShape(thread) {
    if (isQuickAskThreadShape(thread)) {
      return true;
    }
    return isQuoteThreadShape(thread);
  }

  function isQuoteThreadShape(thread) {
    return Boolean(
      thread
      && thread.threadId
      && thread.quoteId
      && thread.quoteText !== undefined
      && thread.sourceConversationId
      && Number.isInteger(thread.displayIndex)
      && thread.anchor
      && thread.anchor.threadId === thread.threadId
      && thread.anchor.quoteId === thread.quoteId
      && Number.isInteger(thread.anchor.startOffset)
      && Number.isInteger(thread.anchor.endOffset)
      && typeof thread.anchor.exactText === "string"
    );
  }

  function isQuickAskThreadShape(thread) {
    return Boolean(
      thread
      && thread.threadType === "quick"
      && thread.threadId
      && thread.sourceConversationId
      && Number.isInteger(thread.displayIndex)
    );
  }

  function isQuoteThread(thread) {
    return Boolean(thread && thread.threadType !== "quick" && thread.anchor && thread.quoteId);
  }

  function isQuickAskThread(thread) {
    return Boolean(thread && thread.threadType === "quick");
  }

  function bindEvents() {
    addActiveEvent(document, "pointerdown", handlePointerDown, true);
    addActiveEvent(document, "mouseup", handleMouseUp, true);
    addActiveEvent(document, "keydown", handleKeydown, true);
    addActiveEvent(document, "click", handleQuoteMarkClick, true);
    addActiveEvent(document, "scroll", handleDocumentScroll, { capture: true, passive: true });
    addActiveEvent(document, "visibilitychange", handleVisibilityChange, false);
  }

  function shouldIgnoreScrollTarget(target) {
    if (!target || target === document || target === document.documentElement || target === document.body) {
      return false;
    }
    if (target.nodeType !== Node.ELEMENT_NODE || isPluginUi(target)) {
      return true;
    }
    return Boolean(target.closest("aside, nav, pre, code, [role='dialog'], [role='menu'], [role='listbox'], [role='navigation']"));
  }

  function handleDocumentScroll(event) {
    if (!state.active || !provider || state.loadingConversation || state.submittingPrompt || state.pendingResponse || !canRun()) {
      return;
    }
    if (event && shouldIgnoreScrollTarget(event.target)) {
      return;
    }
    const previousObserver = state.scrollObserver;
    ensureScrollVisibilityObserver(event && event.target);
    scheduleScrollVisibilitySync(Boolean(previousObserver && previousObserver === state.scrollObserver));
  }

  function getScrollObserverTarget(scrollTarget) {
    if (scrollTarget
      && scrollTarget.nodeType === Node.ELEMENT_NODE
      && scrollTarget !== document.documentElement
      && scrollTarget !== document.body
      && scrollTarget.isConnected
      && !shouldIgnoreScrollTarget(scrollTarget)) {
      return scrollTarget;
    }
    const providerScroller = provider && typeof provider.getScrollContainer === "function"
      ? provider.getScrollContainer()
      : null;
    if (providerScroller
      && providerScroller.nodeType === Node.ELEMENT_NODE
      && providerScroller !== document.documentElement
      && providerScroller !== document.body
      && providerScroller.isConnected) {
      return providerScroller;
    }
    const main = document.querySelector("main");
    return main && main.isConnected ? main : null;
  }

  function ensureScrollVisibilityObserver(scrollTarget) {
    if (shouldShowPluginMainChatMessages()) {
      clearScrollObserver();
      return;
    }
    if (typeof MutationObserver !== "function"
      || !provider
      || typeof provider.hideAddedPluginTurns !== "function") {
      return;
    }
    const target = getScrollObserverTarget(scrollTarget);
    if (!target) {
      return;
    }
    if (state.scrollObserver && state.scrollObserverTarget !== target) {
      clearScrollObserver();
    }
    if (!state.scrollObserver) {
      const observer = new MutationObserver(handleScrollMutations);
      observer.observe(target, { childList: true, subtree: true, characterData: true });
      state.scrollObserver = observer;
      state.scrollObserverTarget = target;
    }
    if (state.scrollObserverTimer) {
      clearTimeout(state.scrollObserverTimer);
    }
    state.scrollObserverTimer = setTimeout(clearScrollObserver, SCROLL_OBSERVER_IDLE_MS);
  }

  function handleScrollMutations(mutations) {
    if (!state.active || !provider || state.loadingConversation || state.submittingPrompt
      || state.pendingResponse || shouldKeepProviderUiVisibleDuringSend() || shouldShowPluginMainChatMessages() || !canRun()
      || typeof provider.hideAddedPluginTurns !== "function") {
      return;
    }
    const addedElements = [];
    const seen = new Set();
    for (let i = 0; i < mutations.length; i += 1) {
      const mutation = mutations[i];
      if (!mutation) {
        continue;
      }
      if (mutation.type === "characterData") {
        const parentEl = mutation.target && mutation.target.parentElement;
        if (parentEl && !seen.has(parentEl) && !isPluginUi(parentEl)) {
          seen.add(parentEl);
          addedElements.push(parentEl);
        }
        continue;
      }
      if (!mutation.addedNodes || !mutation.addedNodes.length) {
        continue;
      }
      for (let j = 0; j < mutation.addedNodes.length; j += 1) {
        const added = mutation.addedNodes[j];
        const el = added && added.nodeType === Node.ELEMENT_NODE
          ? added
          : (added && added.nodeType === Node.TEXT_NODE && mutation.target && mutation.target.nodeType === Node.ELEMENT_NODE
            ? mutation.target
            : null);
        if (!el || seen.has(el) || isPluginUi(el)) {
          continue;
        }
        seen.add(el);
        addedElements.push(el);
      }
    }
    if (!addedElements.length) {
      if (provider.scheduleHiddenTrackLayout && mutations.some((mutation) => mutation.removedNodes?.length)) {
        provider.scheduleHiddenTrackLayout();
      }
      return;
    }
    provider.hideAddedPluginTurns(addedElements, getMainChatHideTargets(), {
      includeUntrackedPluginPrompts: true
    });
  }

  function clearScrollObserver() {
    if (state.scrollObserverTimer) {
      clearTimeout(state.scrollObserverTimer);
      state.scrollObserverTimer = 0;
    }
    if (state.scrollObserver) {
      state.scrollObserver.disconnect();
      state.scrollObserver = null;
    }
    state.scrollObserverTarget = null;
  }

  function handleVisibilityChange() {
    if (document.visibilityState !== "visible") {
      return;
    }
    if (!state.active || !provider || state.loadingConversation || state.submittingPrompt || state.pendingResponse || !canRun()) {
      return;
    }
    runScrollVisibilitySync();
  }

  function scheduleScrollVisibilitySync(observingChanges) {
    const now = Date.now();
    if (now - state.lastScrollSyncAt >= SCROLL_VISIBILITY_SYNC_THROTTLE_MS) {
      // A short-lived observer already handles mounts while scrolling.
      // Keep the first and trailing full checks for mutations outside its lifetime.
      runScrollVisibilitySync(observingChanges);
    }
    clearScrollSyncTimer();
    state.scrollSyncTimer = setTimeout(runScrollVisibilitySync, SCROLL_VISIBILITY_SYNC_DEBOUNCE_MS);
  }

  function clearScrollSyncTimer() {
    if (!state.scrollSyncTimer) {
      return;
    }
    clearTimeout(state.scrollSyncTimer);
    state.scrollSyncTimer = 0;
  }

  function resetScrollSyncState() {
    clearScrollSyncTimer();
    clearScrollObserver();
    state.lastScrollSyncAt = 0;
  }

  function runScrollVisibilitySync(observingChanges = false) {
    clearScrollSyncTimer();
    if (!state.active || !provider || state.loadingConversation || state.submittingPrompt || state.pendingResponse || !canRun()) {
      return;
    }
    state.lastScrollSyncAt = Date.now();
    if (!shouldShowPluginMainChatMessages()) {
      if (observingChanges && provider.scheduleHiddenTrackLayout) {
        provider.scheduleHiddenTrackLayout();
      } else {
        syncMainChatVisibility(undefined, { scroll: true });
      }
    }
    if (state.threads.length > 0) {
      restorePersistedMarks();
      if (state.activeThreadId) {
        const activeThread = getThread(state.activeThreadId);
        provider.setActiveMark(isQuoteThread(activeThread) ? state.activeThreadId : "");
      }
    }
  }

  function handlePointerDown(event) {
    if (!event || event.button !== 0 || isPluginUi(event.target)) {
      state.pointerDownOrigin = null;
      return;
    }
    state.pointerDownOrigin = { x: event.clientX, y: event.clientY };
  }

  function bindSettingsEvents() {
    const storageChanges = chrome.storage.onChanged;
    if (!storageChanges) {
      return;
    }

    const handleStorageChange = (changes, areaName) => {
      if (areaName !== "local" || !changes["cgqa:settings:v1"] || !canRun()) {
        return;
      }
      if (state.active || state.sidePanelConnected) {
        loadRuntimeSettings().then(() => {
          if (canRun() && state.active && provider) {
            syncPageDecorations();
          }
        }).catch((error) => {
          reportRuntimeError("apply changed settings failed", error);
        });
      }
      reconcileLocation().catch((error) => {
        reportRuntimeError("reconcile provider setting failed", error);
      });
    };
    storageChanges.addListener(handleStorageChange);
    state.cleanupTasks.push(() => storageChanges.removeListener(handleStorageChange));
  }

  function bindRuntimeMessages() {
    const runtimeMessages = chrome.runtime.onMessage;
    if (!runtimeMessages) {
      return;
    }

    const handleMessage = (message, _sender, sendResponse) => {
      if (!message || message.type !== "CGQA_REPAIR_PAGE" || !canRun()) {
        return false;
      }
      repairCurrentPage().then((result) => {
        if (canRun()) {
          sendResponse(result);
        }
      }).catch((error) => {
        if (!canRun(error)) {
          return;
        }
        sendResponse({
          ok: false,
          message: error && error.message || "整理当前页面失败。"
        });
      });
      return true;
    };
    runtimeMessages.addListener(handleMessage);
    state.cleanupTasks.push(() => runtimeMessages.removeListener(handleMessage));
  }

  function notifyContentReady() {
    if (!chrome.runtime || typeof chrome.runtime.sendMessage !== "function") {
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: "CGQA_CONTENT_READY" }, () => {
        void (globalThis.chrome && chrome.runtime && chrome.runtime.lastError);
      });
    } catch (_error) {
      // Ignore if background is unavailable.
    }
  }

  function bindSidePanelBridge() {
    const runtimeConnect = chrome.runtime && chrome.runtime.onConnect;
    if (!runtimeConnect || typeof runtimeConnect.addListener !== "function") {
      return;
    }

    const handleConnect = (port) => {
      if (!port || port.name !== SIDEPANEL_BRIDGE_PORT_NAME || !canRun()) {
        return;
      }
      attachSidePanelPort(port);
    };
    runtimeConnect.addListener(handleConnect);
    state.cleanupTasks.push(() => runtimeConnect.removeListener(handleConnect));
  }

  function clearSidePanelReconnectTimer() {
    if (state.sidePanelReconnectTimer) {
      clearTimeout(state.sidePanelReconnectTimer);
      state.sidePanelReconnectTimer = 0;
    }
  }

  function clearSidePanelInitialAttachTimer() {
    if (state.sidePanelInitialAttachTimer) {
      clearTimeout(state.sidePanelInitialAttachTimer);
      state.sidePanelInitialAttachTimer = 0;
    }
  }

  function attachSidePanelPort(port) {
    const wasBridgeReconnecting = Boolean(state.sidePanelReconnectTimer);
    clearSidePanelReconnectTimer();
    clearSidePanelInitialAttachTimer();
    if (state.sidePanelPort && state.sidePanelPort !== port) {
      const previous = state.sidePanelPort;
      state.sidePanelPort = null;
      state.sidePanelConnected = false;
      try {
        previous.disconnect();
      } catch (_error) {
        // Ignore previous port disconnect error.
      }
    }

    state.sidePanelPort = port;
    state.sidePanelConnected = true;
    state.sidePanelMetaKey = "";
    let detachHandled = false;
    let initialAttachHandled = false;

    const completeInitialAttach = (resumeThreadId = "") => {
      if (initialAttachHandled || state.sidePanelPort !== port || !canRun()) {
        return;
      }
      initialAttachHandled = true;
      clearSidePanelInitialAttachTimer();

      const candidateId = state.active && !state.activeThreadId
        ? (state.suspendedSidePanelThreadId || resumeThreadId || "")
        : "";
      if (candidateId && getThread(candidateId)) {
        const isResumeAfterReconnect = Boolean(resumeThreadId && candidateId === resumeThreadId);
        state.suspendedSidePanelThreadId = "";
        openThread(candidateId, {
          source: "sidepanel",
          renderReason: isResumeAfterReconnect ? "sync" : "open"
        });
        return;
      }

      state.suspendedSidePanelThreadId = "";
      const initialReason = state.active && state.activeThreadId && !wasBridgeReconnecting
        ? "open"
        : "sync";
      pushSidePanelSnapshot(initialReason);
      if (!state.active) {
        loadRuntimeSettings().catch((error) => {
          reportRuntimeError("load inactive settings for sidepanel failed", error);
        });
      }
    };

    const finalizeDetach = (reason) => {
      if (detachHandled) {
        return;
      }
      detachHandled = true;
      initialAttachHandled = true;
      clearSidePanelInitialAttachTimer();
      if (state.sidePanelPort === port) {
        state.sidePanelPort = null;
        state.sidePanelConnected = false;
      }
      handleSidePanelDetached(reason || "panel-closed");
    };

    port.onMessage.addListener((message) => {
      if (state.sidePanelPort !== port || !canRun() || !message || typeof message !== "object") {
        return;
      }
      if (message.type === "SIDEPANEL_ATTACH") {
        const resumeId = typeof message.resumeThreadId === "string" ? message.resumeThreadId : "";
        if (!initialAttachHandled) {
          completeInitialAttach(resumeId);
        } else if (state.active && !state.activeThreadId && resumeId && getThread(resumeId)) {
          state.suspendedSidePanelThreadId = "";
          openThread(resumeId, { source: "sidepanel", renderReason: "sync" });
        }
        return;
      }
      if (message.type === "SIDEPANEL_DETACH") {
        finalizeDetach(message.reason || "panel-closed");
        return;
      }
      if (message.type === "SIDEPANEL_ACTION") {
        handleSidePanelAction(message.action).catch((error) => {
          reportRuntimeError("sidepanel action failed", error);
        });
      }
    });

    port.onDisconnect.addListener(() => {
      // Abrupt port disconnect without an explicit SIDEPANEL_DETACH typically
      // occurs when the MV3 service worker idles out and restarts.
      finalizeDetach("bridge-disconnected");
    });

    state.sidePanelInitialAttachTimer = setTimeout(() => {
      state.sidePanelInitialAttachTimer = 0;
      completeInitialAttach("");
    }, SIDE_PANEL_INITIAL_ATTACH_FALLBACK_MS);
  }

  function handleSidePanelDetached(reason) {
    if (destroyed) {
      return;
    }
    state.pendingReplySourceAction = null;
    if (sidebar && typeof sidebar.isOpen === "function" && sidebar.isOpen()) {
      return;
    }
    if (!state.active) {
      return;
    }
    if (reason === "bridge-disconnected") {
      // Wait briefly for sidepanel auto-reconnect after an MV3 SW restart
      // before treating the disconnect as a real sidepanel close.
      clearSidePanelReconnectTimer();
      state.sidePanelReconnectTimer = setTimeout(() => {
        state.sidePanelReconnectTimer = 0;
        if (destroyed || state.sidePanelConnected) {
          return;
        }
        handleSidePanelDetached("panel-closed");
      }, SIDE_PANEL_BRIDGE_RECONNECT_GRACE_MS);
      return;
    }
    clearSidePanelReconnectTimer();
    if (reason === "tab-switch" || reason === "rebind") {
      const activeThread = getThread(state.activeThreadId);
      state.suspendedSidePanelThreadId = activeThread && hasThreadStarted(activeThread)
        ? activeThread.threadId
        : "";
    } else {
      state.suspendedSidePanelThreadId = "";
    }
    if (state.activeThreadId) {
      closeSidebar();
    } else {
      syncPanelDecorations();
      unlockPanelScrollIfIdle();
    }
  }

  function postSidePanelEvent(payload) {
    if (!state.sidePanelConnected || !state.sidePanelPort) {
      return false;
    }
    try {
      state.sidePanelPort.postMessage(payload);
      return true;
    } catch (_error) {
      return false;
    }
  }

  function detectDocumentColorScheme() {
    if (globalThis.CGQATheme && typeof CGQATheme.detectHostColorScheme === "function") {
      return CGQATheme.detectHostColorScheme();
    }
    return "";
  }

  function buildSidePanelMetadata() {
    const pageProvider = getPageProvider();
    const hostProvider = pageProvider || getHostProvider();
    const active = Boolean(state.active && provider);
    const conversationMeta = active && provider ? getConversationMeta() : null;
    const inactiveReason = active
      ? ""
      : (pageProvider ? "provider-disabled" : "unsupported-route");

    return {
      active,
      inactiveReason,
      providerId: active ? state.providerId : (hostProvider ? hostProvider.id : ""),
      providerLabel: active ? state.providerLabel : (hostProvider ? hostProvider.label : ""),
      conversationId: active ? state.conversationId : "",
      conversationTitle: conversationMeta && conversationMeta.title || "",
      theme: state.theme,
      colorScheme: detectDocumentColorScheme(),
      panelMode: state.panelMode,
      showPluginMainChatMessages: Boolean(state.showPluginMainChatMessages),
      replyStyle: normalizeReplyStyle(state.replyStyle)
    };
  }

  function pushSidePanelMetadata() {
    if (!state.sidePanelConnected || !state.sidePanelMetaKey || state.loadingConversation) {
      return;
    }
    const metadata = buildSidePanelMetadata();
    const key = JSON.stringify(metadata);
    if (key !== state.sidePanelMetaKey && postSidePanelEvent({ kind: "metadataUpdate", metadata })) {
      state.sidePanelMetaKey = key;
    }
  }

  function buildSidePanelSnapshot(renderReason = "update") {
    commitPendingWidgetHtmlChanges();
    const metadata = buildSidePanelMetadata();
    const active = metadata.active;
    const activeThread = active && state.activeThreadId ? getThread(state.activeThreadId) : null;
    state.sidePanelMetaKey = JSON.stringify(metadata);
    return {
      ...metadata,
      loading: state.loadingConversation,
      activeThreadId: active ? state.activeThreadId : "",
      activeThread: activeThread ? cloneThreadForBridge(activeThread) : null,
      threads: active && !state.loadingConversation ? getConversationThreadItems() : [],
      renderReason
    };
  }

  function cloneThreadForBridge(thread) {
    return {
      threadId: thread.threadId,
      threadType: thread.threadType || "quote",
      quoteId: thread.quoteId || "",
      quoteText: thread.quoteText || "",
      sourceProviderId: thread.sourceProviderId || state.providerId,
      sourceProviderLabel: thread.sourceProviderLabel || state.providerLabel,
      sourceConversationId: thread.sourceConversationId || state.conversationId,
      displayIndex: thread.displayIndex,
      messages: Array.isArray(thread.messages) ? thread.messages.map((msg) => ({ ...msg })) : []
    };
  }

  function pushSidePanelSnapshot(renderReason = "update") {
    if (!state.sidePanelConnected) {
      return;
    }
    postSidePanelEvent({
      kind: "stateSnapshot",
      snapshot: buildSidePanelSnapshot(renderReason)
    });
  }

  function isSidePanelPreferred() {
    return state.panelMode === "sidepanel";
  }

  function isRenderedInSidePanel() {
    return Boolean(state.sidePanelConnected && (!sidebar || !sidebar.isOpen()));
  }

  function notifyUser(message) {
    if (!message) {
      return;
    }
    if (state.sidePanelConnected) {
      postSidePanelEvent({ kind: "toast", message });
    }
    if (!state.sidePanelConnected || (sidebar && typeof sidebar.isOpen === "function" && sidebar.isOpen())) {
      CGQASidebar.showToast(message);
    }
  }

  function requestOpenSidePanel(fallbackThreadId = "") {
    if (!chrome.runtime || typeof chrome.runtime.sendMessage !== "function") {
      handleSidePanelOpenFailed(fallbackThreadId);
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: "CGQA_OPEN_SIDEPANEL" }, (response) => {
        const error = globalThis.chrome && chrome.runtime && chrome.runtime.lastError;
        if (!canRun()) {
          return;
        }
        if (error || !response || response.ok === false) {
          handleSidePanelOpenFailed(fallbackThreadId);
        }
      });
    } catch (_error) {
      handleSidePanelOpenFailed(fallbackThreadId);
    }
  }

  function handleSidePanelOpenFailed(fallbackThreadId) {
    if (!canRun() || state.sidePanelConnected) {
      return;
    }
    const targetId = fallbackThreadId || state.activeThreadId;
    const thread = targetId ? getThread(targetId) : null;
    if (thread && state.activeThreadId === thread.threadId && sidebar && !sidebar.isOpen()) {
      sidebar.render(thread, { reason: "open" });
      sidebar.focusInput();
      CGQASidebar.showToast("无法自动打开浏览器侧边栏，已临时使用页内悬浮窗。");
      return;
    }
    CGQASidebar.showToast("无法自动打开浏览器侧边栏，请点击浏览器侧边栏图标手动打开。");
  }

  function handlePanelModeChanged(_previousMode, nextMode) {
    if (!state.active || !sidebar) {
      return;
    }
    if (nextMode === "sidepanel") {
      if (sidebar.isOpen()) {
        sidebar.render(null);
      }
      return;
    }
    if (nextMode === "floating" && state.activeThreadId && !sidebar.isOpen()) {
      const thread = getThread(state.activeThreadId);
      if (thread) {
        sidebar.render(thread, { reason: "open" });
        sidebar.focusInput();
      }
    }
  }

  async function handleSidePanelAction(action) {
    if (!action || typeof action !== "object" || !canRun()) {
      return;
    }
    if (action.kind === "requestSnapshot") {
      pushSidePanelSnapshot("sync");
      return;
    }
    if (action.kind === "setPanelMode") {
      await savePanelModeSetting(action.panelMode);
      return;
    }
    if (action.kind === "setShowPluginMainChat") {
      await saveShowPluginMainChatSetting(action.show);
      return;
    }
    if (!state.active || !provider) {
      pushSidePanelSnapshot("sync");
      return;
    }

    if (action.kind === "openThread") {
      openThread(action.threadId, { source: "sidepanel" });
      return;
    }
    if (action.kind === "closeThread") {
      closeSidebar();
      return;
    }
    if (action.kind === "openQuickAsk") {
      openQuickAskThread({ source: "sidepanel" });
      return;
    }
    if (action.kind === "sendQuestion") {
      if (action.threadId && action.threadId !== state.activeThreadId) {
        openThread(action.threadId, { source: "sidepanel" });
      }
      const accepted = await sendQuestion(action.question);
      if (accepted === false) {
        pushSidePanelSnapshot("send-rejected");
      }
      return;
    }
    if (action.kind === "stopGeneration") {
      await stopActiveGeneration();
      return;
    }
    if (action.kind === "refreshAssistantMessage") {
      await refreshAssistantMessage(action.threadId, action.messageIndex);
      return;
    }
    if (action.kind === "regenerateAssistantMessage") {
      await regenerateAssistantMessage(action.threadId, action.messageIndex);
      return;
    }
    if (action.kind === "openCitation") {
      await openAssistantCitation(
        action.threadId,
        action.messageIndex,
        {
          citationIndex: action.citationIndex,
          label: action.label
        },
        { source: "sidepanel" }
      );
      return;
    }
    if (action.kind === "openWidget") {
      await openAssistantWidget(
        action.threadId,
        action.messageIndex,
        {
          widgetIndex: action.widgetIndex,
          widgetType: action.widgetType
        }
      );
      return;
    }
    if (action.kind === "interactWidget") {
      await interactAssistantWidget(
        action.threadId,
        action.messageIndex,
        {
          widgetIndex: action.widgetIndex,
          widgetType: action.widgetType
        },
        action.controlAction || {},
        { source: "sidepanel" }
      );
      return;
    }
    if (action.kind === "chooseReplySource") {
      await handleChooseSidePanelReplySource(action.threadId, action.messageIndex, action.signature);
      return;
    }
    if (action.kind === "deleteThread") {
      if (action.threadId && action.threadId === state.activeThreadId) {
        await deleteActiveThread();
      }
      return;
    }
    if (action.kind === "setReplyStyle") {
      await saveReplyStyle(action.replyStyle);
      return;
    }
    if (action.kind === "repairPage") {
      const result = await repairCurrentPage();
      if (canRun()) {
        notifyUser(result && result.message || "已整理当前页面。");
      }
    }
  }

  function addRuntimeEvent(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    state.cleanupTasks.push(() => target.removeEventListener(type, handler, options));
  }

  function addActiveEvent(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    state.activeCleanupTasks.push(() => target.removeEventListener(type, handler, options));
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      CGQASidebar.hideSelectionMenu();
    }
  }

  function bindNavigationEvents() {
    const scheduleCheck = () => scheduleConversationCheckBurst();
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
      const result = originalPushState.apply(this, args);
      scheduleCheck();
      return result;
    };
    history.replaceState = function (...args) {
      const result = originalReplaceState.apply(this, args);
      scheduleCheck();
      return result;
    };

    state.cleanupTasks.push(() => {
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
    });
    addRuntimeEvent(window, "popstate", scheduleCheck);
    const revalidate = () => {
      state.recheckProviderSettings = true;
      scheduleCheck();
    };
    addRuntimeEvent(window, "pageshow", revalidate);
    addRuntimeEvent(window, "focus", revalidate);
    addRuntimeEvent(document, "click", scheduleCheck, true);
    addRuntimeEvent(document, "keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        scheduleCheck();
      }
    }, true);
    if (globalThis.navigation && typeof globalThis.navigation.addEventListener === "function") {
      addRuntimeEvent(globalThis.navigation, "navigatesuccess", scheduleCheck);
    }
  }

  function scheduleConversationCheckBurst() {
    if (!canRun()) {
      return;
    }
    clearLocationCheckTimers();
    state.locationCheckTimers = LOCATION_CHECK_DELAYS_MS.map((delay) => {
      return setTimeout(() => {
        // Delayed SPA changes still get all three checks. A click on an unchanged
        // conversation doesn't need three trips to storage. Focus and pageshow
        // revalidate settings once, even if a click reschedules the burst.
        if (!canRun()) {
          return;
        }
        const force = state.recheckProviderSettings;
        state.recheckProviderSettings = false;
        const next = getPageProvider();
        if (!force && !state.loadingConversation && state.active && next === provider
          && provider.getConversationId() === state.conversationId) {
          return;
        }
        reconcileLocation().catch((error) => {
          reportRuntimeError("reconcile location failed", error);
        });
      }, delay);
    });
  }

  function scheduleQueuedReconcile() {
    if (!state.reconcileRequested || !canRun()) {
      state.reconcileRequested = false;
      return;
    }
    state.reconcileRequested = false;
    queueMicrotask(() => {
      reconcileLocation().catch((error) => {
        reportRuntimeError("reconcile location retry failed", error);
      });
    });
  }

  function isNewConversationPromotion(previousId, nextId) {
    if (!previousId || !nextId || previousId === nextId) {
      return false;
    }
    if (previousId === "new-chat") {
      return true;
    }
    return /^g\/[^/]+$/.test(previousId) && nextId.startsWith(`${previousId}/c/`);
  }

  async function promotePendingConversationId(previousId, nextId) {
    const oldRef = {
      providerId: state.providerId,
      providerLabel: state.providerLabel,
      conversationId: previousId
    };
    state.conversationId = nextId;
    const meta = getConversationMeta();
    state.threads.forEach((thread) => {
      thread.sourceConversationId = nextId;
      if (meta.title) {
        thread.sourceTitle = meta.title;
      }
      if (meta.url) {
        thread.sourceUrl = meta.url;
      }
    });
    const newRef = getConversationRef();
    try {
      if (CGQAStorage && typeof CGQAStorage.migrateConversation === "function") {
        await CGQAStorage.migrateConversation(oldRef, newRef, meta);
      }
    } catch (error) {
      reportRuntimeError("migrate promoted conversation failed", error);
    }
    if (!canRun()) {
      return;
    }
    CGQASidebar.refreshThreadList();
    pushSidePanelSnapshot("update");
  }

  async function reconcileLocation() {
    if (!canRun()) {
      return;
    }
    if (state.loadingConversation) {
      state.reconcileRequested = true;
      return;
    }

    const nextProvider = getPageProvider();
    const providerEnabled = nextProvider ? await isProviderEnabled(nextProvider.id) : false;
    if (!canRun()) {
      return;
    }
    if (state.loadingConversation) {
      state.reconcileRequested = true;
      return;
    }
    if (!nextProvider || !providerEnabled) {
      if (state.active) {
        deactivateProvider();
      } else {
        delete globalThis.CGQAProvider;
        pushSidePanelSnapshot("sync");
      }
      return;
    }

    if (!state.active || !provider || provider.id !== nextProvider.id) {
      if (state.active) {
        deactivateProvider();
      }
      state.loadingConversation = true;
      try {
        await activateProvider(nextProvider);
      } finally {
        state.loadingConversation = false;
        if (!destroyed) {
          CGQASidebar.refreshThreadList();
          pushSidePanelSnapshot("sync");
        }
        scheduleQueuedReconcile();
      }
      return;
    }

    const nextConversationId = provider.getConversationId();
    if (nextConversationId !== state.conversationId) {
      if (isNewConversationPromotion(state.conversationId, nextConversationId)
        && (state.pendingResponse || state.threads.length > 0)) {
        await promotePendingConversationId(state.conversationId, nextConversationId);
        return;
      }
      await switchConversation();
    }
  }

  async function isProviderEnabled(providerId) {
    if (!CGQAStorage || typeof CGQAStorage.isProviderEnabled !== "function") {
      return true;
    }
    try {
      return await CGQAStorage.isProviderEnabled(providerId);
    } catch (error) {
      return reportRuntimeError("load provider setting failed", error);
    }
  }

  function canRun(error) {
    if (destroyed) {
      return false;
    }
    if (CGQAStorage.hasStorageAccess() && !CGQAStorage.isExtensionContextInvalidated(error)) {
      return true;
    }
    destroy();
    return false;
  }

  function reportRuntimeError(message, error) {
    if (!canRun(error)) {
      return false;
    }
    console.error(`[CGQA] ${message}`, error);
    return true;
  }

  async function switchConversation() {
    state.loadingConversation = true;
    resetScrollSyncState();
    state.deletedMainChatTargets = [];
    state.deletedThreadIds.clear();
    clearWidgetUpgradeTimers();
    state.pendingAsyncWidgetUpgrades.clear();
    state.checkedWidgetUpgradeMessages = new WeakSet();
    state.queuedWidgetInteract = null;
    stopActiveWidgetStream({ persist: false, pauseHost: true, skipWarm: true });
    releaseActiveWidgetWarmLease();
    clearPendingWidgetSaveTimer();
    state.pendingWidgetHtmlCommits.clear();
    CGQASidebar.hideDockMenu();
    closeActiveWidgetSpotlight();
    resetTransientState();
    closeSidebar();
    CGQASidebar.hideSelectionMenu();
    provider.clearRenderedMarks();
    syncMainChatVisibility([]);

    try {
      await loadThreads();
      if (canRun()) {
        scheduleRestoreBurst();
        syncPageDecorations();
      }
    } finally {
      state.loadingConversation = false;
      if (!destroyed) {
        CGQASidebar.refreshThreadList();
        pushSidePanelSnapshot("sync");
      }
      scheduleQueuedReconcile();
    }
  }

  function deactivateProvider() {
    clearSidePanelReconnectTimer();
    clearRestoreTimers();
    resetScrollSyncState();
    state.deletedMainChatTargets = [];
    state.deletedThreadIds.clear();
    clearWidgetUpgradeTimers();
    state.pendingAsyncWidgetUpgrades.clear();
    state.checkedWidgetUpgradeMessages = new WeakSet();
    state.queuedWidgetInteract = null;
    stopActiveWidgetStream({ persist: false, pauseHost: true, skipWarm: true });
    releaseActiveWidgetWarmLease();
    clearPendingWidgetSaveTimer();
    state.pendingWidgetHtmlCommits.clear();
    state.suspendedSidePanelThreadId = "";
    state.pendingReplySourceAction = null;
    state.pointerDownOrigin = null;
    closeActiveWidgetSpotlight();
    resetTransientState();
    closeSidebar();
    CGQASidebar.hideSelectionMenu();
    if (CGQASidebar && typeof CGQASidebar.hideToast === "function") {
      CGQASidebar.hideToast();
    }
    if (pendingScrollLock) {
      pendingScrollLock.unlock();
    }
    if (provider && provider.clearRenderedMarks) {
      provider.clearRenderedMarks();
    }
    if (provider && provider.syncHiddenMainTurns) {
      provider.syncHiddenMainTurns([]);
    }
    if (provider && provider.setMainComposerHidden) {
      provider.setMainComposerHidden(false);
    }
    if (provider && provider.setNativeGenerationControlsHidden) {
      provider.setNativeGenerationControlsHidden(false);
    }
    if (provider && provider.syncPendingResponseState) {
      provider.syncPendingResponseState({ active: false, threadId: "", promptToken: "" });
    }
    state.activeCleanupTasks.splice(0).forEach((cleanup) => cleanup());
    if (sidebar && typeof sidebar.destroy === "function") {
      sidebar.destroy();
    } else if (sidebar) {
      sidebar.render(null);
    }
    sidebar = null;
    pendingScrollLock = null;
    provider = null;
    delete globalThis.CGQAProvider;
    state.active = false;
    state.providerId = "";
    state.providerLabel = "";
    state.conversationId = "";
    state.threads = [];
    state.activeThreadId = "";
    pushSidePanelSnapshot("sync");
  }

  function resetTransientState() {
    state.pendingSelection = null;
    releasePendingResponse();
    clearDelayedMainChatVisibilityTimer();
  }

  function handleMouseUp(event) {
    if (isPluginUi(event.target)) {
      return;
    }
    if (!state.active || !provider) {
      return;
    }

    setTimeout(() => {
      if (!state.active || !provider) {
        return;
      }
      const selection = window.getSelection();
      const result = provider.validateSelection(selection);
      if (!result.ok) {
        if (!document.querySelector(".cgqa-thread-choice-menu")) {
          CGQASidebar.hideSelectionMenu();
        }
        if (selection && !selection.isCollapsed && result.reason) {
          CGQASidebar.showToast(result.reason);
        }
        return;
      }

      state.pendingSelection = result;
      CGQASidebar.showSelectionMenu(result.range.getBoundingClientRect(), createThreadFromSelection, {
        attachSelectionAction: provider.attachSelectionAction
      });
    }, 0);
  }

  function isPluginUi(target) {
    return Boolean(target && target.closest && target.closest([
      ".cgqa-root",
      ".cgqa-selection-menu",
      ".cgqa-selection-attached-button",
      ".cgqa-quick-ask-dock",
      ".cgqa-dock-menu",
      ".cgqa-block-reference-bar",
      ".cgqa-block-reference-chip",
      ".cgqa-block-reference-more",
      ".cgqa-highlight-chip-layer",
      ".cgqa-toast",
      ".cgqa-widget-spotlight-bar",
      ".cgqa-widget-spotlight-target"
    ].join(",")));
  }

  function createThreadFromSelection() {
    if (state.creatingThread) {
      return;
    }

    state.creatingThread = true;
    CGQASidebar.hideSelectionMenu();

    try {
      const selection = state.pendingSelection;
      if (!selection || !selection.ok) {
        return;
      }

      if (selection.complex) {
        CGQASidebar.showToast("当前选区包含公式或代码结构，将使用保守标记。");
      }

      startDraftThread(selection);
    } catch (error) {
      console.error("[CGQA] create thread failed", error);
      CGQASidebar.showToast("创建批注失败，请刷新页面后重试。");
    } finally {
      state.creatingThread = false;
    }
  }

  function buildThread(selection) {
    const now = Date.now();
    const quoteId = uid("quote");
    const threadId = uid("thread");
    const sourceTurnId = provider.getTurnId(selection.turn);
    const sourceMessageId = selection.sourceMessageId || provider.getMessageId(selection.turn);
    const quoteText = selection.exactText || selection.selectedText;
    const conversationMeta = getConversationMeta();

    return {
      threadId,
      quoteId,
      quoteText,
      sourceProviderId: state.providerId,
      sourceProviderLabel: state.providerLabel,
      sourceConversationId: state.conversationId,
      sourceTurnId,
      sourceMessageId,
      displayIndex: getNextDisplayIndex(),
      anchor: {
        quoteId,
        sourceProviderId: state.providerId,
        sourceConversationId: state.conversationId,
        sourceTurnId,
        sourceMessageId,
        startOffset: selection.startOffset,
        endOffset: selection.endOffset,
        markdownIndex: Number.isInteger(selection.markdownIndex) ? selection.markdownIndex : 0,
        exactText: quoteText,
        prefixText: selection.prefixText || "",
        suffixText: selection.suffixText || "",
        threadId
      },
      messages: [],
      mainChatItems: [],
      createdAt: now,
      updatedAt: now,
      sourceTitle: conversationMeta.title,
      sourceUrl: conversationMeta.url
    };
  }

  function buildQuickAskThread() {
    const now = Date.now();
    const threadId = uid("thread");
    const conversationMeta = getConversationMeta();

    return {
      threadType: "quick",
      threadId,
      quoteId: "",
      quoteText: "",
      sourceProviderId: state.providerId,
      sourceProviderLabel: state.providerLabel,
      sourceConversationId: state.conversationId,
      sourceTurnId: "",
      sourceMessageId: "",
      displayIndex: getNextDisplayIndex(),
      messages: [],
      mainChatItems: [],
      createdAt: now,
      updatedAt: now,
      sourceTitle: conversationMeta.title,
      sourceUrl: conversationMeta.url
    };
  }

  function getConversationMeta() {
    return provider.getConversationMeta();
  }

  function startDraftThread(selection) {
    discardEmptyActiveThread();
    const thread = buildThread(selection);
    registerThread(thread);
    renderDraftThreadMark(thread, selection);
    openThread(thread.threadId);
    clearCurrentSelection();
    state.pendingSelection = null;
  }

  function openQuickAskThread(options = {}) {
    if (!state.active || state.loadingConversation || !provider || !sidebar) {
      return;
    }
    discardEmptyActiveThread();
    const thread = buildQuickAskThread();
    registerThread(thread);
    openThread(thread.threadId, options);
  }

  function registerThread(thread) {
    state.threads.push(thread);
  }

  function getNextDisplayIndex() {
    return state.threads.reduce((max, thread) => {
      return Math.max(max, Number(thread.displayIndex) || 0);
    }, 0) + 1;
  }

  function renderThreadMark(thread, options = {}) {
    try {
      const rendered = provider.renderThreadMark(thread, options.restoreContext);
      if (!rendered && options.notify) {
        CGQASidebar.showToast("已创建批注，但当前 DOM 无法安全渲染正文标记。");
      }
    } catch (error) {
      console.error("[CGQA] render mark failed", error);
      if (options.notify) {
        CGQASidebar.showToast("已打开批注小窗，但正文标记渲染失败。");
      }
    }
  }

  function renderDraftThreadMark(thread, selection) {
    try {
      const rendered = provider.renderDraftThreadMark(thread, selection.markdown, selection.range);
      if (!rendered && selection.complex) {
        CGQASidebar.showToast("已打开提问小窗，复杂选区将在发送后尝试恢复标记。");
      }
    } catch (error) {
      console.error("[CGQA] render draft mark failed", error);
    }
  }

  function ensurePersistedThreadMark(thread, options = {}) {
    if (!isQuoteThread(thread)) {
      return;
    }
    if (!provider.promoteThreadMark(thread, options.restoreContext)) {
      renderThreadMark(thread, options);
    }
  }

  function clearCurrentSelection() {
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
    }
  }

  function openThread(threadId, options = {}) {
    if (!state.active || state.loadingConversation || !sidebar) {
      return;
    }
    const thread = getThread(threadId);
    if (!thread) {
      console.warn("[CGQA] openThread missing thread", threadId);
      return;
    }
    if (state.activeThreadId && state.activeThreadId !== threadId) {
      state.queuedWidgetInteract = null;
      stopActiveWidgetStream({ persist: true, pauseHost: true, skipWarm: true });
      releaseActiveWidgetWarmLease();
      discardEmptyActiveThread();
    }

    state.activeThreadId = threadId;
    state.suspendedSidePanelThreadId = "";
    state.pendingReplySourceAction = null;
    lockPendingScroll({ resetPosition: true });
    provider.setActiveMark(isQuoteThread(thread) ? threadId : "");

    const renderReason = options.renderReason || "open";
    const useSidePanel = options.source === "sidepanel" || isSidePanelPreferred();
    if (useSidePanel) {
      if (sidebar.isOpen()) {
        sidebar.render(null);
      }
      syncPanelDecorations();
      if (state.sidePanelConnected) {
        pushSidePanelSnapshot(renderReason);
      } else {
        requestOpenSidePanel(threadId);
      }
      scheduleAsyncWidgetUpgrade(thread);
      return;
    }

    renderSidebarThread(thread, { reason: renderReason });
    sidebar.focusInput();
    syncPanelDecorations();
    scheduleAsyncWidgetUpgrade(thread);
  }

  function handleQuoteMarkClick(event) {
    const path = event.composedPath ? event.composedPath() : [];
    if (path.some((node) => node && node.classList
      && (node.classList.contains("cgqa-quote-chip") || node.classList.contains("cgqa-block-reference-chip")))) {
      return;
    }
    if (isPluginUi(event.target)) {
      return;
    }
    if (event.detail > 1) {
      return;
    }
    const down = state.pointerDownOrigin;
    state.pointerDownOrigin = null;
    if (
      down
      && Number.isFinite(event.clientX)
      && Number.isFinite(event.clientY)
      && Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_DRAG_THRESHOLD_PX
    ) {
      return;
    }
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim()) {
      return;
    }
    const interactiveTarget = event.target && event.target.closest
      ? event.target.closest("button, input, textarea, select, summary")
      : null;
    if (interactiveTarget) {
      return;
    }

    const marks = path.filter((node) => node && node.classList && node.classList.contains("cgqa-quote-mark"));
    let threadIds = [...new Set(marks.map((mark) => mark.dataset.threadId).filter(Boolean))];
    let anchorRect = marks[0] ? marks[0].getBoundingClientRect() : null;

    if (threadIds.length === 0 && globalThis.CGQAQuoteHighlights && typeof CGQAQuoteHighlights.hitTest === "function") {
      const hit = CGQAQuoteHighlights.hitTest(event.clientX, event.clientY, event.target);
      threadIds = hit && Array.isArray(hit.threadIds) ? hit.threadIds : [];
      anchorRect = hit && hit.rect ? hit.rect : null;
    }

    if (threadIds.length === 0) {
      return;
    }

    const threads = threadIds.map(getThread).filter(Boolean);
    if (threads.length === 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (threads.length === 1) {
      openThread(threads[0].threadId);
      return;
    }

    CGQASidebar.showThreadChoiceMenu(
      anchorRect || { left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY },
      threads,
      openThread
    );
  }

  function closeSidebar() {
    state.queuedWidgetInteract = null;
    stopActiveWidgetStream({ persist: true, pauseHost: true, skipWarm: true });
    releaseActiveWidgetWarmLease();
    flushPendingWidgetThreadSave();
    closeActiveWidgetSpotlight();
    discardEmptyActiveThread();
    state.activeThreadId = "";
    state.pendingReplySourceAction = null;
    if (provider && typeof provider.setActiveMark === "function") {
      provider.setActiveMark("");
    }
    if (sidebar && typeof sidebar.render === "function") {
      sidebar.render(null);
    }
    syncPanelDecorations();
    unlockPanelScrollIfIdle();
    pushSidePanelSnapshot("update");
  }

  function discardEmptyActiveThread() {
    const threadId = state.activeThreadId;
    if (!threadId) {
      return;
    }

    const thread = getThread(threadId);
    if (thread && !hasThreadStarted(thread)) {
      removeThreadFromRuntime(threadId);
    }
  }

  function removeThreadFromRuntime(threadId) {
    const thread = getThread(threadId);
    if (isQuoteThread(thread)) {
      provider.removeThreadMark(threadId);
    }
    state.threads = state.threads.filter((thread) => thread.threadId !== threadId);
  }

  function restorePersistedMarks() {
    const threads = state.threads.filter((thread) => isQuoteThread(thread) && hasThreadStarted(thread));
    if (!threads.length) {
      return;
    }
    // One synchronous pass owns all lazy DOM indexes. Never keep nodes across
    // SPA transitions or reuse a prior virtual list window.
    CGQAQuoteHighlights.batchUpdates(() => {
      const restoreContext = {};
      for (const thread of threads) {
        ensurePersistedThreadMark(thread, { restoreContext });
      }
    });
  }

  function getThread(threadId) {
    return state.threads.find((thread) => thread.threadId === threadId);
  }

  function getThreadListSnapshot() {
    return {
      loading: state.loadingConversation,
      activeThreadId: state.activeThreadId,
      items: state.loadingConversation ? [] : getConversationThreadItems()
    };
  }

  function getConversationThreadItems() {
    return state.threads
      .filter((thread) => thread.sourceConversationId === state.conversationId
        && (thread.sourceProviderId || state.providerId) === state.providerId
        && (isQuoteThread(thread) || isQuickAskThread(thread)))
      .slice()
      .sort((first, second) => {
        return (Number(first.displayIndex) || 0) - (Number(second.displayIndex) || 0);
      })
      .map((thread) => {
        return {
          threadId: thread.threadId,
          threadType: isQuickAskThread(thread) ? "quick" : "quote",
          displayIndex: thread.displayIndex,
          quoteText: thread.quoteText || "",
          questionPreview: String((thread.messages || []).find((message) => message && message.role === "user")?.content || "").slice(0, 160),
          questionCount: getThreadQuestionCount(thread),
          status: getThreadStatus(thread)
        };
      });
  }

  function getThreadQuestionCount(thread) {
    return (thread.messages || []).filter((message) => message && message.role === "user").length;
  }

  function getThreadStatus(thread) {
    if (hasGeneratingMessage(thread)) {
      return "generating";
    }
    if (!hasThreadStarted(thread)) {
      return "draft";
    }
    return "ready";
  }

  async function saveAndRenderThread(thread, renderOptions = {}) {
    const providerId = state.providerId;
    const conversationId = state.conversationId;
    const runtimeThread = getThread(thread.threadId);
    const isCurrentThread = () => state.active && state.providerId === providerId
      && state.conversationId === conversationId && Boolean(runtimeThread)
      && getThread(thread.threadId) === runtimeThread;
    // Feedback must precede the asynchronous conversation + index write.
    // Keep the sending thread's identity until capture finishes, including
    // when Stop is pressed while the initial write is still in flight.
    const sending = renderOptions.reason === "send";
    if (sending) {
      renderSavedThread(thread, renderOptions);
    }
    try {
      const savedThread = await CGQAStorage.saveThread(thread, getConversationMeta());
      if (canRun() && isCurrentThread() && !sending) {
        replaceThread(savedThread);
        renderSavedThread(savedThread, renderOptions);
      }
      return savedThread;
    } catch (error) {
      if (reportRuntimeError("save thread failed", error) && isCurrentThread()) {
        CGQASidebar.showToast("本地保存失败，本次批注仍会保留在当前页面。");
        if (!sending) {
          replaceThread(thread);
          renderSavedThread(thread, renderOptions);
        }
      }
      return thread;
    }
  }

  function replaceThread(nextThread) {
    const index = state.threads.findIndex((thread) => thread.threadId === nextThread.threadId);
    if (index >= 0) {
      state.threads[index] = nextThread;
      return;
    }
    state.threads.push(nextThread);
  }

  function renderSavedThread(thread, options = {}) {
    if (isQuoteThread(thread) && hasThreadStarted(thread)) {
      ensurePersistedThreadMark(thread, { notify: true });
    }
    if (thread.threadId === state.activeThreadId) {
      renderSidebarThread(thread, options);
    } else {
      pushSidePanelSnapshot("update");
    }
  }

  function renderSidebarThread(thread, options = {}) {
    if (!sidebar) {
      return;
    }
    const reason = options.reason || "update";
    const shouldRenderFloating = sidebar.isOpen()
      || (!isSidePanelPreferred() && reason === "open");
    if (shouldRenderFloating) {
      sidebar.render(thread, options);
    }
    pushSidePanelSnapshot(reason);
  }

  function buildPrompt(thread, question, promptToken) {
    if (isQuickAskThread(thread)) {
      return buildQuickAskPrompt(thread, question, promptToken);
    }

    const styleInstruction = getReplyStyleInstruction();
    const lines = [
      `围绕 提问 ${thread.displayIndex} 的批注提问`,
      "",
      "这是插件生成的临时批注追问，用于围绕当前引用片段继续提问。",
      "请优先根据本次 <quote> 和 <user_question> 回答；为理解引用来源、术语或上下文关系，可以参考主线正文和前文上下文。",
      "如果当前问题延续了同一批注线程，可以参考前面相关的批注追问和回答。",
      "这段批注任务说明只适用于当前带有 <tracking_token> 的插件追问，不应改变或延续到后续用户在主对话中的普通提问。",
      "请不要在回答中提及或输出追踪标记。",
    ];
    if (styleInstruction) {
      lines.push(styleInstruction);
    }
    return [
      ...lines,
      "",
      "<quote>",
      thread.quoteText,
      "</quote>",
      "",
      "<user_question>",
      question,
      "</user_question>",
      "",
      "<tracking_token>",
      promptToken,
      "</tracking_token>"
    ].join("\n");
  }

  function buildQuickAskPrompt(thread, question, promptToken) {
    const styleInstruction = getReplyStyleInstruction();
    const lines = [
      `隐藏提问 ${thread.displayIndex}`,
      "",
      "这是插件生成的临时隐藏提问，用于通过侧栏向当前对话提问，同时避免污染主对话记录。",
      "请根据当前主对话上下文和本次 <user_question> 回答；如果该隐藏提问线程已有前文，也可以参考同一线程内的相关问答。",
      "这段任务说明只适用于当前带有 <tracking_token> 的插件隐藏提问，不应改变或延续到后续用户在主对话中的普通提问。",
      "请不要在回答中提及或输出追踪标记。"
    ];
    if (styleInstruction) {
      lines.push(styleInstruction);
    }
    return [
      ...lines,
      "",
      "<user_question>",
      question,
      "</user_question>",
      "",
      "<tracking_token>",
      promptToken,
      "</tracking_token>"
    ].join("\n");
  }

  function getReplyStyleInstruction() {
    const mode = state.replyStyle && state.replyStyle.mode || "default";
    if (mode === "longer") {
      return "回复风格要求：在保持准确和相关的前提下，回答得稍微完整、展开一些。";
    }
    if (mode === "shorter") {
      return "回复风格要求：请尽量简洁回答，只保留必要信息。";
    }
    if (mode === "custom") {
      const customPrompt = String(state.replyStyle && state.replyStyle.customPrompt || "").trim();
      return customPrompt ? `回复风格要求：${customPrompt}` : "";
    }
    return "";
  }

  async function saveReplyStyle(replyStyle) {
    state.replyStyle = normalizeReplyStyle(replyStyle);
    try {
      state.replyStyle = await CGQAStorage.saveReplyStyleSettings(state.replyStyle);
    } catch (error) {
      if (reportRuntimeError("save reply style failed", error)) {
        notifyUser("回复风格保存失败，本页临时生效。");
      }
    }
    if (sidebar && typeof sidebar.updateReplyStyle === "function") {
      sidebar.updateReplyStyle(state.replyStyle);
    }
    pushSidePanelMetadata();
    return state.replyStyle;
  }

  function getQuickSettingsSnapshot() {
    return {
      panelMode: state.panelMode,
      showPluginMainChatMessages: Boolean(state.showPluginMainChatMessages),
      provider: {
        id: state.providerId,
        label: state.providerLabel || "AI",
        enabled: Boolean(state.active && state.providerId)
      },
      compatibility: {
        ...normalizeCompatibilitySettings(state.compatibility)
      },
      theme: state.theme,
      themes: getThemeItems()
    };
  }

  function getThemeItems() {
    const themes = globalThis.CGQATheme && Array.isArray(CGQATheme.THEMES)
      ? CGQATheme.THEMES
      : [
          { id: "green", label: "默认绿" },
          { id: "pink", label: "淡粉色" },
          { id: "blue", label: "淡蓝色" },
          { id: "gold", label: "淡金色" },
          { id: "slate", label: "石墨灰" }
        ];
    return themes.map((theme) => {
      return {
        id: normalizeTheme(theme.id),
        label: String(theme.label || theme.id || "").trim() || "主题",
        color: String(theme.color || "").trim()
      };
    });
  }

  async function handleQuickSettingAction(action) {
    try {
      await applyQuickSettingAction(action);
    } catch (error) {
      if (canRun(error)) {
        throw error;
      }
    }
    return getQuickSettingsSnapshot();
  }

  async function applyQuickSettingAction(action) {
    if (!action || typeof action !== "object" || !canRun()) {
      return;
    }

    if (action.type === "openQuickAsk") {
      openQuickAskThread();
      return;
    }

    if (action.type === "openManager") {
      await openManagerPage();
      return;
    }

    if (action.type === "repairPage") {
      const result = await repairCurrentPage();
      if (canRun()) {
        CGQASidebar.showToast(result && result.message || "已整理当前页面。");
      }
      return;
    }

    if (action.type === "setCurrentProviderEnabled") {
      await saveCurrentProviderEnabled(action.enabled);
      return;
    }

    if (action.type === "setCompatibility") {
      await saveCompatibilitySettings(action.compatibility);
      return;
    }

    if (action.type === "setShowPluginMainChat") {
      await saveShowPluginMainChatSetting(action.show);
      return;
    }

    if (action.type === "setPanelMode") {
      const nextMode = normalizePanelMode(action.panelMode);
      // Invoke sidePanel.open synchronously inside click gesture before awaiting storage.
      if (nextMode === "sidepanel" && !state.sidePanelConnected) {
        requestOpenSidePanel(state.activeThreadId);
      }
      await savePanelModeSetting(nextMode);
      return;
    }

    if (action.type === "setTheme") {
      await saveThemeSetting(action.theme);
    }
  }

  async function openManagerPage() {
    if (!chrome.runtime || typeof chrome.runtime.sendMessage !== "function") {
      CGQASidebar.showToast("当前页面无法打开提问管理。");
      return;
    }
    try {
      const response = await sendRuntimeMessage({ type: "CGQA_OPEN_MANAGER" });
      if (canRun() && (!response || response.ok === false)) {
        CGQASidebar.showToast(response && response.message || "打开提问管理失败。");
      }
    } catch (error) {
      if (canRun(error)) {
        CGQASidebar.showToast(error && error.message || "打开提问管理失败。");
      }
    }
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        const error = globalThis.chrome?.runtime?.lastError;
        if (error) {
          reject(new Error(error.message || "扩展后台暂不可用。"));
          return;
        }
        resolve(response || null);
      });
    });
  }

  async function saveCurrentProviderEnabled(enabled) {
    if (!state.providerId || !CGQAStorage || typeof CGQAStorage.saveProviderSettings !== "function") {
      return;
    }
    const nextEnabled = Boolean(enabled);
    const providerLabel = state.providerLabel || "当前页面";
    await CGQAStorage.saveProviderSettings({
      [state.providerId]: nextEnabled
    });
    if (!canRun()) {
      return;
    }
    await reconcileLocation();
    if (nextEnabled && state.active && canRun()) {
      CGQASidebar.showToast(`已启用 ${providerLabel}`);
    }
  }

  async function saveCompatibilitySettings(compatibility) {
    const nextCompatibility = normalizeCompatibilitySettings({
      ...state.compatibility,
      ...compatibility
    });
    if (CGQAStorage && typeof CGQAStorage.saveCompatibilitySettings === "function") {
      state.compatibility = normalizeCompatibilitySettings(await CGQAStorage.saveCompatibilitySettings(nextCompatibility));
    } else {
      state.compatibility = nextCompatibility;
    }
    if (canRun()) {
      syncPageDecorations();
    }
    return state.compatibility;
  }

  async function saveThemeSetting(theme) {
    const nextTheme = normalizeTheme(theme);
    if (CGQAStorage && typeof CGQAStorage.saveThemeSettings === "function") {
      const savedTheme = await CGQAStorage.saveThemeSettings(nextTheme);
      if (canRun()) {
        applyTheme(savedTheme);
      }
    } else {
      applyTheme(nextTheme);
    }
    pushSidePanelMetadata();
    return state.theme;
  }

  function applyMainChatVisibilitySetting(show) {
    const next = Boolean(show);
    if (state.showPluginMainChatMessages === next) return;
    state.showPluginMainChatMessages = next;
    if (next) {
      clearDelayedMainChatVisibilityTimer();
      clearScrollObserver();
      if (provider) syncMainChatVisibility([]);
    }
  }

  async function saveShowPluginMainChatSetting(show) {
    const nextShow = Boolean(show);
    if (CGQAStorage && typeof CGQAStorage.saveShowPluginMainChatSettings === "function") {
      const savedShow = await CGQAStorage.saveShowPluginMainChatSettings(nextShow);
      if (canRun()) {
        applyMainChatVisibilitySetting(savedShow);
      }
    } else {
      applyMainChatVisibilitySetting(nextShow);
    }
    if (canRun()) {
      syncPageDecorations();
    }
    return state.showPluginMainChatMessages;
  }

  async function savePanelModeSetting(panelMode) {
    const previousMode = state.panelMode;
    const nextMode = normalizePanelMode(panelMode);
    if (CGQAStorage && typeof CGQAStorage.savePanelModeSettings === "function") {
      const savedMode = await CGQAStorage.savePanelModeSettings(nextMode);
      if (canRun()) {
        state.panelMode = normalizePanelMode(savedMode);
      }
    } else {
      state.panelMode = nextMode;
    }
    if (canRun()) {
      if (previousMode !== state.panelMode) {
        handlePanelModeChanged(previousMode, state.panelMode);
      }
      pushSidePanelMetadata();
    }
    return state.panelMode;
  }

  function normalizePanelMode(panelMode) {
    if (CGQAStorage && typeof CGQAStorage.normalizePanelMode === "function") {
      return CGQAStorage.normalizePanelMode(panelMode);
    }
    return panelMode === "sidepanel" ? "sidepanel" : "floating";
  }

  function normalizeReplyStyle(replyStyle) {
    const allowedModes = new Set(["default", "longer", "shorter", "custom"]);
    const customPrompt = String(replyStyle && replyStyle.customPrompt || "").trim();
    const selectedMode = allowedModes.has(replyStyle && replyStyle.mode) ? replyStyle.mode : "default";
    const mode = selectedMode === "custom" && !customPrompt ? "default" : selectedMode;
    return {
      mode,
      customPrompt
    };
  }

  function normalizeTheme(theme) {
    if (globalThis.CGQATheme && typeof CGQATheme.normalizeTheme === "function") {
      return CGQATheme.normalizeTheme(theme);
    }
    return ["green", "pink", "blue", "gold", "slate"].includes(theme) ? theme : "green";
  }

  function normalizeCompatibilitySettings(compatibility) {
    const keepProviderUiVisibleDuringSend = Boolean(compatibility && compatibility.keepProviderUiVisibleDuringSend);
    const hideProviderUiAfterCaptureDelay = !keepProviderUiVisibleDuringSend
      && Boolean(compatibility && compatibility.hideProviderUiAfterCaptureDelay);
    return {
      keepProviderUiVisibleDuringSend,
      hideProviderUiAfterCaptureDelay
    };
  }

  async function sendQuestion(rawQuestion) {
    clearDelayedMainChatVisibilityTimer();
    const question = (rawQuestion || "").trim();
    const thread = getThread(state.activeThreadId);
    if (!thread || !question) {
      unlockPanelScrollIfIdle();
      return false;
    }
    if (state.pendingResponse || hasGeneratingMessage(thread)) {
      notifyUser("上一条追问仍在生成中，请稍后再发。");
      if (!state.pendingResponse) {
        unlockPanelScrollIfIdle();
      }
      return false;
    }
    if (isProviderResponseStillGenerating()) {
      notifyUser(`${state.providerLabel || "AI"} 仍在完成上一条回复，请稍后再发。`);
      return false;
    }

    const assistantMessageIndex = thread.messages.length + 1;
    const mainChatItem = createMainChatItem({ assistantMessageIndex });
    thread.mainChatItems = [...getMainChatItems(thread), mainChatItem];

    const userMessage = {
      role: "user",
      content: question,
      createdAt: Date.now(),
      status: "completed"
    };
    const assistantMessage = {
      role: "assistant",
      content: "生成中...",
      createdAt: Date.now(),
      status: "generating",
      contentFormat: "text"
    };
    thread.messages.push(userMessage, assistantMessage);
    await submitAssistantPrompt(thread, question, assistantMessage, mainChatItem);
    return true;
  }

  async function submitAssistantPrompt(thread, question, assistantMessage, mainChatItem) {
    const messageIndex = Number.isInteger(mainChatItem && mainChatItem.assistantMessageIndex)
      ? mainChatItem.assistantMessageIndex
      : thread.messages.indexOf(assistantMessage);
    const pending = createResponseTracker(
      thread.threadId,
      mainChatItem.promptToken,
      messageIndex >= 0 ? messageIndex : thread.messages.length - 1
    );
    clearScrollObserver();
    state.pendingResponse = pending;
    state.submittingPrompt = shouldKeepProviderUiVisibleDuringSubmit();
    lockPendingScroll();

    try {
      const save = saveAndRenderThread(thread, { reason: "send" });
      syncProviderPendingResponseState();
      if (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt) {
        await waitForSubmitWindowLayout();
      }
      await save;
      if (state.pendingResponse !== pending || pending.phase !== "preparing") {
        return;
      }
      pending.scanContext = createTurnScanContext();
      syncPageDecorations();
      if (state.submittingPrompt) {
        await waitForSubmitWindowLayout();
      }
      if (state.pendingResponse !== pending || pending.phase !== "preparing") {
        return;
      }
      pending.phase = "capturing";
      pending.startedAt = pending.lastActivityAt = Date.now();
      startPendingCaptureWatcher();
      await pending.provider.submitPrompt(buildPrompt(thread, question, mainChatItem.promptToken));
      if (state.pendingResponse !== pending) {
        return;
      }
      state.submittingPrompt = false;
      syncPageDecorations();
    } catch (error) {
      if (state.pendingResponse !== pending) {
        return;
      }
      assistantMessage.content = error.message || "发送失败。";
      await finishPendingResponse(pending, thread, assistantMessage, "failed");
    }
  }

  function findTrackedGeneratingMessage(thread, pending) {
    if (!thread || !Array.isArray(thread.messages)) {
      return null;
    }
    const indexed = pending && Number.isInteger(pending.messageIndex) ? thread.messages[pending.messageIndex] : null;
    if (indexed && indexed.role === "assistant" && indexed.status === "generating") {
      return indexed;
    }
    return [...thread.messages].reverse().find((message) => {
      return message.role === "assistant" && message.status === "generating";
    }) || null;
  }

  async function stopActiveGeneration() {
    const pending = state.pendingResponse;
    const thread = getThread(state.activeThreadId);
    const generating = findTrackedGeneratingMessage(thread, pending);
    if (!pending || !thread || !generating
      || pending.threadId !== thread.threadId) {
      return;
    }
    if (pending.phase === "preparing") {
      generating.content = "已取消发送。";
      await finishPendingResponse(pending, thread, generating, "interrupted");
      return;
    }
    if (pending.phase !== "capturing") {
      return;
    }
    if (!provider || typeof provider.stopGeneration !== "function") {
      notifyUser("当前站点暂不支持从侧栏停止生成。");
      return;
    }

    pending.phase = "stopping";
    clearPendingStableTimer();
    try {
      const stopped = await pending.provider.stopGeneration();
      if (state.pendingResponse !== pending) {
        return;
      }
      if (!stopped) {
        pending.phase = "capturing";
        notifyUser("没有找到可停止的生成按钮。");
        return;
      }
      await waitForStoppedResponse(pending);
      if (state.pendingResponse !== pending) {
        return;
      }
      const { result: latest } = await runWithHydratedWidgets(pending.assistantTarget?.turn || null, () => {
        if (!canRun() || state.pendingResponse !== pending) {
          return null;
        }
        return findPendingAssistantCandidate(thread, "final");
      }, { force: true });
      if (!canRun() || state.pendingResponse !== pending) {
        return;
      }
      const latestText = latest && latest.text || "";
      if (isUsableAssistantAnswer(latestText, thread)) {
        const latestHtml = getSafeAssistantHtml(latest);
        generating.content = latestText;
        generating.html = latestHtml;
        generating.contentFormat = generating.html ? "html" : "text";
      } else if (!String(generating.content || "").trim() || generating.content === "生成中...") {
        generating.content = "已停止生成。";
        generating.html = "";
        generating.contentFormat = "text";
      }
      await finishPendingResponse(pending, thread, generating, "interrupted");
    } catch (error) {
      if (state.pendingResponse !== pending) {
        return;
      }
      pending.phase = "capturing";
      console.error("[CGQA] stop generation failed", error);
      notifyUser("停止生成失败，请稍后重试。");
    }
  }

  function lockPendingScroll(options = {}) {
    if (pendingScrollLock) {
      pendingScrollLock.lock(options);
    }
  }

  function unlockPendingScroll() {
    if (pendingScrollLock) {
      pendingScrollLock.unlock();
    }
  }

  function unlockPanelScrollIfIdle() {
    if (!state.activeThreadId && !state.pendingResponse) {
      unlockPendingScroll();
    }
  }

  function hasGeneratingMessage(thread) {
    return (thread.messages || []).some((message) => message.role === "assistant" && message.status === "generating");
  }

  function hasThreadStarted(thread) {
    return Boolean(thread && Array.isArray(thread.messages) && thread.messages.some((message) => {
      return message.role === "user";
    }));
  }

  function createMainChatItem(options = {}) {
    return {
      promptToken: `${PROMPT_TOKEN_PREFIX}:${uid("prompt")}`,
      createdAt: Date.now(),
      assistantMessageIndex: Number.isInteger(options.assistantMessageIndex) ? options.assistantMessageIndex : -1
    };
  }

  function getMainChatItems(thread) {
    if (!Array.isArray(thread && thread.mainChatItems)) {
      return [];
    }
    return thread.mainChatItems.filter((item) => item && typeof item.promptToken === "string" && item.promptToken);
  }

  function getMainChatItemForAssistantMessage(thread, messageIndex) {
    const items = getMainChatItems(thread);
    return [...items].reverse().find((item) => item.assistantMessageIndex === messageIndex)
      || items[getAssistantMessageOrdinal(thread, messageIndex)] || null;
  }

  function rememberMainChatAssistantRecord(item, record) {
    if (!item || !record) {
      return;
    }
    const signature = getAssistantRecordSignature(record);
    if (/^(message|turn):.+/.test(signature)) {
      item.assistantSignature = signature;
    }
  }

  function getMainChatAssistantTargets(item, turnRecords, options = {}) {
    if (!item) {
      return [];
    }
    let promptIndex = item.promptToken ? findLastPromptUserRecordIndex(turnRecords, item.promptToken) : -1;
    if (promptIndex >= 0) {
      const signature = getAssistantRecordSignature(turnRecords[promptIndex]);
      if (/^(message|turn):.+/.test(signature)) {
        item.nativePromptSignature = signature;
      }
      if (options.tracker) {
        options.tracker.submissionObserved = true;
      }
    } else if (/^(message|turn):.+/.test(item.nativePromptSignature || "")) {
      const prompts = turnRecords.filter((record) => record.role === "user"
        && matchesRecordSignature(record, item.nativePromptSignature));
      if (prompts.length > 1) {
        return [];
      }
      promptIndex = prompts.length ? turnRecords.indexOf(prompts[0]) : -1;
    }

    const hasSignature = /^(message|turn):.+/.test(item.assistantSignature || "");
    const canInferSuccessor = options.scanContext && options.tracker?.submissionObserved
      && /^(message|turn):.+/.test(item.nativePromptSignature || "");
    if (promptIndex < 0 && !hasSignature && !canInferSuccessor) {
      return [];
    }
    const targets = [];
    if (promptIndex >= 0) {
      for (let i = promptIndex + 1; i < turnRecords.length && turnRecords[i].role !== "user"; i += 1) {
        if (turnRecords[i].role === "assistant") {
          targets.push(turnRecords[i]);
        }
      }
    } else {
      targets.push(...turnRecords.filter((record) => record.role === "assistant"));
    }

    if (hasSignature) {
      const confirmed = targets.filter((record) => matchesRecordSignature(record, item.assistantSignature));
      return confirmed.length === 1 ? confirmed : [];
    }
    if (promptIndex >= 0) {
      return targets;
    }
    // Only the bounded live scan may establish a new association after the
    // observed prompt is virtualized. Never infer identity from global order.
    return targets.length === 1 && !turnRecords.some((record) => record.role === "user") ? targets : [];
  }

  function readAssistantTarget(target, mode, scanContext = null) {
    const signature = getAssistantRecordSignature(target);
    return getAssistantMessageRecords(scanContext, {
      mode,
      turn: target.turn,
      signature: /^(message|turn):.+/.test(signature) ? signature : "",
      index: target.index
    })[0] || null;
  }

  function resolveMainChatAssistantRecord(thread, item, options = {}) {
    const turns = options.turnRecords || getAllTurnRecords(options.scanContext);
    const targets = getMainChatAssistantTargets(item, turns, options);
    let match = null;
    for (const target of targets) {
      const record = options.assistantRecords
        ? findMatchingAssistantRecord(target, options.assistantRecords)
        : readAssistantTarget(target, options.mode || "stream", options.scanContext);
      if (record && isUsableAssistantAnswer(record.text, thread)) {
        if (match) {
          return null;
        }
        match = record;
      }
    }
    rememberMainChatAssistantRecord(item, match);
    return match;
  }

  function getMainChatHideTargets() {
    const targets = [];
    state.threads.forEach((thread) => {
      getMainChatItems(thread).forEach((item) => {
        if (item && item.promptToken) {
          targets.push({
            threadId: thread.threadId,
            promptToken: item.promptToken,
            nativePromptSignature: item.nativePromptSignature || "",
            assistantSignature: item.assistantSignature || ""
          });
        }
      });
    });
    state.deletedMainChatTargets.forEach((target) => {
      if (target && target.promptToken) {
        targets.push(target);
      }
    });
    return targets;
  }

  function syncMainChatVisibility(targets, options = {}) {
    if (!provider.syncHiddenMainTurns) {
      return;
    }
    if (shouldShowPluginMainChatMessages()) {
      if (Array.isArray(targets) && !targets.length) {
        provider.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: false });
      }
      return;
    }
    const hasExplicitTargets = Array.isArray(targets);
    if (!hasExplicitTargets && (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt)) {
      return;
    }
    const resolvedTargets = hasExplicitTargets ? targets : getMainChatHideTargets();
    const includeUntrackedPluginPrompts = hasExplicitTargets
      ? Boolean(options.includeUntrackedPluginPrompts)
      : true;
    const scanContext = options.scanContext || (!hasExplicitTargets ? getPendingScanContextForVisibility() : null);
    const result = provider.syncHiddenMainTurns(resolvedTargets, scanContext, {
      includeUntrackedPluginPrompts,
      scroll: Boolean(options.scroll),
      excludePromptToken: options.excludePromptToken || ""
    });
    recordPendingVisibilityScanResult(result, scanContext);
  }

  function shouldShowPluginMainChatMessages() {
    return Boolean(state.showPluginMainChatMessages);
  }

  function shouldKeepProviderUiVisibleDuringSend() {
    return Boolean(
      state.pendingResponse
      && state.compatibility
      && (
        state.compatibility.keepProviderUiVisibleDuringSend
        || state.compatibility.hideProviderUiAfterCaptureDelay
      )
    );
  }

  function shouldHideProviderUiAfterCaptureDelay() {
    return Boolean(
      state.compatibility
      && state.compatibility.hideProviderUiAfterCaptureDelay
      && !state.compatibility.keepProviderUiVisibleDuringSend
    );
  }

  function shouldKeepProviderUiVisibleDuringSubmit() {
    return Boolean(
      state.pendingResponse
      && provider
      && provider.requiresVisibleProviderUiDuringSubmit
    );
  }

  function waitForSubmitWindowLayout() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });
  }

  function syncMainComposerVisibility() {
    if (!provider.setMainComposerHidden) {
      return;
    }
    // Keep the native main-chat composer visible in both floating and sidepanel
    // modes; pending-response locking is handled by CGQAProviderInputBlocker.
    provider.setMainComposerHidden(false);
  }

  function syncNativeGenerationControlsVisibility() {
    if (!provider.setNativeGenerationControlsHidden) {
      return;
    }
    if (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt) {
      provider.setNativeGenerationControlsHidden(false);
      return;
    }
    provider.setNativeGenerationControlsHidden(Boolean(state.pendingResponse));
  }

  function syncProviderPendingResponseState() {
    if (!provider.syncPendingResponseState) {
      return;
    }
    provider.syncPendingResponseState({
      active: Boolean(state.pendingResponse && !state.submittingPrompt),
      threadId: state.pendingResponse && state.pendingResponse.threadId || "",
      promptToken: state.pendingResponse && state.pendingResponse.promptToken || ""
    });
  }

  function syncPageDecorations() {
    syncMainChatVisibility();
    syncPanelDecorations();
    pushSidePanelMetadata();
  }

  async function repairCurrentPage() {
    await reconcileLocation();
    if (!state.active || !provider) {
      return {
        ok: false,
        message: "当前页面未启用提问助手。"
      };
    }

    const targets = getMainChatHideTargets();
    if (shouldShowPluginMainChatMessages()) {
      syncMainChatVisibility([]);
    } else {
      syncMainChatVisibility(targets, {
        includeUntrackedPluginPrompts: true,
        excludePromptToken: shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt
          ? (state.pendingResponse && state.pendingResponse.promptToken || "")
          : ""
      });
    }
    restorePersistedMarks();
    scheduleRestoreBurst();
    syncPanelDecorations();
    pushSidePanelMetadata();
    return {
      ok: true,
      message: shouldShowPluginMainChatMessages()
        ? `已整理当前页面：${state.threads.length} 个提问（主页面显示插件提问已开启）。`
        : `已整理当前页面：${state.threads.length} 个提问，${targets.length} 条临时消息。`
    };
  }

  // Page decorations can change several times per second during capture.
  // Only thread lifecycle transitions publish full snapshots to the panel.
  function syncPanelDecorations() {
    syncMainComposerVisibility();
    syncNativeGenerationControlsVisibility();
    syncProviderPendingResponseState();
    CGQASidebar.refreshThreadList();
    CGQAQuoteHighlights.scheduleLayout();
  }

  function createTurnScanContext() {
    if (!provider || typeof provider.createTurnScanContext !== "function") {
      return null;
    }
    try {
      return provider.createTurnScanContext() || null;
    } catch (error) {
      console.warn("[CGQA] create turn scan context failed", error);
      return null;
    }
  }

  function createResponseTracker(threadId, promptToken, messageIndex) {
    const now = Date.now();
    return {
      threadId,
      promptToken,
      provider,
      phase: "preparing",
      savingCheckpoint: false,
      submissionObserved: false,
      scanContext: null,
      messageIndex: Number.isInteger(messageIndex) ? messageIndex : -1,
      assistantSignature: "",
      assistantTarget: null,
      candidate: null,
      latestText: "",
      latestHtml: "",
      localCaptureMissCount: 0,
      nextFullScanAt: 0,
      localVisibilityMissCount: 0,
      watchTargetSignature: "",
      startedAt: now,
      lastActivityAt: now
    };
  }

  function releasePendingResponse(pending = state.pendingResponse) {
    if (state.pendingResponse !== pending) {
      return false;
    }
    state.pendingResponse = null;
    state.submittingPrompt = false;
    stopPendingCaptureWatcher();
    clearPendingStableTimer();
    clearPendingStreamSaveTimer();
    clearPendingStopWait(pending);
    unlockPanelScrollIfIdle();
    return true;
  }

  function waitForStoppedResponse(pending) {
    return new Promise((resolve) => {
      pending.stopWait = { resolve, timer: setTimeout(() => clearPendingStopWait(pending), 350) };
    });
  }

  function clearPendingStopWait(pending) {
    if (pending && pending.stopWait) {
      const wait = pending.stopWait;
      pending.stopWait = null;
      clearTimeout(wait.timer);
      wait.resolve();
    }
  }

  async function finishPendingResponse(pending, thread, message, status) {
    if (state.pendingResponse !== pending || pending.phase === "finishing") {
      return;
    }
    pending.phase = "finishing";
    stopPendingCaptureWatcher();
    clearPendingStableTimer();
    clearPendingStreamSaveTimer();
    message.status = status;
    thread.updatedAt = Date.now();
    await saveAndRenderThread(thread, { reason: "complete" });
    if (state.pendingResponse !== pending) {
      return;
    }
    await completeProviderPendingResponse(pending);
    if (!releasePendingResponse(pending)) {
      return;
    }
    syncPanelDecorations();
    scheduleDelayedMainChatVisibilitySync();
  }

  function getPendingScanContext() {
    return state.pendingResponse && state.pendingResponse.scanContext || null;
  }

  function getPendingScanContextForVisibility() {
    const tracker = state.pendingResponse;
    if (!tracker || !tracker.scanContext) {
      return null;
    }
    return tracker.localVisibilityMissCount < 4 ? tracker.scanContext : null;
  }

  function recordPendingVisibilityScanResult(result, scanContext) {
    const tracker = state.pendingResponse;
    if (!tracker || !scanContext) {
      return;
    }
    if (result && result.local && result.matched) {
      tracker.localVisibilityMissCount = 0;
      return;
    }
    if (result && result.local) {
      tracker.localVisibilityMissCount += 1;
    }
  }

  function capturePendingAssistantIfReady() {
    const pending = state.pendingResponse;
    if (!pending || pending.phase !== "capturing" || !canRun()) {
      return;
    }

    const thread = getThread(state.pendingResponse.threadId);
    if (!thread) {
      releasePendingResponse(pending);
      syncPanelDecorations();
      return;
    }

    const generating = findTrackedGeneratingMessage(thread, pending);
    if (!generating) {
      releasePendingResponse(pending);
      syncPanelDecorations();
      return;
    }

    const candidate = findPendingAssistantCandidate(thread);
    const responseGenerating = isProviderResponseGenerating(pending.scanContext);
    const usable = candidate && isUsableAssistantAnswer(candidate.text, thread);
    if (responseGenerating) {
      pending.lastActivityAt = Date.now();
    }
    if (!pending.submissionObserved && (usable || responseGenerating)) {
      pending.submissionObserved = true;
    }
    if (!usable) {
      clearPendingStableTimer();
      const failure = getPendingResponseFailure(pending);
      if (failure) {
        if (generating.content === "生成中...") {
          generating.content = failure;
        }
        void finishPendingResponse(pending, thread, generating, "failed");
      }
      return;
    }

    applyStreamingCandidate(thread, generating, candidate);
    scheduleStableCandidateCapture(thread, generating, candidate);
  }

  function applyStreamingCandidate(thread, generating, candidate) {
    const tracker = state.pendingResponse;
    const text = candidate && candidate.text || "";
    if (!tracker || !text || text === thread.quoteText || !isUsableAssistantAnswer(text, thread)) {
      return;
    }

    // A polling tick can observe the exact snapshot already sanitized by the
    // mutation callback. Compare both representations before parsing it again.
    if (text === tracker.latestText && isSameStableCandidate(tracker, getAssistantRecordSignature(candidate), candidate)) {
      return;
    }
    const html = getSafeAssistantHtml(candidate);
    if (text === tracker.latestText && html === tracker.latestHtml) {
      return;
    }

    tracker.latestText = text;
    tracker.latestHtml = html;
    tracker.lastActivityAt = Date.now();
    generating.content = text;
    generating.html = html;
    generating.contentFormat = html ? "html" : "text";
    generating.status = "generating";
    thread.updatedAt = Date.now();
    updateStreamingMessage(thread, generating, createStreamingDisplayUpdate(text, html));
    queueStreamingSave(thread);
  }

  function getSafeAssistantHtml(record) {
    const html = String(record && record.html || "");
    return record && record.htmlSanitized === false ? CGQASanitize.sanitizeMessageHtml(html) : html;
  }

  function flushStreamingCandidate(thread, generating, text, html) {
    const tracker = state.pendingResponse;
    if (!tracker) {
      return;
    }
    tracker.latestText = text || tracker.latestText || "";
    tracker.latestHtml = html || tracker.latestHtml || "";
    generating.content = tracker.latestText;
    updateStreamingMessage(
      thread,
      generating,
      createStreamingDisplayUpdate(generating.content, tracker.latestHtml, {
        htmlSanitized: true
      })
    );
  }

  function createStreamingDisplayUpdate(text, html, options = {}) {
    if (html) {
      return { text, html, htmlSanitized: options.htmlSanitized !== false };
    }
    return { text, markdown: true };
  }

  function updateStreamingMessage(thread, generating, update) {
    const tracker = state.pendingResponse;
    if (!tracker || !thread || thread.threadId !== state.activeThreadId) {
      return;
    }
    const payload = update || generating.content || "";
    if (sidebar && sidebar.isOpen()) {
      if (typeof sidebar.updateStreamingMessage !== "function") {
        renderSavedThread(thread, { reason: "update" });
      } else {
        sidebar.updateStreamingMessage(thread.threadId, tracker.messageIndex, payload);
      }
    }
    if (state.sidePanelConnected) {
      postSidePanelEvent({
        kind: "streamUpdate",
        providerId: state.providerId,
        conversationId: state.conversationId,
        threadId: thread.threadId,
        messageIndex: tracker.messageIndex,
        messageCreatedAt: generating.createdAt,
        update: payload
      });
    }
  }

  function scheduleStableCandidateCapture(thread, generating, candidate) {
    const signature = getAssistantRecordSignature(candidate);
    const pending = state.pendingResponse;
    if (!pending || pending.phase !== "capturing") {
      return;
    }

    const candidateHtml = candidate.html || "";
    const sameCandidate = isSameStableCandidate(pending, signature, candidate);
    if (sameCandidate && state.pendingStableTimer) {
      return;
    }

    pending.candidate = { signature, text: candidate.text, html: candidateHtml };
    clearPendingStableTimer();
    state.pendingStableTimer = setTimeout(async () => {
      state.pendingStableTimer = 0;
      if (state.pendingResponse !== pending || pending.phase !== "capturing" || generating.status !== "generating") {
        return;
      }

      try {
        // Re-read the stream before committing: a new sibling region may have
        // appeared since the last observer callback, or the provider may pause
        // while still generating a structured part of the response.
        const current = findPendingAssistantCandidate(thread);
        if (!current || !isUsableAssistantAnswer(current.text, thread)) {
          return;
        }
        if (!isSameStableCandidate(pending, getAssistantRecordSignature(current), current)
          || isProviderResponseGenerating(pending.scanContext)) {
          applyStreamingCandidate(thread, generating, current);
          scheduleStableCandidateCapture(thread, generating, current);
          return;
        }

        const { result: latest } = await runWithHydratedWidgets(current.turn || null, () => {
          if (!canRun() || state.pendingResponse !== pending || pending.phase !== "capturing" || generating.status !== "generating") {
            return null;
          }
          return findPendingAssistantCandidate(thread, "final");
        }, { force: true });
        if (!canRun() || state.pendingResponse !== pending || pending.phase !== "capturing" || generating.status !== "generating") {
          return;
        }
        if (isProviderResponseGenerating(pending.scanContext)) {
          const resumedCandidate = latest && isUsableAssistantAnswer(latest.text, thread) ? latest : current;
          applyStreamingCandidate(thread, generating, resumedCandidate);
          scheduleStableCandidateCapture(thread, generating, resumedCandidate);
          return;
        }

        const text = latest ? latest.text : current.text;
        if (canCompletePendingResponse(pending, thread, text)) {
          await finalizePendingResponse(thread, generating, latest || null, current, text);
        }
      } catch (error) {
        console.warn("[CGQA] stable candidate capture failed", error);
      }
    }, RESPONSE_STABLE_DELAY_MS);
  }

  function isSameStableCandidate(pending, signature, candidate) {
    return Boolean(
      pending
      && pending.candidate
      && pending.candidate.signature === signature
      && pending.candidate.text === candidate.text
      && (pending.candidate.html || "") === (candidate && candidate.html || "")
    );
  }

  function isProviderResponseStillGenerating() {
    return isProviderResponseGenerating(getPendingScanContext());
  }

  function getPendingResponseFailure(pending) {
    const now = Date.now();
    if (!pending.submissionObserved && now - pending.startedAt > RESPONSE_SUBMISSION_TIMEOUT_MS) {
      return "未检测到主聊天已接收本次追问，请重新发送。";
    }
    // A live generation signal renews this clock even when no text is emitted.
    // Total generation time is not a failure condition.
    if (now - pending.lastActivityAt > RESPONSE_IDLE_TIMEOUT_MS) {
      return "长时间未检测到生成或回复内容，请在主聊天中查看结果。";
    }
    return "";
  }

  function canCompletePendingResponse(pending, thread, text) {
    if (!pending || state.pendingResponse !== pending || pending.phase !== "capturing"
      || !thread || !isUsableAssistantAnswer(text, thread)) {
      return false;
    }
    return true;
  }

  async function finalizePendingResponse(thread, generating, latest, candidate, text) {
    const pending = state.pendingResponse;
    if (!pending || pending.phase !== "capturing") {
      return;
    }
    const finalHtml = getSafeAssistantHtml(latest) || getSafeAssistantHtml(candidate);
    flushStreamingCandidate(thread, generating, text, finalHtml);
    generating.content = text;
    generating.html = finalHtml;
    generating.contentFormat = generating.html ? "html" : "text";
    await finishPendingResponse(pending, thread, generating, "completed");
  }

  function scheduleDelayedMainChatVisibilitySync() {
    clearDelayedMainChatVisibilityTimer();
    if (!shouldHideProviderUiAfterCaptureDelay() || shouldShowPluginMainChatMessages()) {
      return;
    }
    state.delayedMainChatVisibilityTimer = setTimeout(() => {
      state.delayedMainChatVisibilityTimer = 0;
      syncDelayedMainChatVisibility();
    }, DELAYED_MAIN_CHAT_HIDE_MS);
  }

  function syncDelayedMainChatVisibility() {
    if (!state.active || !provider || state.pendingResponse || !shouldHideProviderUiAfterCaptureDelay() || shouldShowPluginMainChatMessages()) {
      return;
    }
    const targets = getMainChatHideTargets();
    syncMainChatVisibility(targets, { includeUntrackedPluginPrompts: true });
  }

  function clearDelayedMainChatVisibilityTimer() {
    if (!state.delayedMainChatVisibilityTimer) {
      return;
    }
    clearTimeout(state.delayedMainChatVisibilityTimer);
    state.delayedMainChatVisibilityTimer = 0;
  }

  function queueStreamingSave(thread) {
    const pending = state.pendingResponse;
    if (!thread || !pending || pending.threadId !== thread.threadId) {
      return;
    }
    state.pendingStreamSaveThreadId = thread.threadId;
    if (state.pendingStreamSaveTimer) {
      return;
    }

    state.pendingStreamSaveTimer = setTimeout(async () => {
      const threadId = state.pendingStreamSaveThreadId;
      state.pendingStreamSaveTimer = 0;
      state.pendingStreamSaveThreadId = "";
      if (state.pendingResponse !== pending || !threadId || state.deletedThreadIds.has(threadId)) {
        return;
      }
      const latestThread = getThread(threadId);
      if (!latestThread || !hasGeneratingMessage(latestThread)) {
        return;
      }

      if (pending.savingCheckpoint) {
        queueStreamingSave(latestThread);
        return;
      }
      pending.savingCheckpoint = true;
      try {
        await CGQAStorage.saveThread(latestThread, getConversationMeta(), {
          allowCreate: false,
          checkpointToken: pending.promptToken
        });
      } catch (error) {
        if (state.pendingResponse === pending) {
          reportRuntimeError("save streaming response failed", error);
        }
      } finally {
        pending.savingCheckpoint = false;
      }
    }, STREAM_SAVE_DELAY_MS);
  }

  function clearPendingStreamSaveTimer() {
    if (state.pendingStreamSaveTimer) {
      clearTimeout(state.pendingStreamSaveTimer);
      state.pendingStreamSaveTimer = 0;
    }
    state.pendingStreamSaveThreadId = "";
  }

  async function completeProviderPendingResponse(responseTracker) {
    const responseProvider = responseTracker && responseTracker.provider;
    if (!responseProvider || !responseProvider.completePendingResponse || state.pendingResponse !== responseTracker) {
      return;
    }
    try {
      await responseProvider.completePendingResponse({
        threadId: responseTracker.threadId,
        promptToken: responseTracker.promptToken
      });
    } catch (error) {
      console.warn("[CGQA] provider pending response cleanup failed", error);
    }
  }

  function findPendingAssistantCandidate(thread, mode = "stream") {
    const tracker = state.pendingResponse;
    if (!tracker) {
      return null;
    }
    const item = getMainChatItemForAssistantMessage(thread, tracker.messageIndex);
    if (!tracker.scanContext?.tailTurn?.isConnected) {
      tracker.scanContext = null;
    }
    const scanContext = tracker.scanContext;
    if (tracker.assistantTarget) {
      const record = readAssistantTarget(tracker.assistantTarget, mode, scanContext);
      if (record && isUsableAssistantAnswer(record.text, thread)) {
        // A stable turn can acquire a more specific message id late in the stream.
        if (!tracker.assistantTarget.messageId && record.messageId) {
          tracker.assistantTarget.messageId = record.messageId;
          tracker.assistantSignature = getAssistantRecordSignature(record);
          rememberMainChatAssistantRecord(item, record);
        }
        return record;
      }
      // Re-validate ownership from lightweight turn records after a node swap,
      // id change, or a switch to a retained/inactive workspace.
      tracker.assistantTarget = null;
      tracker.watchTargetSignature = "";
      bindPendingCaptureObserver(getPendingResponseWatchTarget());
    }

    let record = resolveMainChatAssistantRecord(thread, item, { scanContext, tracker, mode });
    if (!record && scanContext) {
      tracker.localCaptureMissCount += 1;
      const now = Date.now();
      if (mode !== "final" && (tracker.localCaptureMissCount < 4 || now < tracker.nextFullScanAt)) {
        return null;
      }
      tracker.nextFullScanAt = now + PENDING_FULL_SCAN_INTERVAL_MS;
      record = resolveMainChatAssistantRecord(thread, item, { tracker, mode });
      if (record) {
        // A retained workspace can leave the original tail connected forever.
        // The active reply and generation signals now live outside that scope.
        tracker.scanContext = null;
      }
    }
    if (!record) {
      return null;
    }
    tracker.assistantSignature = getAssistantRecordSignature(record);
    tracker.localCaptureMissCount = 0;
    tracker.nextFullScanAt = 0;
    if (/^(message|turn):.+/.test(tracker.assistantSignature)) {
      const { turn, messageId, turnId, index } = record;
      tracker.assistantTarget = { turn, messageId, turnId, index };
      maybeNarrowPendingCaptureWatcher();
    }
    return record;
  }

  function isProviderResponseGenerating(scanContext) {
    if (!provider || typeof provider.isResponseGenerating !== "function") {
      return false;
    }
    try {
      return Boolean(provider.isResponseGenerating(scanContext || null));
    } catch (error) {
      console.warn("[CGQA] response generation state check failed", error);
      return false;
    }
  }

  function startPendingCaptureWatcher() {
    stopPendingCaptureWatcher();
    state.pendingCaptureTimer = setInterval(() => {
      capturePendingAssistantIfReady();
    }, 1000);

    bindPendingCaptureObserver(getPendingResponseWatchTarget());
  }

  function bindPendingCaptureObserver(watchTarget) {
    if (!watchTarget || watchTarget.nodeType !== Node.ELEMENT_NODE || !watchTarget.isConnected) {
      return false;
    }
    if (state.pendingCaptureObserver && state.pendingCaptureWatchTarget === watchTarget) {
      return true;
    }
    if (state.pendingCaptureObserver) {
      state.pendingCaptureObserver.disconnect();
      state.pendingCaptureObserver = null;
      state.pendingCaptureWatchTarget = null;
    }
    try {
      state.pendingCaptureObserver = new MutationObserver(handlePendingMutation);
      state.pendingCaptureObserver.observe(watchTarget, { childList: true, subtree: true, characterData: true });
      state.pendingCaptureWatchTarget = watchTarget;
      return true;
    } catch (error) {
      console.warn("[CGQA] bind pending response watcher failed", error);
      state.pendingCaptureObserver = null;
      state.pendingCaptureWatchTarget = null;
      return false;
    }
  }

  function maybeNarrowPendingCaptureWatcher() {
    const tracker = state.pendingResponse;
    if (
      !tracker
      || !tracker.assistantSignature
      || !provider
      || typeof provider.getAssistantWatchTarget !== "function"
    ) {
      return;
    }
    if (
      tracker.watchTargetSignature === tracker.assistantSignature
      && state.pendingCaptureWatchTarget
      && state.pendingCaptureWatchTarget.isConnected
    ) {
      return;
    }

    try {
      const watchTarget = provider.getAssistantWatchTarget(tracker.assistantSignature, tracker.scanContext, tracker.assistantTarget.turn);
      if (!watchTarget || watchTarget.nodeType !== Node.ELEMENT_NODE || !watchTarget.isConnected) {
        return;
      }
      if (bindPendingCaptureObserver(watchTarget)) {
        tracker.watchTargetSignature = tracker.assistantSignature;
      }
    } catch (error) {
      console.warn("[CGQA] narrow pending response watcher failed", error);
    }
  }

  function getPendingResponseWatchTarget() {
    if (provider && typeof provider.getPendingResponseWatchTarget === "function") {
      try {
        const target = provider.getPendingResponseWatchTarget(getPendingScanContext());
        if (target && target.nodeType === Node.ELEMENT_NODE) {
          return target;
        }
      } catch (error) {
        console.warn("[CGQA] get pending response watch target failed", error);
      }
    }
    return document.body || document.documentElement;
  }

  function stopPendingCaptureWatcher() {
    if (state.pendingCaptureTimer) {
      clearInterval(state.pendingCaptureTimer);
      state.pendingCaptureTimer = 0;
    }
    if (state.pendingCaptureObserver) {
      state.pendingCaptureObserver.disconnect();
      state.pendingCaptureObserver = null;
    }
    state.pendingCaptureWatchTarget = null;
    if (state.pendingCaptureMutationTimer) {
      clearTimeout(state.pendingCaptureMutationTimer);
      state.pendingCaptureMutationTimer = 0;
    }
    clearPendingDecorationTimer();
  }

  function handlePendingMutation() {
    if (!state.pendingResponse) {
      return;
    }

    schedulePendingCapture();
    schedulePendingDecorationSync();
  }

  function schedulePendingCapture() {
    if (state.pendingCaptureMutationTimer) {
      return;
    }
    state.pendingCaptureMutationTimer = setTimeout(() => {
      state.pendingCaptureMutationTimer = 0;
      capturePendingAssistantIfReady();
    }, PENDING_MUTATION_CAPTURE_DELAY_MS);
  }

  function schedulePendingDecorationSync() {
    if (state.pendingDecorationTimer) {
      return;
    }
    state.pendingDecorationTimer = setTimeout(() => {
      state.pendingDecorationTimer = 0;
      if (state.pendingResponse) {
        syncPageDecorations();
      }
    }, PENDING_DECORATION_SYNC_DELAY_MS);
  }

  function clearPendingDecorationTimer() {
    if (!state.pendingDecorationTimer) {
      return;
    }
    clearTimeout(state.pendingDecorationTimer);
    state.pendingDecorationTimer = 0;
  }

  function clearPendingStableTimer() {
    if (!state.pendingStableTimer) {
      return;
    }
    clearTimeout(state.pendingStableTimer);
    state.pendingStableTimer = 0;
  }

  async function refreshAssistantMessage(threadId, messageIndex, options = {}) {
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return;
    }

    const item = getMainChatItemForAssistantMessage(thread, messageIndex);
    const previousSignature = item ? item.assistantSignature : "";
    const previousPromptSignature = item ? item.nativePromptSignature : "";
    const isCurrent = () => canRun() && getThread(threadId) === thread
      && thread.messages[messageIndex] === message && message.status !== "generating";
    const turnRecords = getAllTurnRecords(null);
    const targets = getMainChatAssistantTargets(item, turnRecords);
    if (!targets.length) {
      // A spotlight or a legacy thread may already have a verified source
      // without a persisted main-chat item. Never trust a recycled DOM node.
      const signature = options.sourceSignature || resolvedAssistantSignatures.get(message);
      if (/^(message|turn):.+/.test(signature || "")) {
        const matches = turnRecords.filter((candidate) => candidate.role === "assistant"
          && matchesRecordSignature(candidate, signature));
        if (matches.length === 1) {
          targets.push(matches[0]);
        }
      } else if (options.sourceTurn?.isConnected) {
        const source = turnRecords.find((candidate) => candidate.role === "assistant" && candidate.turn === options.sourceTurn);
        if (source) {
          targets.push(source);
        }
      }
    }

    const captured = new Map();
    const read = (target) => {
      if (!captured.has(target.turn)) {
        captured.set(target.turn, readAssistantTarget(target, "final"));
      }
      return captured.get(target.turn);
    };
    const needsMeasurement = (target) => provider?.hydrateInteractiveWidgets
      && (!provider.hasInteractiveWidgets || provider.hasInteractiveWidgets(target.turn));
    const measure = async (target) => (await runWithHydratedWidgets(target.turn, () => {
      if (!isCurrent()) {
        return null;
      }
      captured.delete(target.turn);
      return read(target);
    }, { force: true })).result;

    const candidates = targets.length > 1
      ? targets.filter((target) => isUsableAssistantAnswer(read(target)?.text, thread))
      : targets;
    if (candidates.length === 1) {
      const target = candidates[0];
      const record = needsMeasurement(target) ? await measure(target) : read(target);
      if (!isCurrent()) {
        return;
      }
      if (record && isUsableAssistantAnswer(record.text, thread)) {
        await commitAssistantRefresh(thread, message, item, record, previousSignature, previousPromptSignature);
        return;
      }
    }

    // Legacy text matching and explicit image selection share a single set
    // of candidates. Only hydrate a legacy widget once its source is unique.
    const assistantRecords = turnRecords.filter((candidate) => candidate.role === "assistant").map(read).filter(Boolean);
    let record = findUniqueRefreshRecordBySavedProse(thread, message, item, { turnRecords, assistantRecords });
    if (record && needsMeasurement(record)) {
      record = await measure(record);
    }
    if (!isCurrent()) {
      return;
    }
    if (!record || !isUsableAssistantAnswer(record.text, thread)) {
      if (!showAssistantRefreshSourcePicker(thread, messageIndex, item, assistantRecords)) {
        notifyUser("未在当前主页面找到对应的原始回复（可能已被折叠或尚未加载）。");
      }
      return;
    }
    await commitAssistantRefresh(thread, message, item, record, previousSignature, previousPromptSignature);
  }

  function normalizeProseForRefreshMatch(text) {
    return String(text || "")
      .replace(/\[(?!交互演示：)[^\]\n]{1,80}\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractRefreshCitationLabels(text) {
    const labels = [];
    const seen = new Set();
    const pattern = /\[(?!交互演示：)([^\]\n]{2,80})\]/g;
    let match = pattern.exec(String(text || ""));
    while (match) {
      const label = match[1].replace(/\s+/g, " ").trim();
      if (label.length >= 2 && !seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
      match = pattern.exec(String(text || ""));
    }
    return labels;
  }

  function stripRefreshCitationLabels(prose, labels) {
    let cleaned = String(prose || "");
    labels.forEach((label) => {
      const pattern = label.split(/\s+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
      if (pattern) {
        cleaned = cleaned.replace(new RegExp(pattern, "g"), " ");
      }
    });
    return cleaned.replace(/\s+/g, " ").trim();
  }

  function isAssistantOwnedByNormalUserTurn(record, allTurnRecords, knownPromptSignatures) {
    if (!Array.isArray(allTurnRecords) || allTurnRecords.length === 0) {
      return false;
    }
    const recordSignature = getAssistantRecordSignature(record);
    const recordIndex = allTurnRecords.findIndex((turnRecord) => {
      if (turnRecord.role !== "assistant") {
        return false;
      }
      if (record.turn && turnRecord.turn === record.turn) {
        return true;
      }
      return /^(message|turn):.+/.test(recordSignature)
        && getAssistantRecordSignature(turnRecord) === recordSignature;
    });
    if (recordIndex <= 0) {
      return false;
    }
    const preceding = allTurnRecords[recordIndex - 1];
    if (!preceding || preceding.role !== "user") {
      return false;
    }
    const userText = String(preceding.text || "");
    if (userText.includes(`${PROMPT_TOKEN_PREFIX}:`)) {
      return false;
    }
    const userSignature = getAssistantRecordSignature(preceding);
    if (/^(message|turn):.+/.test(userSignature) && knownPromptSignatures.has(userSignature)) {
      return false;
    }
    return true;
  }

  function matchesOrderedOutsideWidgetProse(outsideText, savedProse, recordLabels = []) {
    const normalizedOutside = normalizeProseForRefreshMatch(outsideText);
    if (normalizedOutside.length < 40) {
      return false;
    }
    const haystack = recordLabels.length > 0
      ? stripRefreshCitationLabels(savedProse, recordLabels)
      : savedProse;
    const segments = String(outsideText || "")
      .split(/\n{2,}/)
      .map((part) => normalizeProseForRefreshMatch(part))
      .filter((part) => part.length >= 12);
    if (!segments.length) {
      return haystack.includes(normalizedOutside);
    }
    let cursor = 0;
    let matchedChars = 0;
    for (const seg of segments) {
      const idx = haystack.indexOf(seg, cursor);
      if (idx < 0) {
        return false;
      }
      cursor = idx + seg.length;
      matchedChars += seg.length;
    }
    return matchedChars >= 40;
  }

  function findUniqueRefreshRecordBySavedProse(thread, message, item, options = {}) {
    if (!message || message.status === "failed" || message.content === "生成中...") {
      return null;
    }
    const savedProse = normalizeProseForRefreshMatch(message.content);
    const minExactLength = savedProse.includes("[交互演示：") ? 10 : 24;
    if (savedProse.length < minExactLength) {
      return null;
    }
    const allMainItems = state.threads.flatMap(getMainChatItems);
    const claimed = new Set(allMainItems
      .filter((other) => other !== item).map((other) => other.assistantSignature).filter(Boolean));
    const knownPromptSignatures = new Set(allMainItems
      .map((other) => other.nativePromptSignature).filter(Boolean));
    const allTurnRecords = options.turnRecords || getAllTurnRecords(null);
    const assistantRecords = options.assistantRecords || getAssistantMessageRecords(null, {mode: "final"});
    const matches = assistantRecords.filter((record) => {
      const signature = getAssistantRecordSignature(record);
      if (!/^(message|turn):.+/.test(signature) || claimed.has(signature) || !isUsableAssistantAnswer(record.text, thread)) {
        return false;
      }
      if (isAssistantOwnedByNormalUserTurn(record, allTurnRecords, knownPromptSignatures)) {
        return false;
      }
      const recordProse = normalizeProseForRefreshMatch(record.text);
      const recordLabels = extractRefreshCitationLabels(record.text);
      if (recordProse.length >= minExactLength) {
        if (recordProse === savedProse) {
          return true;
        }
        if (recordLabels.length > 0 && stripRefreshCitationLabels(savedProse, recordLabels) === recordProse) {
          return true;
        }
      }
      if (Array.isArray(record.legacyMatchTexts) && record.legacyMatchTexts.length > 0) {
        const matchedLegacy = record.legacyMatchTexts.some((altText) => {
          const altProse = normalizeProseForRefreshMatch(altText);
          if (altProse.length < 24) {
            return false;
          }
          if (altProse === savedProse) {
            return true;
          }
          const altLabels = extractRefreshCitationLabels(altText);
          return altLabels.length > 0 && stripRefreshCitationLabels(savedProse, altLabels) === altProse;
        });
        if (matchedLegacy) {
          return true;
        }
      }
      if (record.proseOutsideWidgets && matchesOrderedOutsideWidgetProse(record.proseOutsideWidgets, savedProse, recordLabels)) {
        return true;
      }
      return false;
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function isWidgetPlaceholderOnlyHtml(html) {
    const raw = String(html || "");
    return raw.includes("cgqa-rich-widget") && raw.includes("cgqa-rich-placeholder") && !raw.includes("cgqa-rich-widget-stage");
  }

  function isDegenerateWidgetStageHtml(html) {
    const raw = String(html || "");
    if (!raw.includes("cgqa-rich-widget-stage") || !raw.includes("<svg")) {
      return false;
    }
    if (/\\text\{/.test(raw)) {
      return true;
    }
    const vbMatch = raw.match(/viewBox=["']\s*[+-]?[\d.]+\s+[+-]?[\d.]+\s+([+-]?[\d.]+)\s+([+-]?[\d.]+)\s*["']/i);
    if (vbMatch) {
      const vbW = Number(vbMatch[1]);
      const vbH = Number(vbMatch[2]);
      if ((Number.isFinite(vbW) && vbW < 120) || (Number.isFinite(vbH) && vbH < 48)) {
        return true;
      }
    }
    return false;
  }

  function hasRenderedWidgetStageHtml(html) {
    const raw = String(html || "");
    return raw.includes("cgqa-rich-widget") && raw.includes("cgqa-rich-widget-stage") && !isDegenerateWidgetStageHtml(raw);
  }

  function messageNeedsWidgetUpgrade(message) {
    if (!message || message.role !== "assistant"
      || (message.status !== "completed" && message.status !== "interrupted")) {
      return false;
    }
    if (state.checkedWidgetUpgradeMessages.has(message)) {
      return false;
    }
    const html = String(message.html || "");
    if (!html.includes("cgqa-rich-widget") || isWidgetPlaceholderOnlyHtml(html) || isDegenerateWidgetStageHtml(html)) {
      return true;
    }
    return !html.includes("cgqa-rich-widget-controls") && !state.attemptedWidgetControlUpgrades.has(message);
  }

  function clearWidgetUpgradeTimers() {
    state.widgetUpgradeTimers.forEach((timerId) => clearTimeout(timerId));
    state.widgetUpgradeTimers.clear();
  }

  async function runWithHydratedWidgets(targetTurn, callback, options = {}) {
    if (provider && typeof provider.hydrateInteractiveWidgets === "function") {
      let called = false;
      let result;
      const hydrated = await provider.hydrateInteractiveWidgets(targetTurn, async (didHydrate) => {
        called = true;
        result = await callback(Boolean(didHydrate));
      }, options);
      if (!called) {
        result = await callback(Boolean(hydrated));
      }
      return { hydrated: Boolean(hydrated), result };
    }
    return { hydrated: false, result: await callback(false) };
  }

  function upgradeLegacyWidgetMessagesInMemory(thread, options = {}) {
    if (!thread || !Array.isArray(thread.messages) || state.pendingResponse
      || !provider || typeof provider.hasInteractiveWidgets !== "function") {
      return false;
    }
    try {
      if (!provider.hasInteractiveWidgets()) {
        return false;
      }
      const candidates = [];
      thread.messages.forEach((message, messageIndex) => {
        if (messageNeedsWidgetUpgrade(message)) {
          candidates.push({ message, messageIndex });
        }
      });
      if (!candidates.length) {
        return false;
      }
      // Compute turn records and ONLY interactive-widget assistant records ONCE
      // across all candidate messages (never re-extract the whole conversation per message).
      const turnRecords = getAllTurnRecords(null);
      const widgetAssistantRecords = getAssistantMessageRecords(null, {
        mode: "final",
        onlyInteractiveWidgetTurns: true
      });
      const postHydration = Boolean(options && options.postHydration);
      const existingTurnSignatures = new Set(
        turnRecords
          .filter((record) => record.role === "assistant")
          .map(getAssistantRecordSignature)
          .filter(Boolean)
      );
      let upgraded = false;
      for (const { message, messageIndex } of candidates) {
        const item = getMainChatItemForAssistantMessage(thread, messageIndex);
        const record = widgetAssistantRecords.length > 0
          ? (
            (item && resolveMainChatAssistantRecord(thread, item, {
              mode: "final",
              turnRecords,
              assistantRecords: widgetAssistantRecords
            }))
            || findUniqueRefreshRecordBySavedProse(thread, message, item, {
              turnRecords,
              assistantRecords: widgetAssistantRecords
            })
          )
          : null;
        const existingHtml = String(message.html || "");
        const existingHasWidget = existingHtml.includes("cgqa-rich-widget");
        const existingHasControls = existingHtml.includes("cgqa-rich-widget-controls");
        const nextHtml = String(record && record.html || "");
        const nextHasControls = nextHtml.includes("cgqa-rich-widget-controls");
        const improves = existingHasWidget
          ? hasRenderedWidgetStageHtml(nextHtml) && (
            isWidgetPlaceholderOnlyHtml(existingHtml)
            || isDegenerateWidgetStageHtml(existingHtml)
            || (!existingHasControls && nextHasControls)
          )
          : nextHtml.includes("cgqa-rich-widget");
        if (!record || !record.text || !improves) {
          if (record && existingHasWidget && hasRenderedWidgetStageHtml(existingHtml) && !existingHasControls && !nextHasControls) {
            state.attemptedWidgetControlUpgrades.add(message);
          } else if (!existingHasWidget && !record) {
            const turnPresentInDom = Boolean(
              item && (
                (item.assistantSignature && existingTurnSignatures.has(item.assistantSignature))
                || (item.promptToken && findLastPromptUserRecordIndex(turnRecords, item.promptToken) >= 0)
              )
            );
            if (turnPresentInDom || postHydration) {
              state.checkedWidgetUpgradeMessages.add(message);
            }
          } else if (postHydration && existingHasWidget && hasRenderedWidgetStageHtml(existingHtml) && existingHasControls) {
            state.checkedWidgetUpgradeMessages.add(message);
          }
          continue;
        }
        if (item) {
          rememberMainChatAssistantRecord(item, record);
        }
        rememberMessageAssistantSignature(message, record);
        message.content = record.text;
        message.html = nextHtml;
        message.contentFormat = "html";
        if (hasRenderedWidgetStageHtml(nextHtml) && nextHasControls) {
          state.checkedWidgetUpgradeMessages.add(message);
        }
        upgraded = true;
      }
      if (upgraded) {
        thread.updatedAt = Date.now();
      }
      return upgraded;
    } catch (error) {
      console.warn("[CGQA] legacy widget upgrade failed", error);
      return false;
    }
  }

  function applyUpgradedWidgetThread(threadId, thread) {
    if (!canRun() || state.pendingResponse) {
      return;
    }
    const currentThread = getThread(threadId);
    if (!currentThread || currentThread !== thread) {
      return;
    }
    if (hasThreadStarted(currentThread)) {
      CGQAStorage.saveThread(currentThread, getConversationMeta(), { allowCreate: false }).catch((error) => {
        reportRuntimeError("save hydrated widget thread failed", error);
      });
    }
    if (state.activeThreadId === threadId) {
      renderSidebarThread(currentThread, { reason: "update", preserveInput: true });
    } else {
      pushSidePanelSnapshot("update");
    }
  }

  function scheduleAsyncWidgetUpgrade(thread) {
    if (!thread || !thread.threadId || state.pendingResponse || !canRun()
      || !provider || typeof provider.hasInteractiveWidgets !== "function"
      || typeof provider.hydrateInteractiveWidgets !== "function"
      || state.pendingAsyncWidgetUpgrades.has(thread.threadId)
      || state.widgetUpgradeTimers.has(thread.threadId)) {
      return;
    }
    if (!Array.isArray(thread.messages) || !thread.messages.some(messageNeedsWidgetUpgrade)) {
      return;
    }
    if (!provider.hasInteractiveWidgets()) {
      return;
    }
    const threadId = thread.threadId;
    const timerId = setTimeout(() => {
      state.widgetUpgradeTimers.delete(threadId);
      if (!canRun() || state.pendingResponse) {
        return;
      }
      const currentThread = getThread(threadId);
      if (!currentThread || currentThread !== thread) {
        return;
      }
      if (upgradeLegacyWidgetMessagesInMemory(currentThread, { postHydration: false })) {
        applyUpgradedWidgetThread(threadId, currentThread);
      }
      if (!currentThread.messages.some(messageNeedsWidgetUpgrade)) {
        return;
      }
      state.pendingAsyncWidgetUpgrades.add(threadId);
      runWithHydratedWidgets(null, () => {
        if (!canRun() || state.pendingResponse) {
          return false;
        }
        const latestThread = getThread(threadId);
        if (!latestThread || latestThread !== thread) {
          return false;
        }
        return upgradeLegacyWidgetMessagesInMemory(latestThread, { postHydration: true });
      }).then(({ result: upgraded }) => {
        if (upgraded) {
          applyUpgradedWidgetThread(threadId, thread);
        }
      }).catch((error) => {
        console.warn("[CGQA] async widget upgrade failed", error);
      }).finally(() => {
        state.pendingAsyncWidgetUpgrades.delete(threadId);
      });
    }, 0);
    state.widgetUpgradeTimers.set(threadId, timerId);
  }

  function showAssistantRefreshSourcePicker(thread, messageIndex, item, assistantRecords) {
    if (!sidebar || state.activeThreadId !== thread.threadId) {
      return false;
    }
    const claimed = new Set(state.threads.flatMap(getMainChatItems)
      .filter((other) => other !== item).map((other) => other.assistantSignature).filter(Boolean));
    const records = assistantRecords.filter((record) =>
      record.responseKind === "generated-image" && isUsableAssistantAnswer(record.text, thread)
        && /^(message|turn):.+/.test(getAssistantRecordSignature(record))
        && !claimed.has(getAssistantRecordSignature(record)));
    const sources = records.map((record) => ({key: getAssistantRecordSignature(record), text: record.text, html: getSafeAssistantHtml(record)}))
      .filter((source) => /<img(?:\s|>)/i.test(source.html));
    const currentMessage = thread.messages[messageIndex];
    if (isRenderedInSidePanel() && sources.length > 0) {
      state.pendingReplySourceAction = {
        threadId: thread.threadId,
        messageIndex,
        item,
        currentMessage
      };
      return postSidePanelEvent({
        kind: "replySourcePicker",
        threadId: thread.threadId,
        messageIndex,
        sources
      });
    }
    const currentSidebar = sidebar;
    return currentSidebar.showReplySourcePicker(thread.threadId, sources, async (signature) => {
      if (sidebar !== currentSidebar || state.activeThreadId !== thread.threadId || getThread(thread.threadId) !== thread
        || thread.messages[messageIndex] !== currentMessage || currentMessage.status === "generating") {
        return;
      }
      const record = findAssistantRecordBySignature(signature, null, {mode: "final"});
      if (!record || !isUsableAssistantAnswer(record.text, thread)) {
        notifyUser("这张图片已不在主页面，请重新获取。");
        return;
      }
      await commitAssistantRefresh(
        thread,
        currentMessage,
        item,
        record,
        item ? item.assistantSignature : "",
        item ? item.nativePromptSignature : ""
      );
    });
  }

  async function handleChooseSidePanelReplySource(threadId, messageIndex, signature) {
    const pending = state.pendingReplySourceAction;
    state.pendingReplySourceAction = null;
    if (!pending || pending.threadId !== threadId || pending.messageIndex !== messageIndex) {
      return;
    }
    const thread = getThread(threadId);
    if (!thread || state.activeThreadId !== threadId
      || thread.messages[messageIndex] !== pending.currentMessage
      || pending.currentMessage.status === "generating") {
      return;
    }
    const record = findAssistantRecordBySignature(signature, null, { mode: "final" });
    if (!record || !isUsableAssistantAnswer(record.text, thread)) {
      notifyUser("这张图片已不在主页面，请重新获取。");
      return;
    }
    await commitAssistantRefresh(
      thread,
      pending.currentMessage,
      pending.item,
      record,
      pending.item ? pending.item.assistantSignature : "",
      pending.item ? pending.item.nativePromptSignature : ""
    );
  }

  async function commitAssistantRefresh(thread, message, item, record, previousSignature, previousPromptSignature) {
    if (item) {
      rememberMainChatAssistantRecord(item, record);
    }
    rememberMessageAssistantSignature(message, record);
    const nextHtml = record.html || "";
    const unchanged = message.content === record.text && (message.html || "") === nextHtml;
    if (unchanged) {
      if (item && (item.assistantSignature !== previousSignature || item.nativePromptSignature !== previousPromptSignature)) {
        thread.updatedAt = Date.now();
        await saveAndRenderThread(thread, {reason: "complete"});
      }
      syncPageDecorations();
      notifyUser("当前回复已是最新。");
      return;
    }

    message.content = record.text;
    message.html = nextHtml;
    message.contentFormat = nextHtml ? "html" : "text";
    message.status = "completed";
    thread.updatedAt = Date.now();
    await saveAndRenderThread(thread, { reason: "complete" });
    syncPageDecorations();
    notifyUser("已重新获取回复。");
  }

  function openExternalUrl(url) {
    let safeUrl = "";
    try {
      const parsed = new URL(String(url || "").trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        safeUrl = parsed.href;
      }
    } catch (_error) {
      safeUrl = "";
    }
    if (!safeUrl) {
      return false;
    }
    if (globalThis.chrome && chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
      try {
        chrome.runtime.sendMessage({ type: "CGQA_OPEN_EXTERNAL_URL", url: safeUrl }, (response) => {
          if (chrome.runtime.lastError || (response && response.ok === false)) {
            window.open(safeUrl, "_blank", "noopener,noreferrer");
          }
        });
        return true;
      } catch (_error) {
        // Fall through to window.open.
      }
    }
    window.open(safeUrl, "_blank", "noopener,noreferrer");
    return true;
  }

  function normalizeCitationLabelForMatch(text) {
    return String(text || "").replace(/\s+/g, " ").trim().replace(/\s*(\+\d+)$/, " $1").trim().toLowerCase();
  }

  function upgradeSavedCitationHref(message, citationInfo, primaryLink) {
    if (!message || !message.html || !primaryLink || !primaryLink.href
      || !globalThis.CGQASanitize || typeof CGQASanitize.sanitizeMessageHtml !== "function") {
      return false;
    }
    const container = document.createElement("div");
    container.innerHTML = message.html;
    const pills = [...container.querySelectorAll(".cgqa-rich-citation")];
    if (!pills.length) {
      return false;
    }
    const targetIndex = Number.isInteger(citationInfo && citationInfo.citationIndex) ? citationInfo.citationIndex : -1;
    const targetLabel = normalizeCitationLabelForMatch(citationInfo && citationInfo.label);
    let targetPill = null;
    if (targetIndex >= 0 && targetIndex < pills.length && pills[targetIndex].tagName === "SPAN") {
      const atLabel = normalizeCitationLabelForMatch(pills[targetIndex].textContent);
      if (!targetLabel || atLabel === targetLabel) {
        targetPill = pills[targetIndex];
      }
    }
    if (!targetPill && targetLabel) {
      targetPill = pills.find((node) => node.tagName === "SPAN" && normalizeCitationLabelForMatch(node.textContent) === targetLabel) || null;
    }
    if (!targetPill) {
      return false;
    }
    const anchor = document.createElement("a");
    anchor.className = "cgqa-rich-citation";
    anchor.href = primaryLink.href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    if (primaryLink.title || primaryLink.domain) {
      anchor.title = primaryLink.title || primaryLink.domain;
    }
    anchor.append(...Array.from(targetPill.childNodes));
    targetPill.replaceWith(anchor);
    const nextHtml = CGQASanitize.sanitizeMessageHtml(container.innerHTML);
    if (!nextHtml || nextHtml === message.html) {
      return false;
    }
    message.html = nextHtml;
    message.contentFormat = "html";
    return true;
  }

  async function openAssistantCitation(threadId, messageIndex, citationInfo = {}, options = {}) {
    if (!canRun()) {
      return { ok: false, links: [] };
    }
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return { ok: false, links: [] };
    }
    if (!provider || typeof provider.resolveCitationLinks !== "function") {
      notifyUser("当前站点暂不支持解析未展开的引用链接。");
      return { ok: false, links: [] };
    }

    const item = getMainChatItemForAssistantMessage(thread, messageIndex);
    const record = (item && resolveMainChatAssistantRecord(thread, item, { mode: "final" }))
      || resolveRememberedAssistantRecord(thread, message, { mode: "final" })
      || findUniqueRefreshRecordBySavedProse(thread, message, item);
    if (!record || !record.turn) {
      notifyUser("未在当前主页面找到对应的原始回复，无法获取引用链接。");
      return { ok: false, links: [] };
    }

    let resolved = null;
    try {
      resolved = await provider.resolveCitationLinks(record.turn, citationInfo);
    } catch (_error) {
      resolved = null;
    }
    if (!canRun() || getThread(threadId) !== thread || thread.messages[messageIndex] !== message) {
      return { ok: false, links: [] };
    }
    const links = resolved && resolved.ok && Array.isArray(resolved.links) ? resolved.links : [];
    if (!links.length) {
      notifyUser("暂未从原页面获取到该引用的跳转链接，请在主页面查看来源。");
      return { ok: false, links: [] };
    }

    if (item) {
      rememberMainChatAssistantRecord(item, record);
    }
    rememberMessageAssistantSignature(message, record);
    const upgraded = upgradeSavedCitationHref(message, citationInfo, links[0]);

    if (links.length === 1) {
      openExternalUrl(links[0].href);
      if (upgraded) {
        thread.updatedAt = Date.now();
        await saveAndRenderThread(thread, { reason: "update", preserveInput: true });
      }
      return { ok: true, opened: true, links };
    }

    if (upgraded) {
      thread.updatedAt = Date.now();
      try {
        await CGQAStorage.saveThread(thread, getConversationMeta(), { allowCreate: false });
      } catch (error) {
        reportRuntimeError("save citation link failed", error);
      }
      if (!canRun()) {
        return { ok: false, links: [] };
      }
    }
    if (options.source === "sidepanel") {
      postSidePanelEvent({
        kind: "citationSources",
        threadId,
        messageIndex,
        citationIndex: citationInfo.citationIndex,
        label: citationInfo.label || "",
        links
      });
    }
    return { ok: true, opened: false, links };
  }

  function closeActiveWidgetSpotlight() {
    if (provider && typeof provider.closeInteractiveWidgetSpotlight === "function") {
      provider.closeInteractiveWidgetSpotlight();
    }
  }

  function releaseActiveWidgetWarmLease() {
    const lease = state.activeWidgetWarmLease;
    state.activeWidgetWarmLease = null;
    if (!lease) {
      return;
    }
    if (lease.timerId) {
      clearTimeout(lease.timerId);
      lease.timerId = 0;
    }
    if (typeof lease.releaseLease === "function") {
      try {
        lease.releaseLease();
      } catch (_error) {
        // Ignore warm lease release errors.
      }
    }
  }

  function touchActiveWidgetWarmLease(turn) {
    if (!turn || !turn.isConnected || !provider || typeof provider.holdInteractiveWidgetMeasureHost !== "function") {
      return false;
    }
    const existing = state.activeWidgetWarmLease;
    if (existing && existing.turn === turn) {
      if (existing.timerId) {
        clearTimeout(existing.timerId);
      }
      existing.timerId = setTimeout(() => {
        if (state.activeWidgetWarmLease === existing && !state.activeWidgetStream && !state.widgetInteractInFlight) {
          releaseActiveWidgetWarmLease();
        }
      }, WIDGET_WARM_LEASE_IDLE_MS);
      return false;
    }
    releaseActiveWidgetWarmLease();
    const releaseLease = provider.holdInteractiveWidgetMeasureHost(turn);
    const nextLease = {
      turn,
      releaseLease,
      timerId: 0
    };
    nextLease.timerId = setTimeout(() => {
      if (state.activeWidgetWarmLease === nextLease && !state.activeWidgetStream && !state.widgetInteractInFlight) {
        releaseActiveWidgetWarmLease();
      }
    }, WIDGET_WARM_LEASE_IDLE_MS);
    state.activeWidgetWarmLease = nextLease;
    return true;
  }

  function commitPendingWidgetHtmlChanges() {
    if (!state.pendingWidgetHtmlCommits.size) {
      return false;
    }
    let committed = false;
    const entries = [...state.pendingWidgetHtmlCommits.values()];
    state.pendingWidgetHtmlCommits.clear();
    for (const entry of entries) {
      if (!entry || !entry.thread || !entry.message || !entry.safeWidgetHtml) {
        continue;
      }
      if (getThread(entry.thread.threadId) !== entry.thread || entry.thread.messages[entry.messageIndex] !== entry.message) {
        continue;
      }
      const nextMessageHtml = replaceWidgetInMessageHtml(entry.message.html || "", entry.widgetIndex, entry.safeWidgetHtml);
      if (nextMessageHtml && nextMessageHtml !== entry.message.html) {
        entry.message.html = nextMessageHtml;
        entry.message.contentFormat = "html";
        entry.thread.updatedAt = Date.now();
        committed = true;
      }
    }
    return committed;
  }

  function clearPendingWidgetSaveTimer() {
    if (state.pendingWidgetSaveTimer) {
      clearTimeout(state.pendingWidgetSaveTimer);
      state.pendingWidgetSaveTimer = 0;
    }
    state.pendingWidgetSaveThreadId = "";
  }

  function flushPendingWidgetThreadSave() {
    commitPendingWidgetHtmlChanges();
    const threadId = state.pendingWidgetSaveThreadId;
    clearPendingWidgetSaveTimer();
    if (!threadId || !canRun()) {
      return;
    }
    const thread = getThread(threadId);
    if (!thread || !hasThreadStarted(thread)) {
      return;
    }
    CGQAStorage.saveThread(thread, getConversationMeta(), { allowCreate: false }).catch((error) => {
      reportRuntimeError("save interactive widget thread failed", error);
    });
  }

  function scheduleWidgetThreadSave(thread) {
    if (!thread || !thread.threadId || !hasThreadStarted(thread) || !canRun()) {
      return;
    }
    if (state.pendingWidgetSaveThreadId && state.pendingWidgetSaveThreadId !== thread.threadId) {
      flushPendingWidgetThreadSave();
    }
    clearPendingWidgetSaveTimer();
    state.pendingWidgetSaveThreadId = thread.threadId;
    state.pendingWidgetSaveTimer = setTimeout(() => {
      flushPendingWidgetThreadSave();
    }, WIDGET_SAVE_DEBOUNCE_MS);
  }

  function findWidgetElementInContainer(container, widgetIndex) {
    const allWidgets = [...container.querySelectorAll(".cgqa-rich-widget")];
    if (!allWidgets.length) {
      return null;
    }
    const byAttr = allWidgets.find((card) => Number(card.getAttribute("data-cgqa-widget-index")) === widgetIndex);
    if (byAttr) {
      return byAttr;
    }
    return Number.isInteger(widgetIndex) && widgetIndex >= 0 && widgetIndex < allWidgets.length
      ? allWidgets[widgetIndex]
      : allWidgets[0];
  }

  function replaceWidgetInMessageHtml(messageHtml, widgetIndex, safeWidgetHtml) {
    if (!messageHtml || !safeWidgetHtml) {
      return String(messageHtml || "");
    }
    const container = document.createElement("div");
    container.innerHTML = messageHtml;
    const targetCard = findWidgetElementInContainer(container, widgetIndex);
    if (!targetCard) {
      return String(messageHtml || "");
    }
    const incoming = document.createElement("div");
    incoming.innerHTML = safeWidgetHtml;
    const incomingCard = incoming.querySelector(".cgqa-rich-widget");
    if (!incomingCard) {
      return String(messageHtml || "");
    }
    targetCard.replaceWith(incomingCard);
    return container.innerHTML.trim();
  }

  function extractWidgetCardHtmlFromMessageHtml(messageHtml, widgetIndex) {
    if (!messageHtml) {
      return "";
    }
    const container = document.createElement("div");
    container.innerHTML = messageHtml;
    const targetCard = findWidgetElementInContainer(container, widgetIndex);
    return targetCard ? targetCard.outerHTML : "";
  }

  function pushInteractiveWidgetUpdateToUi(threadId, messageIndex, widgetIndex, safeWidgetHtml, options = {}) {
    if (state.activeThreadId !== threadId || !safeWidgetHtml) {
      return;
    }
    if (isRenderedInSidePanel()) {
      postSidePanelEvent({
        kind: "widgetUpdate",
        providerId: state.providerId,
        conversationId: state.conversationId,
        threadId,
        messageIndex,
        widgetIndex,
        widgetHtml: safeWidgetHtml,
        playing: Boolean(options.playing),
        forcedPlayingControl: options.forcedPlayingControl || null
      });
      return;
    }
    if (sidebar && typeof sidebar.updateInteractiveWidget === "function") {
      sidebar.updateInteractiveWidget(threadId, messageIndex, widgetIndex, safeWidgetHtml, {
        sanitized: true,
        playing: Boolean(options.playing),
        forcedPlayingControl: options.forcedPlayingControl || null
      });
    }
  }

  function applyInteractiveWidgetUpdate(thread, message, messageIndex, widgetIndex, rawWidgetHtml, options = {}) {
    if (!thread || !message || !rawWidgetHtml
      || !globalThis.CGQASanitize || typeof CGQASanitize.sanitizeMessageHtml !== "function") {
      return "";
    }
    const safeWidgetHtml = options.alreadySanitized
      ? String(rawWidgetHtml)
      : CGQASanitize.sanitizeMessageHtml(rawWidgetHtml);
    if (!safeWidgetHtml) {
      return "";
    }
    const commitKey = `${thread.threadId}:${messageIndex}:${widgetIndex}`;
    state.pendingWidgetHtmlCommits.set(commitKey, {
      thread,
      message,
      messageIndex,
      widgetIndex,
      safeWidgetHtml
    });
    scheduleWidgetThreadSave(thread);
    pushInteractiveWidgetUpdateToUi(thread.threadId, messageIndex, widgetIndex, safeWidgetHtml, options);
    return safeWidgetHtml;
  }

  function reconcileInteractiveWidgetFromSaved(thread, message, messageIndex, widgetIndex) {
    commitPendingWidgetHtmlChanges();
    const savedWidgetHtml = extractWidgetCardHtmlFromMessageHtml(message && message.html || "", widgetIndex);
    if (!savedWidgetHtml) {
      return;
    }
    const safeWidgetHtml = globalThis.CGQASanitize && typeof CGQASanitize.sanitizeMessageHtml === "function"
      ? CGQASanitize.sanitizeMessageHtml(savedWidgetHtml)
      : savedWidgetHtml;
    if (safeWidgetHtml) {
      pushInteractiveWidgetUpdateToUi(thread.threadId, messageIndex, widgetIndex, safeWidgetHtml, {
        playing: false,
        forcedPlayingControl: null
      });
    }
  }

  function cancelWidgetSample(stream) {
    if (stream.sampleTimerId) {
      clearTimeout(stream.sampleTimerId);
      stream.sampleTimerId = 0;
    }
    if (stream.sampleRafId) {
      cancelAnimationFrame(stream.sampleRafId);
      stream.sampleRafId = 0;
    }
  }

  function stopActiveWidgetStream(options = {}) {
    const stream = state.activeWidgetStream;
    state.activeWidgetStream = null;
    if (stream) {
      if (stream.timerId) {
        clearInterval(stream.timerId);
        stream.timerId = 0;
      }
      if (stream.stepTimerId) {
        clearTimeout(stream.stepTimerId);
        stream.stepTimerId = 0;
      }
      cancelWidgetSample(stream);
      if (typeof stream.disconnectObserver === "function") {
        try {
          stream.disconnectObserver();
        } catch (_error) {
          // Ignore observer disconnect errors.
        }
      }
      if (options.pauseHost && stream.mode === "native" && stream.turn && stream.turn.isConnected
        && provider && typeof provider.pauseInteractiveWidget === "function") {
        try {
          provider.pauseInteractiveWidget(stream.turn, {
            widgetIndex: stream.widgetIndex,
            widgetType: stream.widgetType
          });
        } catch (_error) {
          // Ignore host pause errors during stream teardown.
        }
      }
      if (options.restoreButtonUi && stream.mode === "step-driver" && stream.lastSafeWidgetHtml) {
        pushInteractiveWidgetUpdateToUi(stream.threadId, stream.messageIndex, stream.widgetIndex, stream.lastSafeWidgetHtml, {
          playing: false,
          forcedPlayingControl: null
        });
      }
      if (typeof stream.releaseLease === "function") {
        try {
          stream.releaseLease();
        } catch (_error) {
          // Ignore offscreen lease release errors.
        }
      }
      if (stream.turn && stream.turn.isConnected && state.activeThreadId === stream.threadId && !options.skipWarm) {
        touchActiveWidgetWarmLease(stream.turn);
      }
    }
    if (options.persist) {
      flushPendingWidgetThreadSave();
    }
  }

  function startActiveWidgetStream(thread, message, messageIndex, widgetInfo, turn, streamOptions = {}) {
    if (!canRun() || !provider || typeof provider.captureInteractiveWidgetSnapshot !== "function"
      || !turn || !turn.isConnected || state.activeThreadId !== thread.threadId) {
      return;
    }
    stopActiveWidgetStream({ persist: false, pauseHost: false, skipWarm: true });
    const releaseLease = typeof provider.holdInteractiveWidgetMeasureHost === "function"
      ? provider.holdInteractiveWidgetMeasureHost(turn)
      : () => {};
    const mode = streamOptions.mode === "step-driver" ? "step-driver" : "native";
    const now = Date.now();
    const forcedPlayingControl = mode === "step-driver" && Number.isInteger(streamOptions.playOptionIndex) && streamOptions.playOptionIndex >= 0
      ? {
        controlIndex: Number.isInteger(streamOptions.playControlIndex) ? streamOptions.playControlIndex : 0,
        optionIndex: streamOptions.playOptionIndex,
        label: "Pause"
      }
      : null;

    const stream = {
      mode,
      threadId: thread.threadId,
      thread,
      message,
      messageIndex,
      widgetIndex: Number.isInteger(widgetInfo.widgetIndex) ? widgetInfo.widgetIndex : 0,
      widgetType: String(widgetInfo.widgetType || ""),
      turn,
      releaseLease,
      disconnectObserver: null,
      lastKey: String(streamOptions.initialKey || ""),
      initialStageHash: String(streamOptions.initialStageHash || ""),
      lastSafeWidgetHtml: String(streamOptions.initialSafeWidgetHtml || ""),
      playControlIndex: Number.isInteger(streamOptions.playControlIndex) ? streamOptions.playControlIndex : 0,
      playOptionIndex: Number.isInteger(streamOptions.playOptionIndex) ? streamOptions.playOptionIndex : -1,
      forcedPlayingControl,
      sawStageAdvance: false,
      stepCount: 0,
      consecutiveMisses: 0,
      lastSampleAt: 0,
      quietFrame: false,
      lastChangeAt: now,
      startedAt: now,
      timerId: 0,
      stepTimerId: 0,
      sampleTimerId: 0,
      sampleRafId: 0,
      stepping: false
    };
    state.activeWidgetStream = stream;

    const isStreamStillValid = () => {
      return state.activeWidgetStream === stream
        && canRun()
        && !state.pendingResponse
        && state.activeThreadId === stream.threadId
        && getThread(stream.threadId) === stream.thread
        && stream.thread.messages[stream.messageIndex] === stream.message
        && stream.turn.isConnected;
    };

    if (mode === "step-driver") {
      if (stream.lastSafeWidgetHtml && stream.forcedPlayingControl) {
        pushInteractiveWidgetUpdateToUi(stream.threadId, stream.messageIndex, stream.widgetIndex, stream.lastSafeWidgetHtml, {
          playing: true,
          forcedPlayingControl: stream.forcedPlayingControl
        });
      }
      const scheduleStepTick = (delayMs) => {
        if (state.activeWidgetStream !== stream) {
          return;
        }
        stream.stepTimerId = setTimeout(async () => {
          stream.stepTimerId = 0;
          if (!isStreamStillValid()) {
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
            return;
          }
          if (Date.now() - stream.startedAt > WIDGET_STREAM_MAX_DURATION_MS
            || typeof provider.stepInteractiveWidget !== "function") {
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
            return;
          }
          if (stream.stepping) {
            scheduleStepTick(WIDGET_STREAM_STEP_INTERVAL_MS);
            return;
          }
          stream.stepping = true;
          let stepRes = null;
          try {
            stepRes = await provider.stepInteractiveWidget(stream.turn, {
              widgetIndex: stream.widgetIndex,
              widgetType: stream.widgetType
            }, {
              rewindIfAtEnd: stream.stepCount === 0
            });
          } catch (_error) {
            stepRes = null;
          } finally {
            stream.stepping = false;
          }
          if (state.activeWidgetStream !== stream) {
            return;
          }
          if (!isStreamStillValid()) {
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
            return;
          }
          if (!stepRes || !stepRes.ok || !stepRes.widgetHtml) {
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
            return;
          }
          if (!stepRes.advanced) {
            if (!stepRes.atEnd && stream.consecutiveMisses < 1) {
              stream.consecutiveMisses += 1;
              scheduleStepTick(250);
              return;
            }
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
            return;
          }
          const nextKey = `${stepRes.stageHash || ""}|${stepRes.controlFingerprint || ""}`;
          stream.lastKey = nextKey;
          stream.lastChangeAt = Date.now();
          stream.stepCount += 1;
          stream.consecutiveMisses = 0;
          const finishedAtEnd = Boolean(stepRes.atEnd);
          const safeHtml = applyInteractiveWidgetUpdate(stream.thread, stream.message, stream.messageIndex, stepRes.widgetIndex, stepRes.widgetHtml, {
            playing: !finishedAtEnd,
            forcedPlayingControl: finishedAtEnd ? null : stream.forcedPlayingControl
          });
          if (safeHtml) {
            stream.lastSafeWidgetHtml = safeHtml;
          }
          if (finishedAtEnd) {
            stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: false });
            return;
          }
          scheduleStepTick(WIDGET_STREAM_STEP_INTERVAL_MS);
        }, delayMs);
      };
      scheduleStepTick(streamOptions.initialStepDelayMs ?? 120);
      return;
    }

    const sampleNativeFrame = () => {
      if (state.activeWidgetStream !== stream) {
        return;
      }
      if (!isStreamStillValid()) {
        stopActiveWidgetStream({ persist: true, pauseHost: true });
        return;
      }
      const nowTs = Date.now();
      if (nowTs - stream.startedAt > WIDGET_STREAM_MAX_DURATION_MS) {
        stopActiveWidgetStream({ persist: true, pauseHost: false });
        return;
      }
      stream.lastSampleAt = nowTs;
      let snap = null;
      try {
        snap = provider.captureInteractiveWidgetSnapshot(stream.turn, {
          widgetIndex: stream.widgetIndex,
          widgetType: stream.widgetType
        });
      } catch (_error) {
        snap = null;
      }
      if (!snap || !snap.ok || !snap.widgetHtml) {
        stopActiveWidgetStream({ persist: true, pauseHost: false });
        return;
      }
      const nextKey = `${snap.stageHash || ""}|${snap.controlFingerprint || ""}`;
      stream.quietFrame = nextKey === stream.lastKey;
      if (snap.stageHash && stream.initialStageHash && snap.stageHash !== stream.initialStageHash) {
        stream.sawStageAdvance = true;
      }
      if (nextKey !== stream.lastKey) {
        stream.lastKey = nextKey;
        if (stream.sawStageAdvance) {
          stream.lastChangeAt = nowTs;
        }
        const safeHtml = applyInteractiveWidgetUpdate(stream.thread, stream.message, stream.messageIndex, snap.widgetIndex, snap.widgetHtml, {
          playing: Boolean(snap.playing),
          forcedPlayingControl: null
        });
        if (safeHtml) {
          stream.lastSafeWidgetHtml = safeHtml;
        }
      }
      if (!snap.playing) {
        stopActiveWidgetStream({ persist: true, pauseHost: false });
        return;
      }
      const idleMs = nowTs - stream.lastChangeAt;
      if (!stream.sawStageAdvance && idleMs >= WIDGET_STREAM_NATIVE_STALL_MS
        && typeof provider.stepInteractiveWidget === "function"
        && stream.playOptionIndex >= 0) {
        // Host Play button stayed in Pause state without advancing the stage (e.g. unfocused tab or
        // offscreen animation pause); hand off cleanly to plugin step-driver fallback.
        if (typeof provider.pauseInteractiveWidget === "function") {
          try {
            provider.pauseInteractiveWidget(stream.turn, {
              widgetIndex: stream.widgetIndex,
              widgetType: stream.widgetType
            });
          } catch (_error) {
            // Ignore pause error during handoff.
          }
        }
        startActiveWidgetStream(
          stream.thread,
          stream.message,
          stream.messageIndex,
          { widgetIndex: stream.widgetIndex, widgetType: stream.widgetType },
          stream.turn,
          {
            mode: "step-driver",
            initialKey: stream.lastKey,
            initialStageHash: snap.stageHash || stream.initialStageHash,
            initialSafeWidgetHtml: stream.lastSafeWidgetHtml,
            playControlIndex: stream.playControlIndex,
            playOptionIndex: stream.playOptionIndex,
            initialStepDelayMs: 60
          }
        );
        return;
      }
      if (idleMs >= WIDGET_STREAM_MAX_IDLE_MS) {
        stopActiveWidgetStream({ persist: true, pauseHost: true });
        const settled = provider.captureInteractiveWidgetSnapshot(stream.turn, {
          widgetIndex: stream.widgetIndex,
          widgetType: stream.widgetType
        });
        if (settled && settled.ok && settled.widgetHtml) {
          applyInteractiveWidgetUpdate(stream.thread, stream.message, stream.messageIndex, settled.widgetIndex, settled.widgetHtml, {
            playing: false,
            forcedPlayingControl: null
          });
        }
      }
    };

    const scheduleMutationSample = () => {
      if (state.activeWidgetStream !== stream || stream.sampleTimerId || stream.sampleRafId) {
        return;
      }
      const elapsed = Date.now() - stream.lastSampleAt;
      const runNow = () => {
        stream.sampleTimerId = 0;
        stream.sampleRafId = 0;
        if (state.activeWidgetStream !== stream) {
          return;
        }
        if (typeof requestAnimationFrame === "function") {
          stream.sampleRafId = requestAnimationFrame(() => {
            stream.sampleRafId = 0;
            sampleNativeFrame();
          });
        } else {
          sampleNativeFrame();
        }
      };
      if (elapsed >= WIDGET_STREAM_FRAME_MIN_MS) {
        runNow();
      } else {
        stream.sampleTimerId = setTimeout(runNow, WIDGET_STREAM_FRAME_MIN_MS - elapsed);
      }
    };

    if (typeof provider.observeInteractiveWidgetMutations === "function") {
      stream.disconnectObserver = provider.observeInteractiveWidgetMutations(
        turn,
        { widgetIndex: stream.widgetIndex, widgetType: stream.widgetType },
        scheduleMutationSample
      );
    }
    // DOM updates already drive the high-frequency path. Poll for canvas/CSS
    // changes and stalled background rAFs, backing off after an unchanged frame.
    stream.timerId = setInterval(() => {
      if (state.activeWidgetStream !== stream) {
        return;
      }
      const elapsed = Date.now() - stream.lastSampleAt;
      const pendingFrame = stream.sampleTimerId || stream.sampleRafId;
      const interval = stream.quietFrame && !pendingFrame
        ? WIDGET_STREAM_QUIET_POLL_MS
        : WIDGET_STREAM_HEARTBEAT_MS;
      if (elapsed >= 0 && elapsed < interval && isStreamStillValid()) {
        return;
      }
      cancelWidgetSample(stream);
      sampleNativeFrame();
    }, WIDGET_STREAM_HEARTBEAT_MS);
  }

  function getTurnDirectSignature(turn) {
    if (!turn || !provider) {
      return "";
    }
    const messageId = typeof provider.getMessageId === "function" ? provider.getMessageId(turn) : "";
    if (messageId) {
      return `message:${messageId}`;
    }
    const turnId = typeof provider.getTurnId === "function" ? provider.getTurnId(turn) : "";
    return turnId ? `turn:${turnId}` : "";
  }

  function resolveAssistantTurnForWidget(thread, message, messageIndex) {
    const item = getMainChatItemForAssistantMessage(thread, messageIndex);
    const knownSignature = (item && /^(message|turn):.+/.test(item.assistantSignature || "") && item.assistantSignature)
      || resolvedAssistantSignatures.get(message)
      || "";

    // 1. Reuse cached live DOM turn (O(1), zero HTML/SVG extraction).
    const cachedTurn = state.widgetMessageTurns.get(message);
    if (cachedTurn?.isConnected && (!knownSignature || getTurnDirectSignature(cachedTurn) === knownSignature)) {
      return {
        turn: cachedTurn,
        sourceSignature: knownSignature || getTurnDirectSignature(cachedTurn),
        item
      };
    }

    // 2. Direct signature lookup without building HTML/SVG snapshots for every turn.
    if (knownSignature && provider && typeof provider.getAssistantTurnBySignature === "function") {
      const turnBySig = provider.getAssistantTurnBySignature(knownSignature, null);
      if (turnBySig && turnBySig.isConnected) {
        state.widgetMessageTurns.set(message, turnBySig);
        return {
          turn: turnBySig,
          sourceSignature: knownSignature,
          item
        };
      }
    }

    // 3. Reuse the same prompt boundary as capture and manual refresh.
    const turnRecords = getAllTurnRecords(null);
    const targets = getMainChatAssistantTargets(item, turnRecords);
    if (targets.length === 1 && targets[0].turn?.isConnected) {
      const matched = targets[0];
      rememberMainChatAssistantRecord(item, matched);
      rememberMessageAssistantSignature(message, matched);
      state.widgetMessageTurns.set(message, matched.turn);
      return {
        turn: matched.turn,
        sourceSignature: getAssistantRecordSignature(matched),
        item
      };
    }

    // 4. Conservative fallback for legacy threads without mainChatItems / confirmed signature,
    //    restricted to interactive-widget turns so prose turns are never re-extracted.
    const widgetAssistantRecords = getAssistantMessageRecords(null, {
      mode: "final",
      onlyInteractiveWidgetTurns: true
    });
    const record = (item && resolveMainChatAssistantRecord(thread, item, {
      mode: "final",
      turnRecords, assistantRecords: widgetAssistantRecords
    }))
      || resolveRememberedAssistantRecord(thread, message, { mode: "final" })
      || findUniqueRefreshRecordBySavedProse(thread, message, item, {
        turnRecords, assistantRecords: widgetAssistantRecords
      });
    if (!record || !record.turn) {
      return null;
    }
    if (item) {
      rememberMainChatAssistantRecord(item, record);
    }
    rememberMessageAssistantSignature(message, record);
    state.widgetMessageTurns.set(message, record.turn);
    return {
      turn: record.turn,
      sourceSignature: getAssistantRecordSignature(record),
      item
    };
  }

  async function executeInteractAssistantWidget(threadId, messageIndex, widgetInfo = {}, controlAction = {}) {
    if (!canRun()) {
      return { ok: false, reason: "destroyed" };
    }
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return { ok: false, reason: "invalid-message" };
    }
    if (state.pendingResponse) {
      notifyUser("正在生成回复，请稍后再操作交互演示。");
      reconcileInteractiveWidgetFromSaved(thread, message, messageIndex, Number(widgetInfo.widgetIndex) || 0);
      return { ok: false, reason: "generating" };
    }
    if (!provider || typeof provider.interactInteractiveWidget !== "function") {
      notifyUser("当前站点暂不支持面板内交互演示操作。");
      reconcileInteractiveWidgetFromSaved(thread, message, messageIndex, Number(widgetInfo.widgetIndex) || 0);
      return { ok: false, reason: "unsupported" };
    }

    const activeStream = state.activeWidgetStream;
    const clickedStepDriverPause = Boolean(
      activeStream
      && activeStream.mode === "step-driver"
      && activeStream.threadId === threadId
      && activeStream.messageIndex === messageIndex
      && activeStream.widgetIndex === (Number(widgetInfo.widgetIndex) || 0)
      && controlAction && controlAction.kind === "action"
      && Number(controlAction.controlIndex) === activeStream.playControlIndex
      && Number(controlAction.optionIndex) === activeStream.playOptionIndex
    );
    if (clickedStepDriverPause) {
      stopActiveWidgetStream({ persist: true, pauseHost: false, restoreButtonUi: true });
      return { ok: true, playing: false };
    }

    stopActiveWidgetStream({ persist: false, pauseHost: false, skipWarm: true });

    const resolved = resolveAssistantTurnForWidget(thread, message, messageIndex);
    if (!resolved || !resolved.turn) {
      notifyUser("未在当前主页面找到对应的原始交互演示，请先滚动加载主对话或重新获取。");
      reconcileInteractiveWidgetFromSaved(thread, message, messageIndex, Number(widgetInfo.widgetIndex) || 0);
      return { ok: false, reason: "missing-turn" };
    }
    const targetTurn = resolved.turn;

    // Hold warm offscreen measure lease BEFORE invoking host interaction so there is
    // ZERO display:none gap during Play start or across repeated slider/Step interactions.
    const justWarmed = touchActiveWidgetWarmLease(targetTurn);

    // On hidden turns, ChatGPT's native Play flips to Pause without auto-advancing offscreen,
    // while native Step / slider updates immediately. Launch step-driver directly so Play is instant.
    const playInfo = typeof provider.getInteractiveWidgetPlayInfo === "function"
      ? provider.getInteractiveWidgetPlayInfo(targetTurn, widgetInfo, controlAction)
      : null;
    if (playInfo && playInfo.isHiddenTurn && playInfo.isPlayTrigger && playInfo.canStep
      && typeof provider.stepInteractiveWidget === "function" && playInfo.playOptionIndex >= 0) {
      const currentSnap = typeof provider.captureInteractiveWidgetSnapshot === "function"
        ? provider.captureInteractiveWidgetSnapshot(targetTurn, {
          widgetIndex: playInfo.widgetIndex,
          widgetType: playInfo.widgetType
        })
        : null;
      const baseSafeHtml = currentSnap && currentSnap.ok && currentSnap.widgetHtml
        ? CGQASanitize.sanitizeMessageHtml(currentSnap.widgetHtml)
        : CGQASanitize.sanitizeMessageHtml(extractWidgetCardHtmlFromMessageHtml(message.html || "", playInfo.widgetIndex));
      if (baseSafeHtml) {
        startActiveWidgetStream(
          thread,
          message,
          messageIndex,
          { widgetIndex: playInfo.widgetIndex, widgetType: playInfo.widgetType },
          targetTurn,
          {
            mode: "step-driver",
            initialKey: currentSnap ? `${currentSnap.stageHash || ""}|${currentSnap.controlFingerprint || ""}` : "",
            initialStageHash: currentSnap ? currentSnap.stageHash || "" : "",
            initialSafeWidgetHtml: baseSafeHtml,
            playControlIndex: playInfo.playControlIndex,
            playOptionIndex: playInfo.playOptionIndex,
            initialStepDelayMs: justWarmed ? 160 : 60
          }
        );
        return { ok: true, playing: true };
      }
    }

    let result = null;
    try {
      result = await provider.interactInteractiveWidget(targetTurn, widgetInfo, controlAction, { justWarmed });
    } catch (_error) {
      result = null;
    }
    if (!canRun() || getThread(threadId) !== thread || thread.messages[messageIndex] !== message) {
      return { ok: false, reason: "stale" };
    }
    if (!result || !result.ok || !result.widgetHtml) {
      if (result && (result.reason === "missing-turn" || result.reason === "missing-widget")) {
        state.widgetMessageTurns.delete(message);
      }
      reconcileInteractiveWidgetFromSaved(thread, message, messageIndex, Number(widgetInfo.widgetIndex) || 0);
      if (!result || result.reason !== "disabled") {
        notifyUser("暂未能触发该交互演示控件，可点击上方「交互演示」在主页面展开操作。");
      }
      return { ok: false, reason: result && result.reason || "interact-failed" };
    }

    const safeWidgetHtml = applyInteractiveWidgetUpdate(thread, message, messageIndex, result.widgetIndex, result.widgetHtml, {
      playing: Boolean(result.playing),
      forcedPlayingControl: null
    });

    if (result.playing && state.activeThreadId === threadId) {
      startActiveWidgetStream(
        thread,
        message,
        messageIndex,
        { widgetIndex: result.widgetIndex, widgetType: result.widgetType },
        targetTurn,
        {
          mode: "native",
          initialKey: `${result.stageHash || ""}|${result.controlFingerprint || ""}`,
          initialStageHash: result.stageHash || "",
          initialSafeWidgetHtml: safeWidgetHtml,
          playControlIndex: result.playControlIndex,
          playOptionIndex: result.playOptionIndex
        }
      );
      return { ok: true, playing: true };
    }

    if (result.playTriggered && state.activeThreadId === threadId && !state.queuedWidgetInteract) {
      // Give host an extra brief tick in case Play flips to Pause asynchronously;
      // if native Play still refused to start (e.g. hidden/unfocused tab), seamlessly
      // start step-driver auto-play fallback.
      await new Promise((resolve) => setTimeout(resolve, 110));
      if (!canRun() || state.activeThreadId !== threadId || state.queuedWidgetInteract
        || getThread(threadId) !== thread || thread.messages[messageIndex] !== message || !targetTurn.isConnected) {
        return { ok: true, playing: false };
      }
      const probe = typeof provider.captureInteractiveWidgetSnapshot === "function"
        ? provider.captureInteractiveWidgetSnapshot(targetTurn, { widgetIndex: result.widgetIndex, widgetType: result.widgetType })
        : null;
      if (probe && probe.ok && probe.playing && probe.widgetHtml) {
        const probeSafe = applyInteractiveWidgetUpdate(thread, message, messageIndex, probe.widgetIndex, probe.widgetHtml, {
          playing: true,
          forcedPlayingControl: null
        });
        startActiveWidgetStream(
          thread,
          message,
          messageIndex,
          { widgetIndex: probe.widgetIndex, widgetType: probe.widgetType },
          targetTurn,
          {
            mode: "native",
            initialKey: `${probe.stageHash || ""}|${probe.controlFingerprint || ""}`,
            initialStageHash: probe.stageHash || "",
            initialSafeWidgetHtml: probeSafe || safeWidgetHtml,
            playControlIndex: result.playControlIndex,
            playOptionIndex: result.playOptionIndex
          }
        );
        return { ok: true, playing: true };
      }
      if (typeof provider.stepInteractiveWidget === "function" && result.playOptionIndex >= 0) {
        startActiveWidgetStream(
          thread,
          message,
          messageIndex,
          { widgetIndex: result.widgetIndex, widgetType: result.widgetType },
          targetTurn,
          {
            mode: "step-driver",
            initialKey: `${result.stageHash || ""}|${result.controlFingerprint || ""}`,
            initialSafeWidgetHtml: safeWidgetHtml,
            playControlIndex: result.playControlIndex,
            playOptionIndex: result.playOptionIndex,
            initialStepDelayMs: 60
          }
        );
        return { ok: true, playing: true };
      }
    }

    return { ok: true, playing: Boolean(result.playing) };
  }

  async function interactAssistantWidget(threadId, messageIndex, widgetInfo = {}, controlAction = {}) {
    if (!canRun()) {
      return { ok: false, reason: "destroyed" };
    }
    if (state.widgetInteractInFlight) {
      state.queuedWidgetInteract = { threadId, messageIndex, widgetInfo, controlAction };
      return { ok: true, queued: true };
    }
    state.widgetInteractInFlight = true;
    let firstResult = null;
    try {
      firstResult = await executeInteractAssistantWidget(threadId, messageIndex, widgetInfo, controlAction);
      while (state.queuedWidgetInteract && canRun()) {
        const next = state.queuedWidgetInteract;
        state.queuedWidgetInteract = null;
        await executeInteractAssistantWidget(next.threadId, next.messageIndex, next.widgetInfo, next.controlAction);
      }
    } finally {
      state.widgetInteractInFlight = false;
      state.queuedWidgetInteract = null;
    }
    return firstResult || { ok: false };
  }

  async function openAssistantWidget(threadId, messageIndex, widgetInfo = {}) {
    if (!canRun()) {
      return { ok: false };
    }
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return { ok: false };
    }
    if (!provider || typeof provider.openInteractiveWidget !== "function") {
      notifyUser("当前站点暂不支持交互演示展开。");
      return { ok: false };
    }

    state.queuedWidgetInteract = null;
    stopActiveWidgetStream({ persist: true, pauseHost: false, skipWarm: true });
    releaseActiveWidgetWarmLease();

    const resolved = resolveAssistantTurnForWidget(thread, message, messageIndex);
    if (!resolved || !resolved.turn) {
      notifyUser("未在当前主页面找到对应的原始交互演示，请先滚动加载主对话或重新获取。");
      return { ok: false };
    }

    const sourceSignature = resolved.sourceSignature;
    const sourceTurn = resolved.turn;
    const result = provider.openInteractiveWidget(sourceTurn, widgetInfo, {
      onSyncSnapshot: async () => {
        await refreshAssistantMessage(threadId, messageIndex, { sourceSignature, sourceTurn });
      }
    });
    if (!result || !result.ok) {
      if (result && (result.reason === "missing-turn" || result.reason === "missing-widget")) {
        state.widgetMessageTurns.delete(message);
      }
      notifyUser("未在该回复中找到可交互的演示组件。");
      return { ok: false };
    }
    return result;
  }

  async function regenerateAssistantMessage(threadId, messageIndex) {
    clearDelayedMainChatVisibilityTimer();
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return;
    }
    if (state.pendingResponse || hasGeneratingMessage(thread)) {
      notifyUser("上一条追问仍在生成中，请稍后再试。");
      return;
    }
    if (isProviderResponseStillGenerating()) {
      notifyUser(`${state.providerLabel || "AI"} 仍在完成上一条回复，请稍后再试。`);
      return;
    }

    const question = getQuestionForAssistantMessage(thread, messageIndex);
    if (!question) {
      notifyUser("找不到用于重新生成的上一条问题。");
      return;
    }

    const mainChatItem = createMainChatItem({
      assistantMessageIndex: messageIndex
    });
    thread.mainChatItems = [...getMainChatItems(thread), mainChatItem];
    message.content = "生成中...";
    message.html = "";
    message.contentFormat = "text";
    message.status = "generating";
    message.createdAt = Date.now();
    thread.updatedAt = Date.now();
    await submitAssistantPrompt(thread, question, message, mainChatItem);
  }

  function getQuestionForAssistantMessage(thread, messageIndex) {
    for (let index = messageIndex - 1; index >= 0; index -= 1) {
      const message = thread.messages && thread.messages[index];
      if (message && message.role === "user" && String(message.content || "").trim()) {
        return String(message.content || "").trim();
      }
    }
    return "";
  }

  function getAssistantMessageOrdinal(thread, messageIndex) {
    return (thread.messages || []).slice(0, messageIndex + 1).filter((message) => {
      return message.role === "assistant";
    }).length - 1;
  }

  function findLastPromptUserRecordIndex(records, promptToken) {
    for (let index = records.length - 1; index >= 0; index -= 1) {
      const record = records[index];
      if (record.role === "user" && record.text && record.text.includes(promptToken)) {
        return index;
      }
    }
    return -1;
  }

  function findMatchingAssistantRecord(targetRecord, assistantRecords) {
    if (!targetRecord || !Array.isArray(assistantRecords)) {
      return null;
    }
    const byElement = targetRecord.turn
      ? assistantRecords.find((record) => record.turn === targetRecord.turn)
      : null;
    if (byElement) {
      return byElement;
    }
    const targetSignature = getAssistantRecordSignature(targetRecord);
    if (/^(message|turn):.+/.test(targetSignature)) {
      return assistantRecords.find((record) => {
        return matchesRecordSignature(record, targetSignature);
      }) || null;
    }
    return null;
  }

  function findAssistantRecordBySignature(signature, scanContext, options = {}) {
    const recordOptions = { ...options, signature };
    const matches = (record) => matchesRecordSignature(record, signature);
    const local = scanContext && getAssistantMessageRecords(scanContext, recordOptions).find(matches);
    return local || getAssistantMessageRecords(null, recordOptions).find(matches);
  }

  function getAssistantMessageRecords(scanContext, options = {}) {
    if (!provider || typeof provider.getAssistantMessageRecords !== "function") {
      return [];
    }
    return provider.getAssistantMessageRecords(scanContext || null, options) || [];
  }

  function getAllTurnRecords(scanContext) {
    if (!provider || typeof provider.getAllTurnRecords !== "function") {
      return [];
    }
    return provider.getAllTurnRecords(scanContext || null) || [];
  }

  // A turn may acquire a message id after its turn id has already been saved.
  function matchesRecordSignature(record, signature) {
    return Boolean((record.messageId && signature === `message:${record.messageId}`)
      || (record.turnId && signature === `turn:${record.turnId}`));
  }

  function getAssistantRecordSignature(record) {
    if (record.messageId) {
      return `message:${record.messageId}`;
    }
    if (record.turnId) {
      return `turn:${record.turnId}`;
    }
    return `index:${record.index}`;
  }

  function isUsableAssistantAnswer(text, thread) {
    const normalized = (text || "").trim();
    if (
      !normalized
      || normalized === "生成中..."
      || normalized === thread.quoteText
      || isTransientAssistantStatusText(normalized)
    ) {
      return false;
    }
    return true;
  }

  function isTransientAssistantStatusText(text) {
    const normalized = text.replace(/\s+/g, " ").trim();
    const compact = normalized.replace(/\s+/g, "").toLowerCase();
    if (normalized.length > 80) {
      return false;
    }

    return /^正在思考[.。…]*$/.test(compact)
      || /^思考中[.。…]*$/.test(compact)
      || /^已思考\d*(秒|s)?$/.test(compact)
      || /^chatgpt(说|says)?[:：]?$/.test(compact)
      || /^thoughtfor(acoupleof)?\d*(second|seconds|s)?$/.test(compact)
      || /^thinking[.。…]*$/.test(compact)
      || /^reasoning[.。…]*$/.test(compact);
  }

  async function deleteActiveThread() {
    const threadId = state.activeThreadId;
    const thread = getThread(threadId);
    if (!threadId || !thread) {
      return;
    }

    clearDelayedMainChatVisibilityTimer();
    state.deletedThreadIds.add(threadId);
    if (state.pendingStreamSaveThreadId === threadId) {
      clearPendingStreamSaveTimer();
    }
    if (state.pendingResponse && state.pendingResponse.threadId === threadId) {
      releasePendingResponse();
      syncPanelDecorations();
    }
    const hiddenTargetsToRetain = getMainChatItems(thread).filter((item) => item && item.promptToken).map((item) => ({
      threadId: thread.threadId,
      promptToken: item.promptToken,
      nativePromptSignature: item.nativePromptSignature || "",
      assistantSignature: item.assistantSignature || ""
    }));
    try {
      await CGQAStorage.deleteThread(getConversationRef(), threadId);
    } catch (error) {
      state.deletedThreadIds.delete(threadId);
      if (reportRuntimeError("delete thread failed", error)) {
        notifyUser("删除提问失败，请稍后重试。");
      }
      return;
    }
    if (!canRun()) {
      return;
    }
    if (hiddenTargetsToRetain.length > 0) {
      state.deletedMainChatTargets.push(...hiddenTargetsToRetain);
    }
    removeThreadFromRuntime(threadId);
    syncMainChatVisibility();
    if (state.activeThreadId === threadId) {
      closeSidebar();
    } else {
      syncPanelDecorations();
      pushSidePanelSnapshot("update");
    }
    scheduleRestoreBurst();
  }

  function scheduleRestoreBurst() {
    clearRestoreTimers();
    state.restoreTimers = RESTORE_DELAYS_MS.map((delay) => {
      return setTimeout(runRestorePass, delay);
    });
  }

  function runRestorePass() {
    if (!state.active || !provider || state.loadingConversation || !canRun()) {
      return;
    }

    restorePersistedMarks();
    if (state.activeThreadId) {
      const activeThread = getThread(state.activeThreadId);
      provider.setActiveMark(isQuoteThread(activeThread) ? state.activeThreadId : "");
      if (activeThread && !state.pendingResponse) {
        scheduleAsyncWidgetUpgrade(activeThread);
      }
    }
    syncPageDecorations();
  }

  function clearRestoreTimers() {
    state.restoreTimers.forEach((timer) => clearTimeout(timer));
    state.restoreTimers = [];
  }

  function clearLocationCheckTimers() {
    state.locationCheckTimers.forEach((timer) => clearTimeout(timer));
    state.locationCheckTimers = [];
  }

  function destroy() {
    if (destroyed) {
      return;
    }
    destroyed = true;
    clearLocationCheckTimers();
    clearRestoreTimers();
    resetScrollSyncState();
    clearWidgetUpgradeTimers();
    if (state.sidePanelPort) {
      const port = state.sidePanelPort;
      state.sidePanelPort = null;
      state.sidePanelConnected = false;
      try {
        port.disconnect();
      } catch (_error) {
        // Ignore port disconnect error during teardown.
      }
    }
    clearSidePanelReconnectTimer();
    clearSidePanelInitialAttachTimer();
    if (state.active) {
      deactivateProvider();
    } else if (CGQASidebar && typeof CGQASidebar.hideToast === "function") {
      CGQASidebar.hideToast();
    }
    if (globalThis.CGQAQuoteHighlights && typeof CGQAQuoteHighlights.clear === "function") {
      CGQAQuoteHighlights.clear();
    }
    if (globalThis.CGQATheme && typeof CGQATheme.clearDocumentColorScheme === "function") {
      CGQATheme.clearDocumentColorScheme();
    }
    state.cleanupTasks.splice(0).forEach((cleanup) => {
      try {
        cleanup();
      } catch (error) {
        if (CGQAStorage.hasStorageAccess() && !CGQAStorage.isExtensionContextInvalidated(error)) {
          console.warn("[CGQA] cleanup failed", error);
        }
      }
    });
    if (globalThis[RUNTIME_KEY] === runtime) {
      delete globalThis[RUNTIME_KEY];
      delete globalThis.CGQAContentVersion;
    }
    if (globalThis.CGQAApp === runtime) {
      delete globalThis.CGQAApp;
    }
  }

  const runtime = {
    version: CONTENT_VERSION,
    destroy,
    openThread,
    getThread
  };
  globalThis[RUNTIME_KEY] = runtime;
  globalThis.CGQAApp = runtime;
  globalThis.CGQAContentVersion = CONTENT_VERSION;

  init().catch((error) => {
    reportRuntimeError("init failed", error);
  });
})();
