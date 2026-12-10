(function () {
  "use strict";

  const SIDEPANEL_PORT_NAME = "cgqa-sidepanel";
  const TAB_BRIDGE_PORT_NAME = "cgqa-sidepanel-bridge";
  const sessions = new Set();

  if (chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === "function") {
    try {
      const behavior = chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
      if (behavior && typeof behavior.catch === "function") {
        behavior.catch(() => {});
      }
    } catch (_error) {
      // Ignore unsupported sidePanel behavior option.
    }
  }

  function safePostMessage(port, message) {
    if (!port) {
      return false;
    }
    try {
      port.postMessage(message);
      return true;
    } catch (_error) {
      return false;
    }
  }

  function detachTabBridge(session, reason) {
    const tabPort = session && session.tabPort;
    if (!tabPort) {
      return;
    }
    session.tabPort = null;
    safePostMessage(tabPort, {
      type: "SIDEPANEL_DETACH",
      reason: reason || "panel-closed"
    });
    try {
      tabPort.disconnect();
    } catch (_error) {
      // Ignore already disconnected port.
    }
  }

  function attachTabBridge(session, tabId) {
    if (!session || session.disposed || session.activeTabId !== tabId || !Number.isInteger(tabId)) {
      return;
    }
    if (session.tabPort) {
      detachTabBridge(session, "rebind");
    }

    safePostMessage(session.port, {
      type: "TAB_STATUS",
      tabId,
      status: "connecting"
    });

    if (!chrome.tabs || typeof chrome.tabs.connect !== "function") {
      safePostMessage(session.port, {
        type: "TAB_STATUS",
        tabId,
        status: "unsupported"
      });
      return;
    }

    let tabPort = null;
    try {
      tabPort = chrome.tabs.connect(tabId, { name: TAB_BRIDGE_PORT_NAME });
    } catch (_error) {
      safePostMessage(session.port, {
        type: "TAB_STATUS",
        tabId,
        status: "unsupported"
      });
      return;
    }

    session.tabPort = tabPort;
    let receivedContentEvent = false;
    const resumeThreadId = String(session.resumeThreadId || "");
    session.resumeThreadId = "";
    safePostMessage(tabPort, {
      type: "SIDEPANEL_ATTACH",
      resumeThreadId
    });

    tabPort.onMessage.addListener((payload) => {
      if (session.disposed || session.tabPort !== tabPort || session.activeTabId !== tabId) {
        return;
      }
      receivedContentEvent = true;
      safePostMessage(session.port, {
        type: "CONTENT_EVENT",
        tabId,
        payload
      });
    });

    tabPort.onDisconnect.addListener(() => {
      void (chrome.runtime && chrome.runtime.lastError);
      if (session.tabPort !== tabPort) {
        return;
      }
      session.tabPort = null;
      if (!session.disposed && session.activeTabId === tabId) {
        safePostMessage(session.port, {
          type: "TAB_STATUS",
          tabId,
          status: receivedContentEvent ? "disconnected" : "unsupported"
        });
      }
    });
  }

  function bindSessionToTab(session, nextTabId, reason = "tab-switch") {
    if (!session || session.disposed) {
      return;
    }
    const tabId = Number.isInteger(nextTabId) ? nextTabId : null;
    if (session.activeTabId === tabId && session.tabPort) {
      safePostMessage(session.port, {
        type: "TAB_BINDING",
        tabId,
        windowId: session.windowId
      });
      return;
    }

    detachTabBridge(session, reason);
    session.activeTabId = tabId;
    safePostMessage(session.port, {
      type: "TAB_BINDING",
      tabId,
      windowId: session.windowId
    });

    if (Number.isInteger(tabId)) {
      attachTabBridge(session, tabId);
      return;
    }

    safePostMessage(session.port, {
      type: "TAB_STATUS",
      tabId: null,
      status: "unsupported"
    });
  }

  function resolveInitialTab(session, message) {
    if (Number.isInteger(message.windowId)) {
      session.windowId = message.windowId;
    }
    session.resumeThreadId = typeof message.resumeThreadId === "string" ? message.resumeThreadId : "";
    if (Number.isInteger(message.tabId)) {
      bindSessionToTab(session, message.tabId, "init");
      return;
    }
    if (!chrome.tabs || typeof chrome.tabs.query !== "function") {
      bindSessionToTab(session, null, "init");
      return;
    }
    const query = Number.isInteger(session.windowId)
      ? { active: true, windowId: session.windowId }
      : { active: true, lastFocusedWindow: true };
    chrome.tabs.query(query, (tabs) => {
      void (chrome.runtime && chrome.runtime.lastError);
      if (session.disposed) {
        return;
      }
      const activeTab = Array.isArray(tabs) ? tabs[0] : null;
      if (activeTab && Number.isInteger(activeTab.windowId) && !Number.isInteger(session.windowId)) {
        session.windowId = activeTab.windowId;
      }
      bindSessionToTab(session, activeTab ? activeTab.id : null, "init");
    });
  }

  if (chrome.runtime && chrome.runtime.onConnect) {
    chrome.runtime.onConnect.addListener((port) => {
      if (!port || port.name !== SIDEPANEL_PORT_NAME) {
        return;
      }

      const session = {
        port,
        windowId: null,
        activeTabId: null,
        resumeThreadId: "",
        closingByUser: false,
        tabPort: null,
        disposed: false
      };
      sessions.add(session);

      port.onMessage.addListener((message) => {
        if (session.disposed || !message || typeof message !== "object") {
          return;
        }
        if (message.type === "SIDEPANEL_PING") {
          safePostMessage(port, { type: "SIDEPANEL_PONG" });
          return;
        }
        if (message.type === "SIDEPANEL_CLOSING") {
          session.closingByUser = true;
          detachTabBridge(session, "panel-closed");
          return;
        }
        if (message.type === "SIDEPANEL_INIT") {
          resolveInitialTab(session, message);
          return;
        }
        if (message.type === "SIDEPANEL_ACTION") {
          if (message.tabId !== session.activeTabId) {
            return;
          }
          if (session.tabPort) {
            safePostMessage(session.tabPort, {
              type: "SIDEPANEL_ACTION",
              action: message.action
            });
            return;
          }
          if (message.action && message.action.kind === "requestSnapshot" && Number.isInteger(session.activeTabId)) {
            attachTabBridge(session, session.activeTabId);
          }
        }
      });

      port.onDisconnect.addListener(() => {
        session.disposed = true;
        sessions.delete(session);
        detachTabBridge(session, session.closingByUser ? "panel-closed" : "bridge-disconnected");
      });
    });
  }

  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener((activeInfo) => {
      if (!activeInfo || !Number.isInteger(activeInfo.tabId)) {
        return;
      }
      sessions.forEach((session) => {
        if (!session.disposed && session.windowId === activeInfo.windowId) {
          bindSessionToTab(session, activeInfo.tabId, "tab-switch");
        }
      });
    });
  }

  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (!Number.isInteger(tabId) || !changeInfo || (changeInfo.status !== "complete" && !changeInfo.url)) {
        return;
      }
      sessions.forEach((session) => {
        if (!session.disposed && session.activeTabId === tabId && !session.tabPort) {
          attachTabBridge(session, tabId);
        }
      });
    });
  }

  if (chrome.tabs && chrome.tabs.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      if (!Number.isInteger(tabId)) {
        return;
      }
      sessions.forEach((session) => {
        if (!session.disposed && session.activeTabId === tabId) {
          detachTabBridge(session, "tab-switch");
          session.activeTabId = null;
          safePostMessage(session.port, {
            type: "TAB_STATUS",
            tabId: null,
            status: "unsupported"
          });
        }
      });
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== "object") {
      return false;
    }

    if (message.type === "CGQA_OPEN_MANAGER") {
      chrome.tabs.create({ url: chrome.runtime.getURL("manager.html") }, () => {
        if (chrome.runtime.lastError) {
          sendResponse({
            ok: false,
            message: chrome.runtime.lastError.message || "打开提问管理失败。"
          });
          return;
        }
        sendResponse({ ok: true });
      });
      return true;
    }

    if (message.type === "CGQA_OPEN_EXTERNAL_URL") {
      let targetUrl = "";
      try {
        const parsed = new URL(String(message.url || "").trim());
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          targetUrl = parsed.href;
        }
      } catch (_error) {
        targetUrl = "";
      }
      if (!targetUrl) {
        sendResponse({ ok: false, message: "无效的链接地址。" });
        return false;
      }
      chrome.tabs.create({ url: targetUrl }, () => {
        if (chrome.runtime.lastError) {
          sendResponse({
            ok: false,
            message: chrome.runtime.lastError.message || "打开外部链接失败。"
          });
          return;
        }
        sendResponse({ ok: true });
      });
      return true;
    }

    if (message.type === "CGQA_OPEN_SIDEPANEL") {
      const tabId = Number.isInteger(message.tabId)
        ? message.tabId
        : (sender && sender.tab && Number.isInteger(sender.tab.id) ? sender.tab.id : null);
      if (!Number.isInteger(tabId)) {
        sendResponse({ ok: false, message: "找不到当前标签页。" });
        return false;
      }
      if (!chrome.sidePanel || typeof chrome.sidePanel.open !== "function") {
        sendResponse({ ok: false, message: "当前浏览器不支持自动打开侧边栏。" });
        return false;
      }
      // Invoke chrome.sidePanel.open synchronously inside onMessage to preserve user gesture.
      try {
        const result = chrome.sidePanel.open({ tabId });
        if (result && typeof result.then === "function") {
          result.then(() => {
            sendResponse({ ok: true });
          }).catch((error) => {
            sendResponse({
              ok: false,
              message: error && error.message || "无法自动打开浏览器侧边栏。"
            });
          });
          return true;
        }
        sendResponse({ ok: true });
        return false;
      } catch (error) {
        sendResponse({
          ok: false,
          message: error && error.message || "无法自动打开浏览器侧边栏。"
        });
        return false;
      }
    }

    if (message.type === "CGQA_CONTENT_READY") {
      const tabId = sender && sender.tab && Number.isInteger(sender.tab.id) ? sender.tab.id : null;
      if (Number.isInteger(tabId)) {
        sessions.forEach((session) => {
          if (!session.disposed && session.activeTabId === tabId && !session.tabPort) {
            attachTabBridge(session, tabId);
          }
        });
      }
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
})();
