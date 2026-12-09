(function () {
  "use strict";

  const CONTENT_VERSION = "0.7.56-extension-context";
  const RUNTIME_KEY = "CGQAContentRuntime";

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
    pendingCaptureTimer: 0,
    pendingCaptureMutationTimer: 0,
    pendingDecorationTimer: 0,
    pendingStableTimer: 0,
    pendingStreamSaveTimer: 0,
    pendingStreamSaveThreadId: "",
    delayedMainChatVisibilityTimer: 0,
    active: false,
    creatingThread: false,
    loadingConversation: false,
    submittingPrompt: false,
    restoring: false,
    replyStyle: {
      mode: "default",
      customPrompt: ""
    },
    compatibility: {
      keepProviderUiVisibleDuringSend: false,
      hideProviderUiAfterCaptureDelay: false
    },
    theme: "green",
    cleanupTasks: [],
    activeCleanupTasks: []
  };

  const RESPONSE_STABLE_DELAY_MS = 2500;
  const RESPONSE_SUBMISSION_TIMEOUT_MS = 15000;
  const PENDING_MUTATION_CAPTURE_DELAY_MS = 50;
  const PENDING_DECORATION_SYNC_DELAY_MS = 250;
  const RESPONSE_IDLE_TIMEOUT_MS = 120000;
  const DELAYED_MAIN_CHAT_HIDE_MS = 3000;
  const STREAM_SAVE_DELAY_MS = 2000;
  const RESTORE_DELAYS_MS = [250, 1000, 2500, 5000];
  const LOCATION_CHECK_DELAYS_MS = [0, 250, 1000];
  const PROMPT_TOKEN_PREFIX = "CGQA_PROMPT";

  let sidebar = null;
  let provider = null;
  let pendingScrollLock = null;
  let destroyed = false;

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
    bindNavigationEvents();
    bindSettingsEvents();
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
    state.replyStyle = normalizeReplyStyle(settings?.replyStyle);
    state.compatibility = normalizeCompatibilitySettings(settings?.compatibility);
    applyTheme(settings?.theme);
    if (sidebar && typeof sidebar.updateReplyStyle === "function") {
      sidebar.updateReplyStyle(state.replyStyle);
    }
  }

  function applyTheme(theme) {
    state.theme = normalizeTheme(theme);
    if (globalThis.CGQATheme && typeof CGQATheme.applyTheme === "function") {
      CGQATheme.applyTheme(state.theme);
    } else {
      document.documentElement.dataset.cgqaTheme = state.theme;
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
    addActiveEvent(document, "mouseup", handleMouseUp, true);
    addActiveEvent(document, "keydown", handleKeydown, true);
    addActiveEvent(document, "click", handleQuoteMarkClick, true);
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
      if (state.active) {
        loadRuntimeSettings().catch((error) => {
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
    addRuntimeEvent(window, "pageshow", scheduleCheck);
    addRuntimeEvent(window, "focus", scheduleCheck);
    addRuntimeEvent(document, "click", scheduleCheck, true);
  }

  function scheduleConversationCheckBurst() {
    if (!canRun()) {
      return;
    }
    clearLocationCheckTimers();
    state.locationCheckTimers = LOCATION_CHECK_DELAYS_MS.map((delay) => {
      return setTimeout(() => {
        reconcileLocation().catch((error) => {
          reportRuntimeError("reconcile location failed", error);
        });
      }, delay);
    });
  }

  async function reconcileLocation() {
    if (!canRun() || state.loadingConversation) {
      return;
    }

    const nextProvider = getPageProvider();
    const providerEnabled = nextProvider ? await isProviderEnabled(nextProvider.id) : false;
    if (!canRun() || state.loadingConversation) {
      return;
    }
    if (!nextProvider || !providerEnabled) {
      if (state.active) {
        deactivateProvider();
      } else {
        delete globalThis.CGQAProvider;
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
        }
      }
      return;
    }

    const nextConversationId = provider.getConversationId();
    if (nextConversationId !== state.conversationId) {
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
    CGQASidebar.hideDockMenu();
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
      }
    }
  }

  function deactivateProvider() {
    resetTransientState();
    closeSidebar();
    CGQASidebar.hideSelectionMenu();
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
        CGQASidebar.hideSelectionMenu();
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
      ".cgqa-toast"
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

  function openQuickAskThread() {
    if (!state.active || state.loadingConversation || !provider || !sidebar) {
      return;
    }
    discardEmptyActiveThread();
    const thread = buildQuickAskThread();
    registerThread(thread);
    openThread(thread.threadId);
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
      const rendered = provider.renderThreadMark(thread);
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
    const promoted = provider.promoteThreadMark(thread);
    if (!promoted) {
      renderThreadMark(thread, options);
    }
    provider.updateMarkChip(thread);
  }

  function clearCurrentSelection() {
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
    }
  }

  function openThread(threadId) {
    if (!state.active || state.loadingConversation || !sidebar) {
      return;
    }
    const thread = getThread(threadId);
    if (!thread) {
      console.warn("[CGQA] openThread missing thread", threadId);
      return;
    }
    if (state.activeThreadId && state.activeThreadId !== threadId) {
      discardEmptyActiveThread();
    }

    state.activeThreadId = threadId;
    lockPendingScroll({ resetPosition: true });
    provider.setActiveMark(isQuoteThread(thread) ? threadId : "");
    renderSidebarThread(thread, { reason: "open" });
    sidebar.focusInput();
    syncPanelDecorations();
  }

  function handleQuoteMarkClick(event) {
    const path = event.composedPath ? event.composedPath() : [];
    const marks = path.filter((node) => node && node.classList && node.classList.contains("cgqa-quote-mark"));
    if (marks.length === 0) {
      return;
    }

    const threadIds = [...new Set(marks.map((mark) => mark.dataset.threadId).filter(Boolean))];
    if (threadIds.length === 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (threadIds.length === 1) {
      openThread(threadIds[0]);
      return;
    }

    const threads = threadIds.map(getThread).filter(Boolean);
    CGQASidebar.showThreadChoiceMenu(marks[0].getBoundingClientRect(), threads, openThread);
  }

  function closeSidebar() {
    const activeThread = getThread(state.activeThreadId);
    const shouldSyncKnownMainChatAfterClose = Boolean(
      activeThread
      && hasThreadStarted(activeThread)
      && !state.loadingConversation
    );

    discardEmptyActiveThread();
    state.activeThreadId = "";
    provider.setActiveMark("");
    sidebar.render(null);
    syncPanelDecorations();
    if (shouldSyncKnownMainChatAfterClose) {
      syncKnownMainChatVisibility(getMainChatHideTargets());
    }
    unlockPanelScrollIfIdle();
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
    state.threads
      .filter((thread) => isQuoteThread(thread) && hasThreadStarted(thread))
      .forEach((thread) => ensurePersistedThreadMark(thread));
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
    try {
      const savedThread = await CGQAStorage.saveThread(thread, getConversationMeta());
      if (canRun() && isCurrentThread()) {
        replaceThread(savedThread);
        renderSavedThread(savedThread, renderOptions);
      }
      return savedThread;
    } catch (error) {
      if (reportRuntimeError("save thread failed", error) && isCurrentThread()) {
        CGQASidebar.showToast("本地保存失败，本次批注仍会保留在当前页面。");
        replaceThread(thread);
        renderSavedThread(thread, renderOptions);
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
    }
  }

  function renderSidebarThread(thread, options = {}) {
    if (!sidebar) {
      return;
    }
    sidebar.render(thread, options);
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
        CGQASidebar.showToast("回复风格保存失败，本页临时生效。");
      }
    }
    return state.replyStyle;
  }

  function getQuickSettingsSnapshot() {
    return {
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
    await CGQAStorage.saveProviderSettings({
      [state.providerId]: Boolean(enabled)
    });
    if (!canRun()) {
      return;
    }
    CGQASidebar.showToast(Boolean(enabled) ? `已启用 ${state.providerLabel || "当前页面"}` : `已停用 ${state.providerLabel || "当前页面"}`);
    await reconcileLocation();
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
    return state.theme;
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
      return;
    }
    if (state.pendingResponse || hasGeneratingMessage(thread)) {
      CGQASidebar.showToast("上一条追问仍在生成中，请稍后再发。");
      renderSavedThread(thread, { reason: "update" });
      sidebar.focusInput();
      if (!state.pendingResponse) {
        unlockPanelScrollIfIdle();
      }
      return;
    }
    if (isProviderResponseStillGenerating()) {
      CGQASidebar.showToast(`${state.providerLabel || "AI"} 仍在完成上一条回复，请稍后再发。`);
      renderSavedThread(thread);
      sidebar.focusInput();
      return;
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
  }

  async function submitAssistantPrompt(thread, question, assistantMessage, mainChatItem) {
    const scanContext = createTurnScanContext();
    const pending = createResponseTracker(
      thread.threadId,
      mainChatItem.promptToken,
      scanContext,
      thread.messages.length - 1
    );
    state.pendingResponse = pending;
    state.submittingPrompt = shouldKeepProviderUiVisibleDuringSubmit();
    if (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt) {
      syncPanelDecorations();
      await waitForSubmitWindowLayout();
    }
    if (state.pendingResponse !== pending) {
      return;
    }
    lockPendingScroll();

    try {
      await saveAndRenderThread(thread, { reason: "send" });
      if (state.pendingResponse !== pending) {
        return;
      }
      syncPageDecorations();
      if (state.submittingPrompt) {
        syncPanelDecorations();
        await waitForSubmitWindowLayout();
      }
      if (state.pendingResponse !== pending) {
        return;
      }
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

  async function stopActiveGeneration() {
    const pending = state.pendingResponse;
    const thread = getThread(state.activeThreadId);
    const generating = thread && [...(thread.messages || [])].reverse().find((message) => {
      return message.role === "assistant" && message.status === "generating";
    });
    if (!pending || pending.phase !== "capturing" || !thread || !generating
      || pending.threadId !== thread.threadId) {
      return;
    }
    if (!provider || typeof provider.stopGeneration !== "function") {
      CGQASidebar.showToast("当前站点暂不支持从侧栏停止生成。");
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
        CGQASidebar.showToast("没有找到可停止的生成按钮。");
        return;
      }
      await waitForStoppedResponse(pending);
      if (state.pendingResponse !== pending) {
        return;
      }
      const latest = readLatestPendingCandidate(pending.assistantSignature, pending, thread);
      const latestText = latest && latest.text || "";
      if (latestText && latestText !== thread.quoteText) {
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
      CGQASidebar.showToast("停止生成失败，请稍后重试。");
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

  function resolveMainChatAssistantRecord(thread, item, options = {}) {
    if (!item) {
      return null;
    }
    const context = options.scanContext || null;
    const assistantRecords = options.assistantRecords || getAssistantMessageRecords(context, {mode: options.mode || "stream"});
    const turnRecords = options.turnRecords || getAllTurnRecords(context);
    let promptIndex = findLastPromptUserRecordIndex(turnRecords, item.promptToken);
    if (promptIndex >= 0) {
      const signature = getAssistantRecordSignature(turnRecords[promptIndex]);
      if (/^(message|turn):.+/.test(signature)) {
        item.nativePromptSignature = signature;
      }
    } else if (/^(message|turn):.+/.test(item.nativePromptSignature || "")) {
      promptIndex = turnRecords.findIndex((record) => record.role === "user" && getAssistantRecordSignature(record) === item.nativePromptSignature);
    }
    let record = findAssistantRecordAfterUserIndex(thread, assistantRecords, turnRecords, promptIndex);
    // During this live submission only, a latched native prompt and the
    // provider's bounded scan can still establish its sole successor after
    // virtualization. An intervening user or ambiguous reply set cancels it.
    if (!record && promptIndex < 0 && options.allowPromptVirtualization && context && item.nativePromptSignature
      && /^(message|turn):.+/.test(item.nativePromptSignature)
      && !turnRecords.some((record) => record.role === "user")) {
      const candidates = assistantRecords.filter((candidate) => isUsableAssistantAnswer(candidate.text, thread)
        && turnRecords.some((turn) => turn.role === "assistant" && findMatchingAssistantRecord(turn, [candidate])));
      if (candidates.length === 1) {
        record = candidates[0];
      }
    }
    // A confirmed native identity survives prompt virtualization. Global
    // position-based indices never identify a saved reply after a DOM rebuild.
    if (!record && promptIndex < 0 && /^(message|turn):.+/.test(item.assistantSignature || "")) {
      record = findAssistantRecordBySignature(item.assistantSignature, context, {mode: options.mode || "stream"});
      if (!record || !isUsableAssistantAnswer(record.text, thread)) {
        record = null;
      }
    }
    if (record) {
      rememberMainChatAssistantRecord(item, record);
    }
    return record;
  }

  function getMainChatHideTargets() {
    const targets = [];
    state.threads.forEach((thread) => {
      const mainChatItems = getMainChatItems(thread);
      const hasPendingReply = hasGeneratingMessage(thread);
      mainChatItems.forEach((item, index) => {
        if (item && item.promptToken) {
          const isLatestActiveItem = thread.threadId === state.activeThreadId && index === mainChatItems.length - 1;
          targets.push({
            threadId: thread.threadId,
            promptToken: item.promptToken,
            unload: !isLatestActiveItem && (!hasPendingReply || index < mainChatItems.length - 1)
          });
        }
      });
    });
    return targets;
  }

  function syncMainChatVisibility(targets, options = {}) {
    if (!provider.syncHiddenMainTurns) {
      return;
    }
    const hasExplicitTargets = Array.isArray(targets);
    if (!hasExplicitTargets && (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt)) {
      return;
    }
    const resolvedTargets = hasExplicitTargets ? targets : getMainChatHideTargets();
    if (!hasExplicitTargets && resolvedTargets.length === 0) {
      return;
    }
    const scanContext = options.scanContext || (!hasExplicitTargets ? getPendingScanContextForVisibility() : null);
    const result = provider.syncHiddenMainTurns(resolvedTargets, scanContext);
    recordPendingVisibilityScanResult(result, scanContext);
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

  function syncKnownMainChatVisibility(targets) {
    if (!provider.syncKnownHiddenMainTurns) {
      return;
    }
    provider.syncKnownHiddenMainTurns(Array.isArray(targets) ? targets : getMainChatHideTargets());
  }

  function syncMainComposerVisibility() {
    if (!provider.setMainComposerHidden) {
      return;
    }
    if (shouldKeepProviderUiVisibleDuringSend() || state.submittingPrompt) {
      provider.setMainComposerHidden(false);
      return;
    }
    provider.setMainComposerHidden(Boolean(state.activeThreadId));
  }

  function syncNativeGenerationControlsVisibility() {
    if (!provider.setNativeGenerationControlsHidden) {
      return;
    }
    if (state.submittingPrompt) {
      provider.setNativeGenerationControlsHidden(false);
      return;
    }
    provider.setNativeGenerationControlsHidden(Boolean(state.activeThreadId));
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
    syncMainChatVisibility(targets);
    syncKnownMainChatVisibility(targets);
    restorePersistedMarks();
    scheduleRestoreBurst();
    syncPageDecorations();
    return {
      ok: true,
      message: `已整理当前页面：${state.threads.length} 个提问，${targets.length} 条临时消息。`
    };
  }

  function syncPanelDecorations() {
    syncMainComposerVisibility();
    syncNativeGenerationControlsVisibility();
    syncProviderPendingResponseState();
    CGQASidebar.refreshThreadList();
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

  function createResponseTracker(threadId, promptToken, scanContext, messageIndex) {
    const now = Date.now();
    return {
      threadId,
      promptToken,
      provider,
      phase: "capturing",
      submissionObserved: false,
      scanContext: scanContext || null,
      messageIndex: Number.isInteger(messageIndex) ? messageIndex : -1,
      assistantSignature: "",
      candidate: null,
      latestText: "",
      latestHtml: "",
      localCaptureMissCount: 0,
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
    unlockPendingScroll();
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

    const generating = [...thread.messages].reverse().find((message) => {
      return message.role === "assistant" && message.status === "generating";
    });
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
    if (!pending.submissionObserved && (usable || responseGenerating || hasPromptTokenUserRecord(pending.promptToken))) {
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
    if (!tracker || !thread || thread.threadId !== state.activeThreadId || !sidebar) {
      return;
    }
    if (typeof sidebar.updateStreamingMessage !== "function") {
      renderSavedThread(thread, { reason: "update" });
      return;
    }
    sidebar.updateStreamingMessage(thread.threadId, tracker.messageIndex, update || generating.content || "");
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

      const latest = readLatestPendingCandidate(getAssistantRecordSignature(current), pending, thread);
      const text = latest ? latest.text : current.text;
      if (canCompletePendingResponse(pending, thread, text)) {
        await finalizePendingResponse(thread, generating, latest || null, current, text);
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

  function hasPromptTokenUserRecord(promptToken) {
    if (!promptToken) {
      return false;
    }
    try {
      return getAllTurnRecords(null).some((record) => {
        return record.role === "user" && record.text && record.text.includes(promptToken);
      });
    } catch (error) {
      console.warn("[CGQA] prompt token check failed", error);
      return false;
    }
  }

  function readLatestPendingCandidate(signature, pending, thread) {
    return findAssistantRecordBySignature(signature, pending.scanContext, {
      mode: "final"
    }) || findPendingAssistantCandidate(thread);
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
    if (!shouldHideProviderUiAfterCaptureDelay()) {
      return;
    }
    state.delayedMainChatVisibilityTimer = setTimeout(() => {
      state.delayedMainChatVisibilityTimer = 0;
      syncDelayedMainChatVisibility();
    }, DELAYED_MAIN_CHAT_HIDE_MS);
  }

  function syncDelayedMainChatVisibility() {
    if (!state.active || !provider || !shouldHideProviderUiAfterCaptureDelay()) {
      return;
    }
    const targets = getMainChatHideTargets();
    syncMainChatVisibility(targets);
    syncKnownMainChatVisibility(targets);
  }

  function clearDelayedMainChatVisibilityTimer() {
    if (!state.delayedMainChatVisibilityTimer) {
      return;
    }
    clearTimeout(state.delayedMainChatVisibilityTimer);
    state.delayedMainChatVisibilityTimer = 0;
  }

  function queueStreamingSave(thread) {
    if (!thread || !thread.threadId) {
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
      const latestThread = getThread(threadId);
      if (!latestThread || !hasGeneratingMessage(latestThread)) {
        return;
      }

      try {
        await CGQAStorage.saveThread(latestThread, getConversationMeta());
      } catch (error) {
        reportRuntimeError("save streaming response failed", error);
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

  function findPendingAssistantCandidate(thread) {
    const tracker = state.pendingResponse;
    if (!tracker) {
      return null;
    }
    const item = getMainChatItemForAssistantMessage(thread, tracker.messageIndex);

    if (tracker.assistantSignature) {
      const record = findAssistantRecordBySignature(tracker.assistantSignature, tracker.scanContext, {
        mode: "stream"
      });
      if (record && isUsableAssistantAnswer(record.text, thread)) {
        rememberMainChatAssistantRecord(item, record);
        tracker.localCaptureMissCount = 0;
        maybeNarrowPendingCaptureWatcher();
        return record;
      }
    }

    const scanContext = tracker.localCaptureMissCount < 4 || item?.nativePromptSignature ? tracker.scanContext : null;
    const records = getAssistantMessageRecords(scanContext, { mode: "stream" });
    const turnRecords = getAllTurnRecords(scanContext);
    const followupRecord = resolveMainChatAssistantRecord(thread, item, {
      assistantRecords: records, turnRecords, scanContext, mode: "stream", allowPromptVirtualization: tracker.submissionObserved
    });
    if (followupRecord) {
      tracker.assistantSignature = getAssistantRecordSignature(followupRecord);
      tracker.localCaptureMissCount = 0;
      maybeNarrowPendingCaptureWatcher();
      return followupRecord;
    }

    if (scanContext) {
      tracker.localCaptureMissCount += 1;
      if (tracker.localCaptureMissCount < 4) {
        return null;
      }
    }

    const fullAssistantRecords = scanContext
      ? getAssistantMessageRecords(null, { mode: "stream" })
      : records;
    const fullTurnRecords = scanContext ? getAllTurnRecords(null) : turnRecords;
    const fullFollowupRecord = resolveMainChatAssistantRecord(thread, item, {
      assistantRecords: fullAssistantRecords, turnRecords: fullTurnRecords, mode: "stream"
    });
    if (fullFollowupRecord) {
      tracker.assistantSignature = getAssistantRecordSignature(fullFollowupRecord);
      maybeNarrowPendingCaptureWatcher();
      return fullFollowupRecord;
    }
    return null;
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
      const watchTarget = provider.getAssistantWatchTarget(tracker.assistantSignature, tracker.scanContext);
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

  function findAssistantRecordAfterUserIndex(thread, assistantRecords, records, promptIndex) {
    if (promptIndex < 0) {
      return null;
    }

    for (let index = promptIndex + 1; index < records.length; index += 1) {
      const record = records[index];
      if (record.role === "user") {
        return null;
      }
      if (record.role !== "assistant") {
        continue;
      }
      const assistantRecord = findMatchingAssistantRecord(record, assistantRecords) || record;
      if (!isUsableAssistantAnswer(assistantRecord.text, thread)) {
        continue;
      }
      return assistantRecord;
    }

    return null;
  }

  async function refreshAssistantMessage(threadId, messageIndex) {
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return;
    }

    const item = getMainChatItemForAssistantMessage(thread, messageIndex);
    if (!item) {
      CGQASidebar.showToast("找不到对应的主页面回复。");
      return;
    }

    const previousSignature = item.assistantSignature;
    const record = resolveMainChatAssistantRecord(thread, item, {mode: "final"});
    if (!record || !record.text) {
      if (!showAssistantRefreshSourcePicker(thread, messageIndex, item)) {
        CGQASidebar.showToast("暂未获取到更新内容。");
      }
      return;
    }
    await commitAssistantRefresh(thread, message, item, record, previousSignature);
  }

  function showAssistantRefreshSourcePicker(thread, messageIndex, item) {
    if (!sidebar || state.activeThreadId !== thread.threadId) {
      return false;
    }
    const claimed = new Set(state.threads.flatMap(getMainChatItems)
      .filter((other) => other !== item).map((other) => other.assistantSignature).filter(Boolean));
    const records = getAssistantMessageRecords(null).filter((record) =>
      record.responseKind === "generated-image" && isUsableAssistantAnswer(record.text, thread)
        && /^(message|turn):.+/.test(getAssistantRecordSignature(record))
        && !claimed.has(getAssistantRecordSignature(record)));
    const sources = records.map((record) => ({key: getAssistantRecordSignature(record), text: record.text, html: getSafeAssistantHtml(record)}))
      .filter((source) => /<img(?:\s|>)/i.test(source.html));
    const currentSidebar = sidebar;
    const currentMessage = thread.messages[messageIndex];
    return currentSidebar.showReplySourcePicker(thread.threadId, sources, async (signature) => {
      if (sidebar !== currentSidebar || state.activeThreadId !== thread.threadId || getThread(thread.threadId) !== thread
        || thread.messages[messageIndex] !== currentMessage || currentMessage.status === "generating") {
        return;
      }
      const record = findAssistantRecordBySignature(signature, null, {mode: "final"});
      if (!record || !isUsableAssistantAnswer(record.text, thread)) {
        CGQASidebar.showToast("这张图片已不在主页面，请重新获取。");
        return;
      }
      await commitAssistantRefresh(thread, currentMessage, item, record, item.assistantSignature);
    });
  }

  async function commitAssistantRefresh(thread, message, item, record, previousSignature) {
    rememberMainChatAssistantRecord(item, record);
    const nextHtml = record.html || "";
    const unchanged = message.content === record.text && (message.html || "") === nextHtml;
    if (unchanged) {
      if (item.assistantSignature !== previousSignature) {
        thread.updatedAt = Date.now();
        await saveAndRenderThread(thread, {reason: "complete"});
      }
      CGQASidebar.showToast("当前回复已是最新。");
      return;
    }

    message.content = record.text;
    message.html = nextHtml;
    message.contentFormat = nextHtml ? "html" : "text";
    message.status = "completed";
    thread.updatedAt = Date.now();
    await saveAndRenderThread(thread, { reason: "complete" });
    syncPageDecorations();
    CGQASidebar.showToast("已重新获取回复。");
  }

  async function regenerateAssistantMessage(threadId, messageIndex) {
    const thread = getThread(threadId);
    const message = thread && thread.messages && thread.messages[messageIndex];
    if (!thread || !message || message.role !== "assistant" || message.status === "generating") {
      return;
    }
    if (state.pendingResponse || hasGeneratingMessage(thread)) {
      CGQASidebar.showToast("上一条追问仍在生成中，请稍后再试。");
      return;
    }
    if (isProviderResponseStillGenerating()) {
      CGQASidebar.showToast(`${state.providerLabel || "AI"} 仍在完成上一条回复，请稍后再试。`);
      return;
    }

    const question = getQuestionForAssistantMessage(thread, messageIndex);
    if (!question) {
      CGQASidebar.showToast("找不到用于重新生成的上一条问题。");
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
    const targetSignature = getAssistantRecordSignature(targetRecord);
    return assistantRecords.find((record) => {
      return getAssistantRecordSignature(record) === targetSignature;
    }) || assistantRecords.find((record) => {
      return record.turn === targetRecord.turn || record.messageId && record.messageId === targetRecord.messageId;
    }) || null;
  }

  function findAssistantRecordBySignature(signature, scanContext, options = {}) {
    const recordOptions = { ...options, signature };
    const local = scanContext ? getAssistantMessageRecords(scanContext, recordOptions).find((record) => {
      return getAssistantRecordSignature(record) === signature;
    }) : null;
    if (local) {
      return local;
    }
    return getAssistantMessageRecords(null, recordOptions).find((record) => {
      return getAssistantRecordSignature(record) === signature;
    });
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
    if (!threadId) {
      return;
    }

    clearDelayedMainChatVisibilityTimer();
    removeThreadFromRuntime(threadId);
    if (state.pendingResponse && state.pendingResponse.threadId === threadId) {
      releasePendingResponse();
      syncPanelDecorations();
    }
    try {
      await CGQAStorage.deleteThread(getConversationRef(), threadId);
    } catch (error) {
      reportRuntimeError("delete thread failed", error);
      return;
    }
    if (!canRun()) {
      return;
    }
    syncMainChatVisibility(getMainChatHideTargets());
    closeSidebar();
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

    state.restoring = true;
    restorePersistedMarks();
    if (state.activeThreadId) {
      const activeThread = getThread(state.activeThreadId);
      provider.setActiveMark(isQuoteThread(activeThread) ? state.activeThreadId : "");
    }
    syncPageDecorations();
    setTimeout(() => {
      state.restoring = false;
    }, 0);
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
    if (state.active) {
      deactivateProvider();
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
