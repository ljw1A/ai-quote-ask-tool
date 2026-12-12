(function () {
  "use strict";

  const STORAGE_PREFIX = "cgqa:v3:";
  const INDEX_KEY = "cgqa:index:v3";
  const SETTINGS_KEY = "cgqa:settings:v1";
  const DEFAULT_PROVIDER_ID = "chatgpt";
  const DEFAULT_PROVIDER_LABEL = "ChatGPT";
  const REPLY_STYLE_MODES = new Set(["default", "longer", "shorter", "custom"]);
  const PANEL_MODES = new Set(["floating", "sidepanel"]);
  const DEFAULT_PANEL_MODE = "floating";
  const DEFAULT_SHOW_PLUGIN_MAIN_CHAT = false;
  const THEME_MODES = new Set(["green", "pink", "blue", "gold", "slate"]);
  const DEFAULT_THEME = "green";
  const PROVIDER_IDS = ["chatgpt", "gemini", "deepseek"];
  const PROVIDER_LABELS = {
    chatgpt: "ChatGPT",
    gemini: "Gemini",
    deepseek: "DeepSeek"
  };
  const DEFAULT_PROVIDER_ENABLED = {
    chatgpt: true,
    gemini: true,
    deepseek: false
  };
  const DEFAULT_COMPATIBILITY_SETTINGS = {
    keepProviderUiVisibleDuringSend: false,
    hideProviderUiAfterCaptureDelay: false
  };
  const writeQueues = new Map();

  function enqueueWrite(queueKey, task) {
    const previous = writeQueues.get(queueKey) || Promise.resolve();
    const next = previous.then(task, task);
    const cleanup = () => {
      if (writeQueues.get(queueKey) === settled) {
        writeQueues.delete(queueKey);
      }
    };
    const settled = next.then(cleanup, cleanup);
    writeQueues.set(queueKey, settled);
    return next;
  }

  function normalizeConversationRef(ref) {
    if (ref && typeof ref === "object") {
      const providerId = normalizeId(ref.providerId || DEFAULT_PROVIDER_ID, DEFAULT_PROVIDER_ID);
      const conversationId = normalizeId(ref.conversationId, "unknown");
      return {
        providerId,
        providerLabel: String(ref.providerLabel || getFallbackProviderLabel(providerId)).trim(),
        conversationId,
        storageId: makeStorageId(providerId, conversationId)
      };
    }

    const conversationId = normalizeId(ref, "unknown");
    return {
      providerId: DEFAULT_PROVIDER_ID,
      providerLabel: DEFAULT_PROVIDER_LABEL,
      conversationId,
      storageId: makeStorageId(DEFAULT_PROVIDER_ID, conversationId)
    };
  }

  function normalizeId(value, fallback) {
    const normalized = String(value || "").trim();
    return normalized || fallback;
  }

  function getFallbackProviderLabel(providerId) {
    return PROVIDER_LABELS[providerId] || providerId || DEFAULT_PROVIDER_LABEL;
  }

  function makeStorageId(providerId, conversationId) {
    return `${providerId}:${conversationId}`;
  }

  function getStorageKey(ref) {
    const normalized = normalizeConversationRef(ref);
    return `${STORAGE_PREFIX}${encodeKeyPart(normalized.providerId)}:${encodeKeyPart(normalized.conversationId)}`;
  }

  function encodeKeyPart(value) {
    return encodeURIComponent(String(value || ""));
  }

  function decodeKeyPart(value) {
    try {
      return decodeURIComponent(value || "");
    } catch (_error) {
      return value || "";
    }
  }

  function getChromeStorage() {
    const api = globalThis.chrome;
    return api?.runtime?.id ? api.storage?.local : undefined;
  }

  function hasStorageAccess() {
    return typeof getChromeStorage()?.get === "function";
  }

  function isExtensionContextInvalidated(error) {
    return /extension context invalidated/i.test(String(error?.message || error || ""));
  }

  function accessChromeStorage(method, value) {
    return new Promise((resolve, reject) => {
      const storage = getChromeStorage();
      if (typeof storage?.[method] !== "function") {
        reject(new Error("Extension context invalidated."));
        return;
      }
      storage[method](value, (result) => {
        const error = globalThis.chrome?.runtime?.lastError;
        if (!hasStorageAccess()) {
          reject(new Error("Extension context invalidated."));
        } else if (error && (method !== "get" || isExtensionContextInvalidated(error))) {
          reject(error);
        } else {
          resolve(error ? null : result);
        }
      });
    });
  }

  async function readChrome(key) {
    return (await accessChromeStorage("get", [key]))?.[key] || null;
  }

  function writeChrome(key, value) {
    return accessChromeStorage("set", { [key]: value });
  }

  async function readAllChrome() {
    return (await accessChromeStorage("get", null)) || {};
  }

  function removeChrome(key) {
    return accessChromeStorage("remove", key);
  }

  function getConversationRefFromKey(key) {
    if (key && key.startsWith(STORAGE_PREFIX)) {
      const rest = key.slice(STORAGE_PREFIX.length);
      const separatorIndex = rest.indexOf(":");
      if (separatorIndex < 0) {
        return null;
      }
      return normalizeConversationRef({
        providerId: decodeKeyPart(rest.slice(0, separatorIndex)),
        conversationId: decodeKeyPart(rest.slice(separatorIndex + 1))
      });
    }

    return null;
  }

  async function readConversation(ref) {
    const conversationRef = normalizeConversationRef(ref);
    const key = getStorageKey(conversationRef);
    const data = await readChrome(key);
    return normalizeConversationData(conversationRef, data);
  }

  async function writeConversation(ref, data) {
    const conversationRef = normalizeConversationRef(ref);
    const key = getStorageKey(conversationRef);
    const threads = Array.isArray(data && data.threads) ? data.threads : [];
    const meta = normalizeConversationMeta(conversationRef, data && data.meta, threads);
    const value = {
      meta,
      threads,
      updatedAt: Date.now()
    };

    await writeChrome(key, value);
    await upsertConversationSummary(buildConversationSummary(conversationRef, value));
    return value;
  }

  function normalizeConversationData(ref, data) {
    const conversationRef = normalizeConversationRef(ref);
    const threads = Array.isArray(data && data.threads) ? data.threads.map((thread) => {
      return normalizeThreadProvider(thread, conversationRef);
    }) : [];
    return {
      meta: normalizeConversationMeta(conversationRef, data && data.meta, threads),
      threads,
      updatedAt: Number(data && data.updatedAt) || getLatestThreadTime(threads)
    };
  }

  function normalizeThreadProvider(thread, conversationRef) {
    if (!thread || typeof thread !== "object") {
      return thread;
    }
    return {
      ...thread,
      sourceProviderId: thread.sourceProviderId || conversationRef.providerId,
      sourceProviderLabel: thread.sourceProviderLabel || conversationRef.providerLabel,
      sourceConversationId: thread.sourceConversationId || conversationRef.conversationId
    };
  }

  function normalizeConversationMeta(ref, meta, threads = []) {
    const conversationRef = normalizeConversationRef({
      ...ref,
      providerLabel: meta && meta.providerLabel || ref.providerLabel
    });
    const firstThread = threads[0] || {};
    const title = String(meta && meta.title || firstThread.sourceTitle || "").trim();
    const url = String(meta && meta.url || firstThread.sourceUrl || getConversationUrl(conversationRef)).trim();
    return {
      providerId: conversationRef.providerId,
      providerLabel: conversationRef.providerLabel,
      conversationId: conversationRef.conversationId,
      storageId: conversationRef.storageId,
      title: title || getFallbackTitle(conversationRef),
      url,
      createdAt: Number(meta && meta.createdAt) || getEarliestThreadTime(threads) || Date.now(),
      updatedAt: Number(meta && meta.updatedAt) || getLatestThreadTime(threads) || Date.now()
    };
  }

  function getConversationUrl(ref) {
    if (!ref.conversationId || ref.conversationId === "new-chat") {
      return "";
    }
    if (ref.providerId === DEFAULT_PROVIDER_ID) {
      return ref.conversationId.startsWith("g/")
        ? `https://chatgpt.com/${ref.conversationId}`
        : `https://chatgpt.com/c/${ref.conversationId}`;
    }
    if (ref.providerId === "gemini") {
      return `https://gemini.google.com/app/${ref.conversationId}`;
    }
    if (ref.providerId === "deepseek") {
      return `https://chat.deepseek.com/a/chat/s/${ref.conversationId}`;
    }
    return "";
  }

  function getFallbackTitle(ref) {
    if (!ref.conversationId || ref.conversationId === "new-chat") {
      return "新会话";
    }
    return `会话 ${ref.conversationId.slice(0, 8)}`;
  }

  function getEarliestThreadTime(threads) {
    return threads.reduce((earliest, thread) => {
      const value = Number(thread && thread.createdAt) || 0;
      return value && (!earliest || value < earliest) ? value : earliest;
    }, 0);
  }

  function getLatestThreadTime(threads) {
    return threads.reduce((latest, thread) => {
      const value = Number(thread && (thread.updatedAt || thread.createdAt)) || 0;
      return value > latest ? value : latest;
    }, 0);
  }

  function getUserMessageCount(threads) {
    return threads.reduce((count, thread) => {
      return count + (Array.isArray(thread && thread.messages)
        ? thread.messages.filter((message) => message && message.role === "user").length
        : 0);
    }, 0);
  }

  function buildConversationSummary(ref, data) {
    const conversationRef = normalizeConversationRef(ref);
    const normalized = normalizeConversationData(conversationRef, data);
    return {
      providerId: normalized.meta.providerId,
      providerLabel: normalized.meta.providerLabel,
      conversationId: normalized.meta.conversationId,
      storageId: normalized.meta.storageId,
      title: normalized.meta.title,
      url: normalized.meta.url,
      threadCount: normalized.threads.length,
      messageCount: getUserMessageCount(normalized.threads),
      createdAt: normalized.meta.createdAt,
      updatedAt: normalized.updatedAt || normalized.meta.updatedAt
    };
  }

  async function readIndex() {
    const index = await readChrome(INDEX_KEY);
    const exists = Boolean(index && Array.isArray(index.conversations));
    return {
      exists,
      conversations: exists
        ? index.conversations.map(normalizeConversationSummary).filter(Boolean)
        : []
    };
  }

  function normalizeConversationSummary(summary) {
    if (!summary || !summary.conversationId) {
      return null;
    }
    const ref = normalizeConversationRef({
      providerId: summary.providerId || DEFAULT_PROVIDER_ID,
      providerLabel: summary.providerLabel || getFallbackProviderLabel(summary.providerId || DEFAULT_PROVIDER_ID),
      conversationId: summary.conversationId
    });
    return {
      ...summary,
      providerId: ref.providerId,
      providerLabel: ref.providerLabel,
      conversationId: ref.conversationId,
      storageId: ref.storageId
    };
  }

  function normalizeIndexConversations(conversations) {
    return (Array.isArray(conversations) ? conversations : [])
      .map(normalizeConversationSummary)
      .filter((item) => item && item.storageId && item.threadCount > 0)
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  }

  function areConversationListsEqual(first, second) {
    return JSON.stringify(normalizeIndexConversations(first)) === JSON.stringify(normalizeIndexConversations(second));
  }

  async function writeIndexUnlocked(conversations) {
    const value = {
      conversations: normalizeIndexConversations(conversations),
      updatedAt: Date.now()
    };
    await writeChrome(INDEX_KEY, value);
    return value;
  }

  async function upsertConversationSummary(summary) {
    const normalized = normalizeConversationSummary(summary);
    if (!normalized) {
      return;
    }
    await enqueueWrite(INDEX_KEY, async () => {
      const index = await readIndex();
      const conversations = index.conversations.filter((item) => item.storageId !== normalized.storageId);
      conversations.push(normalized);
      await writeIndexUnlocked(conversations);
    });
  }

  async function removeConversationSummary(ref) {
    const conversationRef = normalizeConversationRef(ref);
    await enqueueWrite(INDEX_KEY, async () => {
      const index = await readIndex();
      const next = index.conversations.filter((item) => item.storageId !== conversationRef.storageId);
      if (index.exists && next.length === index.conversations.length) {
        return;
      }
      await writeIndexUnlocked(next);
    });
  }

  async function rebuildConversationIndex() {
    return enqueueWrite(INDEX_KEY, async () => {
      const [existingIndex, values] = await Promise.all([readIndex(), readAllChrome()]);
      const conversations = normalizeIndexConversations(
        Object.keys(values)
          .filter((key) => key.startsWith(STORAGE_PREFIX))
          .map((key) => {
            const ref = getConversationRefFromKey(key);
            return ref ? buildConversationSummary(ref, values[key]) : null;
          })
          .filter((summary) => summary && summary.threadCount > 0)
      );
      const shouldWrite = conversations.length > 0
        ? (!existingIndex.exists || !areConversationListsEqual(existingIndex.conversations, conversations))
        : (existingIndex.exists && existingIndex.conversations.length > 0);
      if (shouldWrite) {
        await writeIndexUnlocked(conversations);
      }
      return conversations;
    });
  }

  async function listConversations() {
    const index = await readIndex();
    if (index.conversations.length > 0) {
      return index.conversations.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
    }
    return rebuildConversationIndex();
  }

  async function getConversation(ref) {
    const conversationRef = normalizeConversationRef(ref);
    const data = await readConversation(conversationRef);
    return {
      ...buildConversationSummary(conversationRef, data),
      meta: data.meta,
      threads: data.threads
    };
  }

  async function listThreads(ref) {
    const data = await readConversation(ref);
    return data.threads || [];
  }

  function pickNonEmptyString(...values) {
    for (const value of values) {
      const normalized = String(value || "").trim();
      if (normalized) {
        return normalized;
      }
    }
    return "";
  }

  async function saveThread(thread, conversationMeta = {}, options = {}) {
    const providerId = normalizeId(
      thread.sourceProviderId || conversationMeta.providerId || DEFAULT_PROVIDER_ID,
      DEFAULT_PROVIDER_ID
    );
    const conversationRef = normalizeConversationRef({
      providerId,
      providerLabel: pickNonEmptyString(
        thread.sourceProviderLabel,
        conversationMeta.providerLabel,
        getFallbackProviderLabel(providerId)
      ),
      conversationId: thread.sourceConversationId
    });
    const key = getStorageKey(conversationRef);
    return enqueueWrite(key, async () => {
      const rawData = await readChrome(key);
      const existingMeta = rawData && rawData.meta && typeof rawData.meta === "object" ? rawData.meta : {};
      const data = normalizeConversationData(conversationRef, rawData);
      const threads = data.threads || [];
      const index = threads.findIndex((item) => item.threadId === thread.threadId);
      if (index < 0 && (options.allowCreate === false || options.checkpointToken)) {
        return null;
      }
      if (options.checkpointToken) {
        const stored = threads[index];
        const owner = stored.mainChatItems?.at(-1);
        // Only a pending answer from the same submission can be checkpointed.
        // An older page must not roll a finished or regenerated answer back.
        if (owner?.promptToken !== options.checkpointToken
          || stored.messages?.[owner.assistantMessageIndex]?.status !== "generating"
          || thread.mainChatItems?.at(-1)?.promptToken !== options.checkpointToken
          || thread.messages?.[owner.assistantMessageIndex]?.status !== "generating") {
          return null;
        }
      }
      const nextTitle = pickNonEmptyString(conversationMeta.title, thread.sourceTitle, existingMeta.title);
      const nextUrl = pickNonEmptyString(
        conversationMeta.url,
        thread.sourceUrl,
        existingMeta.url,
        getConversationUrl(conversationRef)
      );
      const nextThread = {
        ...thread,
        sourceProviderId: conversationRef.providerId,
        sourceProviderLabel: conversationRef.providerLabel,
        sourceConversationId: conversationRef.conversationId,
        sourceTitle: nextTitle || getFallbackTitle(conversationRef),
        sourceUrl: nextUrl,
        updatedAt: Date.now()
      };
      if (options.checkpointToken && existingMeta.title === nextThread.sourceTitle
        && existingMeta.url === nextThread.sourceUrl
        && existingMeta.providerLabel === nextThread.sourceProviderLabel
        && getUserMessageCount([threads[index]]) === getUserMessageCount([nextThread])) {
        // The index describes the conversation at send/finish boundaries.
        // A partial answer changes only thread contents, so retain the
        // conversation timestamp and avoid an index read, sort and rewrite.
        threads[index] = nextThread;
        await writeChrome(key, { ...rawData, threads });
        return nextThread;
      }
      if (index >= 0) {
        threads[index] = nextThread;
      } else {
        threads.push(nextThread);
      }

      const metaInput = {
        ...existingMeta,
        providerId: conversationRef.providerId,
        providerLabel: conversationRef.providerLabel,
        conversationId: conversationRef.conversationId,
        title: pickNonEmptyString(conversationMeta.title, existingMeta.title, nextThread.sourceTitle),
        url: pickNonEmptyString(conversationMeta.url, existingMeta.url, nextThread.sourceUrl),
        createdAt: Number(conversationMeta.createdAt) || Number(existingMeta.createdAt) || getEarliestThreadTime(threads) || Date.now(),
        updatedAt: nextThread.updatedAt
      };
      const meta = normalizeConversationMeta(conversationRef, metaInput, threads);

      await writeConversation(conversationRef, { meta, threads });
      return nextThread;
    });
  }

  async function deleteThread(ref, threadId) {
    const conversationRef = normalizeConversationRef(ref);
    const key = getStorageKey(conversationRef);
    return enqueueWrite(key, async () => {
      const data = await readConversation(conversationRef);
      const threads = (data.threads || []).filter((thread) => thread.threadId !== threadId);
      if (threads.length === 0) {
        await removeChrome(key);
        await removeConversationSummary(conversationRef);
        return [];
      }
      await writeConversation(conversationRef, { meta: data.meta, threads });
      return threads;
    });
  }

  async function deleteConversation(ref) {
    const conversationRef = normalizeConversationRef(ref);
    const key = getStorageKey(conversationRef);
    await enqueueWrite(key, async () => {
      await removeChrome(key);
      await removeConversationSummary(conversationRef);
    });
  }

  async function migrateConversation(fromRef, toRef, conversationMeta = {}) {
    const sourceRef = normalizeConversationRef(fromRef);
    const targetRef = normalizeConversationRef(toRef);
    if (sourceRef.storageId === targetRef.storageId) {
      return [];
    }
    const sourceKey = getStorageKey(sourceRef);
    const targetKey = getStorageKey(targetRef);
    return enqueueWrite(sourceKey, async () => {
      const sourceRaw = await readChrome(sourceKey);
      const sourceData = normalizeConversationData(sourceRef, sourceRaw);
      const sourceThreads = sourceData.threads || [];
      if (sourceThreads.length === 0) {
        await removeChrome(sourceKey);
        await removeConversationSummary(sourceRef);
        return [];
      }
      const migrated = await enqueueWrite(targetKey, async () => {
        const targetRaw = await readChrome(targetKey);
        const targetData = normalizeConversationData(targetRef, targetRaw);
        const merged = (targetData.threads || []).slice();
        const nextUrl = pickNonEmptyString(
          conversationMeta.url,
          targetRaw && targetRaw.meta && targetRaw.meta.url,
          getConversationUrl(targetRef)
        );
        const nextTitle = pickNonEmptyString(
          conversationMeta.title,
          targetRaw && targetRaw.meta && targetRaw.meta.title
        );
        sourceThreads.forEach((thread) => {
          const updated = {
            ...thread,
            sourceProviderId: targetRef.providerId,
            sourceProviderLabel: targetRef.providerLabel,
            sourceConversationId: targetRef.conversationId,
            sourceTitle: nextTitle || thread.sourceTitle || getFallbackTitle(targetRef),
            sourceUrl: nextUrl || thread.sourceUrl || ""
          };
          const existingIndex = merged.findIndex((item) => item.threadId === updated.threadId);
          if (existingIndex >= 0) {
            merged[existingIndex] = updated;
          } else {
            merged.push(updated);
          }
        });
        const meta = normalizeConversationMeta(targetRef, {
          ...(sourceRaw && sourceRaw.meta || {}),
          ...(targetRaw && targetRaw.meta || {}),
          providerId: targetRef.providerId,
          providerLabel: targetRef.providerLabel,
          conversationId: targetRef.conversationId,
          title: pickNonEmptyString(conversationMeta.title, targetRaw && targetRaw.meta && targetRaw.meta.title, sourceRaw && sourceRaw.meta && sourceRaw.meta.title),
          url: nextUrl,
          updatedAt: Date.now()
        }, merged);
        await writeConversation(targetRef, { meta, threads: merged });
        return merged;
      });
      await removeChrome(sourceKey);
      await removeConversationSummary(sourceRef);
      return migrated;
    });
  }

  function normalizeSettings(settings) {
    const replyStyle = settings && settings.replyStyle || {};
    const customPrompt = String(replyStyle.customPrompt || "").trim();
    const selectedMode = REPLY_STYLE_MODES.has(replyStyle.mode) ? replyStyle.mode : "default";
    const mode = selectedMode === "custom" && !customPrompt ? "default" : selectedMode;
    return {
      replyStyle: {
        mode,
        customPrompt
      },
      theme: normalizeTheme(settings && settings.theme),
      panelMode: normalizePanelMode(settings && settings.panelMode),
      showPluginMainChatMessages: normalizeShowPluginMainChat(settings && settings.showPluginMainChatMessages),
      providers: normalizeProviderSettings(settings && settings.providers),
      compatibility: normalizeCompatibilitySettings(settings && settings.compatibility)
    };
  }

  function normalizeProviderSettings(providers) {
    const normalized = {};
    PROVIDER_IDS.forEach((providerId) => {
      const value = providers && Object.prototype.hasOwnProperty.call(providers, providerId)
        ? providers[providerId]
        : DEFAULT_PROVIDER_ENABLED[providerId];
      normalized[providerId] = Boolean(value);
    });
    return normalized;
  }

  function normalizeCompatibilitySettings(compatibility) {
    const keepProviderUiVisibleDuringSend = compatibility && Object.prototype.hasOwnProperty.call(compatibility, "keepProviderUiVisibleDuringSend")
      ? Boolean(compatibility.keepProviderUiVisibleDuringSend)
      : DEFAULT_COMPATIBILITY_SETTINGS.keepProviderUiVisibleDuringSend;
    const hideProviderUiAfterCaptureDelay = !keepProviderUiVisibleDuringSend && compatibility && Object.prototype.hasOwnProperty.call(compatibility, "hideProviderUiAfterCaptureDelay")
      ? Boolean(compatibility.hideProviderUiAfterCaptureDelay)
      : DEFAULT_COMPATIBILITY_SETTINGS.hideProviderUiAfterCaptureDelay;
    return {
      keepProviderUiVisibleDuringSend,
      hideProviderUiAfterCaptureDelay
    };
  }

  async function getSettings() {
    return normalizeSettings(await readChrome(SETTINGS_KEY));
  }

  async function writeSettingsUnlocked(settings) {
    const nextSettings = normalizeSettings(settings);
    await writeChrome(SETTINGS_KEY, {
      ...nextSettings,
      updatedAt: Date.now()
    });
    return nextSettings;
  }

  async function saveSettings(settings) {
    return enqueueWrite(SETTINGS_KEY, () => writeSettingsUnlocked(settings));
  }

  async function getReplyStyleSettings() {
    return (await getSettings()).replyStyle;
  }

  async function saveReplyStyleSettings(replyStyle) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        replyStyle
      });
      return saved.replyStyle;
    });
  }

  function normalizeTheme(theme) {
    if (globalThis.CGQATheme && typeof CGQATheme.normalizeTheme === "function") {
      return CGQATheme.normalizeTheme(theme);
    }
    const value = String(theme || "").trim();
    return THEME_MODES.has(value) ? value : DEFAULT_THEME;
  }

  async function getThemeSettings() {
    return (await getSettings()).theme;
  }

  async function saveThemeSettings(theme) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        theme
      });
      return saved.theme;
    });
  }

  function normalizePanelMode(panelMode) {
    const value = String(panelMode || "").trim();
    return PANEL_MODES.has(value) ? value : DEFAULT_PANEL_MODE;
  }

  function normalizeShowPluginMainChat(value) {
    return value === undefined ? DEFAULT_SHOW_PLUGIN_MAIN_CHAT : Boolean(value);
  }

  async function getShowPluginMainChatSettings() {
    return (await getSettings()).showPluginMainChatMessages;
  }

  async function saveShowPluginMainChatSettings(show) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        showPluginMainChatMessages: Boolean(show)
      });
      return saved.showPluginMainChatMessages;
    });
  }

  async function getPanelModeSettings() {
    return (await getSettings()).panelMode;
  }

  async function savePanelModeSettings(panelMode) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        panelMode
      });
      return saved.panelMode;
    });
  }

  async function getProviderSettings() {
    return (await getSettings()).providers;
  }

  async function saveProviderSettings(providers) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        providers: {
          ...current.providers,
          ...providers
        }
      });
      return saved.providers;
    });
  }

  async function isProviderEnabled(providerId) {
    const providers = await getProviderSettings();
    return Boolean(providers && providers[providerId]);
  }

  async function getCompatibilitySettings() {
    return (await getSettings()).compatibility;
  }

  async function saveCompatibilitySettings(compatibility) {
    return enqueueWrite(SETTINGS_KEY, async () => {
      const current = await getSettings();
      const saved = await writeSettingsUnlocked({
        ...current,
        compatibility: {
          ...current.compatibility,
          ...compatibility
        }
      });
      return saved.compatibility;
    });
  }

  globalThis.CGQAStorage = {
    getStorageKey,
    hasStorageAccess,
    isExtensionContextInvalidated,
    listConversations,
    getConversation,
    listThreads,
    saveThread,
    deleteThread,
    deleteConversation,
    migrateConversation,
    rebuildConversationIndex,
    getSettings,
    saveSettings,
    getReplyStyleSettings,
    saveReplyStyleSettings,
    getThemeSettings,
    saveThemeSettings,
    normalizePanelMode,
    getPanelModeSettings,
    savePanelModeSettings,
    getShowPluginMainChatSettings,
    saveShowPluginMainChatSettings,
    getProviderSettings,
    saveProviderSettings,
    isProviderEnabled,
    getCompatibilitySettings,
    saveCompatibilitySettings
  };
})();
