(function () {
  "use strict";

  const PROVIDER_ORDER = ["chatgpt", "gemini", "deepseek"];
  const PROVIDER_LABELS = {
    chatgpt: "ChatGPT",
    gemini: "Gemini",
    deepseek: "DeepSeek"
  };

  const state = {
    conversations: [],
    activeStorageId: "",
    loading: false,
    queuedLoadOptions: null,
    activeRenderRequestId: 0,
    renderedStorageId: "",
    renderedCards: new Map(),
    pendingReload: null,
    storageReloadTimer: 0
  };

  const listEl = document.getElementById("conversation-list");
  const countEl = document.getElementById("conversation-count");
  const emptyEl = document.getElementById("thread-empty");
  const detailEl = document.getElementById("thread-detail");
  const themeSelect = document.getElementById("theme-select");
  const conversationTemplate = document.getElementById("conversation-template");

  document.getElementById("refresh").addEventListener("click", () => load({ rebuildIndex: true }));
  themeSelect.addEventListener("change", async () => {
    const savedTheme = await CGQAStorage.saveThemeSettings(themeSelect.value);
    applyTheme(savedTheme);
  });

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") {
        return;
      }
      if (changes["cgqa:settings:v1"]) {
        loadTheme().catch((error) => console.error("[CGQA] manager theme sync failed", error));
      }
      const active = state.conversations.find((item) => item.storageId === state.activeStorageId);
      const list = Boolean(changes["cgqa:index:v3"]);
      const detail = Boolean(active && changes[CGQAStorage.getStorageKey(active)]);
      if (list || detail) {
        scheduleStorageReload({ list, detail });
      }
    });
  }

  function mergeReload(previous, next) {
    return {
      list: Boolean(previous?.list || next.list),
      detail: Boolean(previous?.detail || next.detail),
      rebuildIndex: Boolean(previous?.rebuildIndex || next.rebuildIndex)
    };
  }

  function scheduleStorageReload(options) {
    state.pendingReload = mergeReload(state.pendingReload, options);
    clearTimeout(state.storageReloadTimer);
    state.storageReloadTimer = setTimeout(() => {
      state.storageReloadTimer = 0;
      const pending = state.pendingReload;
      state.pendingReload = null;
      load(pending).catch((error) => console.error("[CGQA] manager storage reload failed", error));
    }, 120);
  }

  async function loadTheme() {
    const theme = await CGQAStorage.getThemeSettings();
    applyTheme(theme);
  }

  function applyTheme(theme) {
    const normalized = CGQATheme.applyTheme(theme);
    CGQATheme.renderThemeOptions(themeSelect, normalized);
  }

  async function load(options = {}) {
    const request = { list: true, detail: true, ...options };
    if (state.loading) {
      state.queuedLoadOptions = mergeReload(state.queuedLoadOptions, request);
      return;
    }

    state.loading = true;
    try {
      if (request.list) {
        state.conversations = request.rebuildIndex
          ? await CGQAStorage.rebuildConversationIndex()
          : await CGQAStorage.listConversations();
        if (!state.conversations.some((item) => item.storageId === state.activeStorageId)) {
          state.activeStorageId = state.conversations[0]?.storageId || "";
          request.detail = true;
        }
        renderConversations();
      }
      if (request.detail) {
        await renderActiveConversation();
      }
    } finally {
      state.loading = false;
      if (state.queuedLoadOptions) {
        const nextOptions = state.queuedLoadOptions;
        state.queuedLoadOptions = null;
        await load(nextOptions);
      }
    }
  }

  function renderConversations() {
    const previousScrollTop = listEl.scrollTop;
    listEl.replaceChildren();
    countEl.textContent = String(state.conversations.length);

    groupConversationsByProvider(state.conversations).forEach((group) => {
      listEl.append(renderProviderGroup(group));
    });
    listEl.scrollTop = previousScrollTop;
  }

  function updateActiveConversationItem() {
    listEl.querySelectorAll(".conversation-item").forEach((item) => {
      item.classList.toggle("is-active", item.dataset.storageId === state.activeStorageId);
    });
  }

  function renderProviderGroup(group) {
    const section = createElement("section", "conversation-provider-group");
    const header = createElement("header", "conversation-provider-header");
    header.append(
      createElement("span", "conversation-provider-label", group.providerLabel),
      createElement("span", "conversation-provider-count", `${group.conversations.length} 个会话`)
    );
    section.append(header);

    const items = createElement("div", "conversation-provider-list");
    group.conversations.forEach((conversation) => {
      items.append(renderConversationItem(conversation));
    });
    section.append(items);
    return section;
  }

  function renderConversationItem(conversation) {
    const item = conversationTemplate.content.firstElementChild.cloneNode(true);
    item.dataset.storageId = conversation.storageId;
    item.classList.toggle("is-active", conversation.storageId === state.activeStorageId);
    item.querySelector(".conversation-title").textContent = conversation.title || "未命名会话";
    item.querySelector(".conversation-meta").textContent = `${conversation.threadCount || 0} 个提问 · ${formatTime(conversation.updatedAt)}`;
    item.addEventListener("click", async () => {
      if (state.activeStorageId === conversation.storageId) {
        return;
      }
      state.activeStorageId = conversation.storageId;
      updateActiveConversationItem();
      await renderActiveConversation();
    });
    return item;
  }

  function groupConversationsByProvider(conversations) {
    const groupsById = new Map();
    conversations.forEach((conversation) => {
      const providerId = normalizeProviderId(conversation.providerId);
      if (!groupsById.has(providerId)) {
        groupsById.set(providerId, {
          providerId,
          providerLabel: getProviderLabel(conversation, providerId),
          updatedAt: 0,
          conversations: []
        });
      }
      const group = groupsById.get(providerId);
      group.updatedAt = Math.max(group.updatedAt, Number(conversation.updatedAt) || 0);
      group.conversations.push(conversation);
    });

    return Array.from(groupsById.values())
      .map((group) => {
        return {
          ...group,
          conversations: group.conversations
            .slice()
            .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
        };
      })
      .sort(compareProviderGroups);
  }

  function compareProviderGroups(first, second) {
    const firstRank = getProviderSortRank(first.providerId);
    const secondRank = getProviderSortRank(second.providerId);
    if (firstRank !== secondRank) {
      return firstRank - secondRank;
    }
    return (Number(second.updatedAt) || 0) - (Number(first.updatedAt) || 0);
  }

  function getProviderSortRank(providerId) {
    const index = PROVIDER_ORDER.indexOf(providerId);
    return index >= 0 ? index : PROVIDER_ORDER.length;
  }

  function normalizeProviderId(providerId) {
    return String(providerId || "chatgpt").trim().toLowerCase() || "chatgpt";
  }

  function getProviderLabel(conversation, providerId) {
    return String(conversation.providerLabel || PROVIDER_LABELS[providerId] || providerId || "AI").trim() || "AI";
  }

  function captureDetailDisclosureStates() {
    const openStates = new Map();
    detailEl.querySelectorAll(".thread-card").forEach((card) => {
      const threadId = card.dataset.threadId;
      if (!threadId) {
        return;
      }
      openStates.set(
        threadId,
        Array.from(card.querySelectorAll("details")).map((detail) => Boolean(detail.open))
      );
    });
    return openStates;
  }

  function restoreDetailDisclosureStates(openStates) {
    if (!openStates || openStates.size === 0) {
      return;
    }
    detailEl.querySelectorAll(".thread-card").forEach((card) => {
      const states = openStates.get(card.dataset.threadId);
      if (!states || states.length === 0) {
        return;
      }
      card.querySelectorAll("details").forEach((detail, index) => {
        if (index < states.length) {
          detail.open = states[index];
        }
      });
    });
  }

  async function renderActiveConversation() {
    const requestId = ++state.activeRenderRequestId;
    const targetStorageId = state.activeStorageId;
    if (!targetStorageId) {
      showEmpty();
      return;
    }

    const summary = state.conversations.find((item) => item.storageId === targetStorageId);
    if (!summary) {
      showEmpty();
      return;
    }

    const conversation = await CGQAStorage.getConversation(summary);
    if (requestId !== state.activeRenderRequestId || state.activeStorageId !== targetStorageId) {
      return;
    }
    if (!conversation.threads.length) {
      showEmpty();
      return;
    }

    const sameConversation = state.renderedStorageId === targetStorageId;
    const openStates = sameConversation ? captureDetailDisclosureStates() : null;
    if (!sameConversation) {
      state.renderedCards.clear();
    }
    state.renderedStorageId = targetStorageId;
    emptyEl.hidden = true;
    detailEl.hidden = false;
    detailEl.replaceChildren(
      renderConversationSummary(conversation),
      renderThreadList(conversation)
    );
    restoreDetailDisclosureStates(openStates);
  }

  function showEmpty() {
    state.renderedStorageId = "";
    state.renderedCards.clear();
    emptyEl.hidden = false;
    detailEl.hidden = true;
    detailEl.replaceChildren();
  }

  function renderConversationSummary(conversation) {
    const section = createElement("section", "conversation-summary");
    const text = createElement("div");
    text.append(
      createElement("h2", "", conversation.title || "未命名会话"),
      createElement("div", "summary-meta", `${conversation.providerLabel || "AI"} · ${conversation.threadCount} 个提问 · ${conversation.messageCount} 条用户追问 · 更新于 ${formatTime(conversation.updatedAt)}`)
    );

    const actions = createElement("div", "summary-actions");
    if (conversation.url) {
      const open = createElement("a", "open-link", "打开原会话");
      open.href = conversation.url;
      open.target = "_blank";
      open.rel = "noreferrer";
      actions.append(open);
    }

    const remove = createElement("button", "danger-button", "删除会话记录");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (!confirm("删除当前会话下的所有提问记录？")) {
        return;
      }
      await CGQAStorage.deleteConversation(conversation);
      state.activeStorageId = "";
      await load();
    });
    actions.append(remove);
    section.append(text, actions);
    return section;
  }

  function renderThreadList(conversation) {
    const list = createElement("div", "thread-list");
    const nextCards = new Map();
    const ref = {
      providerId: conversation.providerId,
      providerLabel: conversation.providerLabel,
      conversationId: conversation.conversationId
    };
    conversation.threads
      .slice()
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
      .forEach((thread) => {
        const previous = thread.threadId && state.renderedCards.get(thread.threadId);
        const card = previous && previous.label === ref.providerLabel && sameCardContent(previous.thread, thread)
          ? previous.card
          : renderThreadCard(ref, thread);
        list.append(card);
        if (thread.threadId) {
          nextCards.set(thread.threadId, { card, thread, label: ref.providerLabel });
        }
      });
    state.renderedCards = nextCards;
    return list;
  }

  function sameCardContent(previous, thread) {
    const messages = thread.messages || [];
    return previous.updatedAt === thread.updatedAt && previous.createdAt === thread.createdAt
      && previous.displayIndex === thread.displayIndex && previous.threadType === thread.threadType
      && previous.quoteText === thread.quoteText && previous.sourceProviderLabel === thread.sourceProviderLabel
      && (previous.messages || []).length === messages.length
      && messages.every((message, index) => {
        const old = previous.messages[index];
        return old.role === message.role && old.createdAt === message.createdAt
          && old.contentFormat === message.contentFormat && old.content === message.content && old.html === message.html;
      });
  }

  function renderThreadCard(conversation, thread) {
    const card = createElement("article", "thread-card");
    if (thread && thread.threadId) {
      card.dataset.threadId = thread.threadId;
    }
    const header = createElement("header", "thread-card-header");
    const titleWrap = createElement("div");
    const quickAsk = thread && thread.threadType === "quick";
    titleWrap.append(
      createElement("h3", "thread-card-title", `${quickAsk ? "隐藏提问" : "提问"} ${thread.displayIndex || ""}`),
      createElement("div", "thread-card-time", formatTime(thread.updatedAt || thread.createdAt))
    );
    const remove = createElement("button", "danger-button", "删除提问");
    remove.type = "button";
    remove.addEventListener("click", async () => {
      if (!confirm("删除这条提问记录？")) {
        return;
      }
      await CGQAStorage.deleteThread(conversation, thread.threadId);
      await load();
    });
    header.append(titleWrap, remove);

    const quote = createElement("blockquote", "quote-block", quickAsk ? "无引用内容，通过侧栏直接提问。" : thread.quoteText || "");
    const messages = createElement("div", "message-list");
    const assistantLabel = String(thread.sourceProviderLabel || conversation.providerLabel || "AI").trim() || "AI";
    (thread.messages || []).forEach((message) => messages.append(renderMessage(message, assistantLabel)));
    card.append(header, quote, messages);
    return card;
  }

  function renderMessage(message, assistantLabel) {
    const item = createElement("section", `message-item message-${message.role || "assistant"}`);
    item.append(
      createElement("div", "message-label", message.role === "user" ? "你" : assistantLabel),
      createMessageBody(message)
    );
    const timeText = formatClock(message.createdAt);
    if (timeText) {
      const time = createElement("time", "message-time", timeText);
      const date = getValidDate(message.createdAt);
      if (date) {
        time.dateTime = date.toISOString();
      }
      item.append(time);
    }
    return item;
  }

  function createMessageBody(message) {
    const body = createElement("div", "message-body");
    const html = getRenderableMessageHtml(message);
    if (html) {
      const htmlBody = createElement("div", "message-html");
      htmlBody.innerHTML = html;
      enhanceRenderedRichHtml(htmlBody);
      body.classList.add("is-html");
      body.append(htmlBody);
    } else {
      body.append(document.createTextNode(message.content || ""));
    }
    return body;
  }

  function createCodeSvgIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "cgqa-code-copy-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "14");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const paths = name === "check"
      ? ["M20 6L9 17l-5-5"]
      : ["M9 9h10v10H9z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"];
    paths.forEach((pathData) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      svg.append(path);
    });
    return svg;
  }

  async function copyTextToClipboard(text) {
    const value = String(text || "");
    if (!value) {
      return false;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (_error) {
        // Fall through to execCommand fallback.
      }
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      (document.body || document.documentElement).append(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return Boolean(copied);
    } catch (_error) {
      return false;
    }
  }

  function formatCodeBlockLangLabel(lang) {
    const value = String(lang || "").trim().toLowerCase();
    if (!value || /^(?:text|plaintext|plain|none)$/i.test(value)) {
      return "纯文本";
    }
    const displayMap = {
      cpp: "c++",
      csharp: "c#",
      fsharp: "f#",
      "objective-cpp": "objective-c++"
    };
    return displayMap[value] || value;
  }

  function enhanceCodeBlock(pre) {
    if (!pre || !pre.parentNode || pre.closest(".cgqa-code-block")) {
      return;
    }
    const code = pre.querySelector(":scope > code");
    const langClass = code && [...code.classList].find((name) => /^language-[\w-]+$/.test(name));
    const lang = langClass ? langClass.slice("language-".length) : "";
    const isNamedLang = Boolean(lang && !/^(?:text|plaintext|plain|none)$/i.test(lang));
    if (isNamedLang) {
      pre.dataset.cgqaLang = lang;
    } else {
      delete pre.dataset.cgqaLang;
    }

    const wrapper = createElement("div", "cgqa-code-block");
    if (isNamedLang) {
      wrapper.dataset.cgqaLang = lang;
    }
    const header = createElement("div", "cgqa-code-header");
    const langLabel = createElement("span", "cgqa-code-lang", formatCodeBlockLangLabel(lang));
    const copyButton = createElement("button", "cgqa-code-copy");
    copyButton.type = "button";
    const renderCopyButtonState = (copied) => {
      copyButton.classList.toggle("is-copied", copied);
      copyButton.replaceChildren(
        createCodeSvgIcon(copied ? "check" : "copy"),
        createElement("span", "cgqa-code-copy-label", copied ? "已复制" : "复制代码")
      );
      const label = copied ? "已复制" : "复制代码";
      copyButton.title = label;
      copyButton.setAttribute("aria-label", label);
    };
    renderCopyButtonState(false);

    let resetTimer = 0;
    copyButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const sourceText = code ? code.textContent : pre.textContent;
      const ok = await copyTextToClipboard(sourceText);
      if (!ok) {
        return;
      }
      renderCopyButtonState(true);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        if (copyButton.isConnected) {
          renderCopyButtonState(false);
        }
      }, 1500);
    });

    header.append(langLabel, copyButton);
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.append(header, pre);
  }

  const WIDGET_TYPE_LABELS = {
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

  function formatWidgetTypeLabel(widgetType) {
    const raw = String(widgetType || "").trim();
    if (!raw) {
      return "交互演示";
    }
    const upper = raw.toUpperCase();
    if (WIDGET_TYPE_LABELS[upper]) {
      return `交互演示 · ${WIDGET_TYPE_LABELS[upper]}`;
    }
    const pretty = raw
      .replace(/[_-]+/g, " ")
      .replace(/\b([a-z])/gi, (match) => match.toUpperCase())
      .trim();
    return pretty ? `交互演示 · ${pretty}` : "交互演示";
  }

  function enhanceRenderedRichHtml(container) {
    container.querySelectorAll(".cgqa-rich-citation").forEach((pill) => {
      const last = pill.lastChild;
      if (!last || last.nodeType !== Node.TEXT_NODE) {
        return;
      }
      const match = last.nodeValue.match(/^(.*\S)(\s+)(\+\d{1,3})$/);
      if (!match) {
        return;
      }
      last.nodeValue = `${match[1]}${match[2]}`;
      pill.append(createElement("span", "cgqa-citation-count", match[3]));
    });
    container.querySelectorAll(".cgqa-rich-widget").forEach((card) => {
      if (card.querySelector(":scope > .cgqa-rich-widget-header")) {
        return;
      }
      const header = createElement("div", "cgqa-rich-widget-header");
      header.append(createElement("span", "cgqa-rich-widget-badge", formatWidgetTypeLabel(card.getAttribute("data-cgqa-widget-type"))));
      card.prepend(header);
    });
    Array.from(container.querySelectorAll("pre")).forEach(enhanceCodeBlock);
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

  function formatTime(timestamp) {
    const date = getValidDate(timestamp);
    if (!date) {
      return "未知时间";
    }
    return date.toLocaleString([], {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function formatClock(timestamp) {
    const date = getValidDate(timestamp);
    return date ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  }

  function getValidDate(timestamp) {
    const date = new Date(Number(timestamp) || 0);
    return Number.isNaN(date.getTime()) || date.getTime() <= 0 ? null : date;
  }

  loadTheme().catch((error) => console.error("[CGQA] manager theme load failed", error));
  load().catch((error) => {
    console.error("[CGQA] manager load failed", error);
    showEmpty();
  });
})();
