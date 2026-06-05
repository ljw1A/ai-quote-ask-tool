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
    queuedLoadOptions: null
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
      if (Object.keys(changes).some((key) => key.startsWith("cgqa:") && key !== "cgqa:settings:v1")) {
        load();
      }
    });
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
    if (state.loading) {
      state.queuedLoadOptions = {
        rebuildIndex: Boolean(state.queuedLoadOptions && state.queuedLoadOptions.rebuildIndex || options.rebuildIndex)
      };
      return;
    }

    state.loading = true;
    try {
      state.conversations = options.rebuildIndex
        ? await CGQAStorage.rebuildConversationIndex()
        : await CGQAStorage.listConversations();
      if (!state.conversations.some((item) => item.storageId === state.activeStorageId)) {
        state.activeStorageId = state.conversations[0] && state.conversations[0].storageId || "";
      }
      renderConversations();
      await renderActiveConversation();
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
    listEl.replaceChildren();
    countEl.textContent = String(state.conversations.length);

    groupConversationsByProvider(state.conversations).forEach((group) => {
      listEl.append(renderProviderGroup(group));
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
    item.classList.toggle("is-active", conversation.storageId === state.activeStorageId);
    item.querySelector(".conversation-title").textContent = conversation.title || "未命名会话";
    item.querySelector(".conversation-meta").textContent = `${conversation.threadCount || 0} 个提问 · ${formatTime(conversation.updatedAt)}`;
    item.addEventListener("click", async () => {
      state.activeStorageId = conversation.storageId;
      renderConversations();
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

  async function renderActiveConversation() {
    if (!state.activeStorageId) {
      showEmpty();
      return;
    }

    const summary = state.conversations.find((item) => item.storageId === state.activeStorageId);
    if (!summary) {
      showEmpty();
      return;
    }

    const conversation = await CGQAStorage.getConversation(summary);
    if (!conversation.threads.length) {
      showEmpty();
      return;
    }

    emptyEl.hidden = true;
    detailEl.hidden = false;
    detailEl.replaceChildren(
      renderConversationSummary(conversation),
      renderThreadList(conversation)
    );
  }

  function showEmpty() {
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
    conversation.threads
      .slice()
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
      .forEach((thread) => list.append(renderThreadCard(conversation, thread)));
    return list;
  }

  function renderThreadCard(conversation, thread) {
    const card = createElement("article", "thread-card");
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
    return item;
  }

  function createMessageBody(message) {
    const body = createElement("div", "message-body");
    const html = getRenderableMessageHtml(message);
    if (html) {
      const htmlBody = createElement("div", "message-html");
      htmlBody.innerHTML = html;
      body.classList.add("is-html");
      body.append(htmlBody);
    } else {
      body.append(document.createTextNode(message.content || ""));
    }
    const time = createElement("time", "message-time", formatClock(message.createdAt));
    const date = getValidDate(message.createdAt);
    if (date) {
      time.dateTime = date.toISOString();
    }
    body.append(time);
    return body;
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
