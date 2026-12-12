// Development-only end-to-end browser checks for native Side Panel mode,
// popup/dock mode switching, synchronous chrome.sidePanel.open user gesture,
// multi-tab isolation, full bidirectional sync, unsupported empty states and
// close cleanup (composer visibility + scroll lock).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");

const project = path.resolve(__dirname, "..");

function modernMessage(role, id, body) {
  const content = role === "user"
    ? `<div data-user-message-bubble>${body}</div>`
    : `<div data-chatgpt-selection-message-id='${id}'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-rZKhxa'><div class='DilResponseRoot-HfQrEh'>${body}</div></div></div></div>`;
  return `<div data-chatgpt-search-message-ids='${id}'><div class='block-BQZwFn'>${content}</div></div>`;
}

class ExtensionTestHub {
  constructor() {
    this.storage = {};
    this.tabs = new Map();
    this.activeTabByWindow = new Map([[1, 101]]);
    this.sidePanelPage = null;
    this.popupPage = null;
    this.sidePanelOpenCalls = [];
    this.sidePanelOpenShouldFail = false;
    this.createdTabs = [];
    this.nextPortId = 1;
    this.bgListeners = {
      onMessage: new Set(),
      onConnect: new Set(),
      onTabActivated: new Set(),
      onTabUpdated: new Set(),
      onTabRemoved: new Set()
    };
    this.bgPorts = new Map();
    this.storageChangeSubscribers = new Set();
    this.bgRuntime = null;
    this._inSyncMessageDispatch = false;
    this._bootBackground();
  }

  _bootBackground() {
    this.bgListeners = {
      onMessage: new Set(),
      onConnect: new Set(),
      onTabActivated: new Set(),
      onTabUpdated: new Set(),
      onTabRemoved: new Set()
    };
    const hub = this;
    const chromeMock = {
      runtime: {
        id: "cgqa-sidepanel-test",
        lastError: null,
        getURL: (p) => `chrome-extension://cgqa-sidepanel-test/${p}`,
        onMessage: {
          addListener(fn) { hub.bgListeners.onMessage.add(fn); },
          removeListener(fn) { hub.bgListeners.onMessage.delete(fn); }
        },
        onConnect: {
          addListener(fn) { hub.bgListeners.onConnect.add(fn); },
          removeListener(fn) { hub.bgListeners.onConnect.delete(fn); }
        }
      },
      sidePanel: {
        setPanelBehavior: () => Promise.resolve(),
        open(options) {
          hub.sidePanelOpenCalls.push({
            source: "background",
            tabId: options && options.tabId,
            synchronous: hub._inSyncMessageDispatch
          });
          if (hub.sidePanelOpenShouldFail) {
            return Promise.reject(new Error("Simulated sidePanel.open restriction"));
          }
          return Promise.resolve();
        }
      },
      tabs: {
        create(opts, cb) {
          hub.createdTabs.push(opts);
          if (cb) cb({ id: 999, url: opts.url });
        },
        query(query, cb) {
          const winId = Number.isInteger(query && query.windowId) ? query.windowId : 1;
          const activeId = hub.activeTabByWindow.get(winId);
          const tab = hub.tabs.get(activeId);
          cb(tab ? [{ id: tab.tabId, windowId: tab.windowId, active: true }] : []);
        },
        connect(tabId, connectInfo) {
          return hub._connectBackgroundToTab(tabId, connectInfo && connectInfo.name || "");
        },
        onActivated: {
          addListener(fn) { hub.bgListeners.onTabActivated.add(fn); }
        },
        onUpdated: {
          addListener(fn) { hub.bgListeners.onTabUpdated.add(fn); }
        },
        onRemoved: {
          addListener(fn) { hub.bgListeners.onTabRemoved.add(fn); }
        }
      }
    };
    const code = fs.readFileSync(path.join(project, "src/background.js"), "utf8");
    const sandbox = { chrome: chromeMock, console, setTimeout, clearTimeout, Promise, Set, Map, Number, Array };
    vm.runInNewContext(code, sandbox, { filename: "src/background.js" });
    this.bgRuntime = chromeMock;
  }

  _createBgPort(name, onPostToPeer, onDisconnectToPeer) {
    const portId = this.nextPortId++;
    const messageListeners = new Set();
    const disconnectListeners = new Set();
    let disconnected = false;
    const port = {
      _id: portId,
      name,
      onMessage: {
        addListener(fn) { messageListeners.add(fn); },
        removeListener(fn) { messageListeners.delete(fn); }
      },
      onDisconnect: {
        addListener(fn) { disconnectListeners.add(fn); },
        removeListener(fn) { disconnectListeners.delete(fn); }
      },
      postMessage(msg) {
        if (disconnected) throw new Error("Attempting to use a disconnected port object");
        onPostToPeer(structuredClone(msg));
      },
      disconnect() {
        if (disconnected) return;
        disconnected = true;
        onDisconnectToPeer();
      },
      _deliver(msg) {
        if (disconnected) return;
        for (const fn of [...messageListeners]) fn(structuredClone(msg));
      },
      _remoteDisconnect(lastErrorMessage) {
        if (disconnected) return;
        disconnected = true;
        this.bgLastError = lastErrorMessage || null;
        if (lastErrorMessage) {
          this._setLastError(lastErrorMessage);
        }
        for (const fn of [...disconnectListeners]) fn();
        if (lastErrorMessage) {
          this._setLastError(null);
        }
      },
      _setLastError: (msg) => {
        this.bgRuntime.runtime.lastError = msg ? { message: msg } : null;
      }
    };
    this.bgPorts.set(portId, port);
    return port;
  }

  _connectBackgroundToTab(tabId, name) {
    const tab = this.tabs.get(tabId);
    const bgPort = this._createBgPort(
      name,
      (msg) => {
        if (tab && tab.hasContentScript && !tab.page.isClosed()) {
          tab.page.evaluate(({ portId, msg }) => {
            window.__cgqaHubDeliverPortMessage(portId, msg);
          }, { portId: bgPort._id, msg }).catch(() => {});
        }
      },
      () => {
        if (tab && tab.hasContentScript && !tab.page.isClosed()) {
          tab.page.evaluate((portId) => {
            window.__cgqaHubRemoteDisconnect(portId);
          }, bgPort._id).catch(() => {});
        }
      }
    );

    if (!tab || !tab.hasContentScript || tab.page.isClosed()) {
      queueMicrotask(() => {
        bgPort._remoteDisconnect("Could not establish connection. Receiving end does not exist.");
      });
      return bgPort;
    }

    tab.page.evaluate(({ portId, name }) => {
      window.__cgqaHubAcceptIncomingPort(portId, name);
    }, { portId: bgPort._id, name }).catch(() => {
      bgPort._remoteDisconnect("Tab closed");
    });
    return bgPort;
  }

  async attachChromeMock(page, options = {}) {
    const { role, tabId = null, windowId = 1 } = options;
    const hub = this;
    const sub = async (changes) => {
      if (page.isClosed()) return;
      await page.evaluate((changes) => {
        window.__cgqaHubStorageChanged(changes);
      }, changes).catch(() => {});
    };
    this.storageChangeSubscribers.add(sub);
    page.once("close", () => this.storageChangeSubscribers.delete(sub));

    await page.exposeFunction("__hubStorageGet", (keys) => {
      if (keys === null) return structuredClone(hub.storage);
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) {
        if (Object.prototype.hasOwnProperty.call(hub.storage, k)) out[k] = structuredClone(hub.storage[k]);
      }
      return out;
    });

    await page.exposeFunction("__hubStorageSet", (update) => {
      const changes = {};
      for (const [k, v] of Object.entries(update)) {
        changes[k] = { oldValue: structuredClone(hub.storage[k]), newValue: structuredClone(v) };
        hub.storage[k] = structuredClone(v);
      }
      for (const listener of [...hub.storageChangeSubscribers]) {
        listener(changes);
      }
      return true;
    });

    await page.exposeFunction("__hubStorageRemove", (keys) => {
      const list = Array.isArray(keys) ? keys : [keys];
      const changes = {};
      for (const k of list) {
        if (Object.prototype.hasOwnProperty.call(hub.storage, k)) {
          changes[k] = { oldValue: structuredClone(hub.storage[k]) };
          delete hub.storage[k];
        }
      }
      for (const listener of [...hub.storageChangeSubscribers]) {
        listener(changes);
      }
      return true;
    });

    await page.exposeFunction("__hubQueryActiveTab", () => {
      const activeId = hub.activeTabByWindow.get(windowId);
      const tab = hub.tabs.get(activeId);
      return tab ? [{ id: tab.tabId, windowId: tab.windowId, active: true }] : [];
    });

    await page.exposeFunction("__hubTabsCreate", (opts) => {
      hub.createdTabs.push(opts);
      return { id: 999, url: opts.url };
    });

    await page.exposeFunction("__hubSidePanelOpenDirect", (opts) => {
      hub.sidePanelOpenCalls.push({
        source: role,
        tabId: opts && opts.tabId,
        synchronous: true
      });
      if (hub.sidePanelOpenShouldFail) {
        return { ok: false, error: "Simulated direct sidePanel.open failure" };
      }
      return { ok: true };
    });

    await page.exposeFunction("__hubSendRuntimeMessage", (message) => {
      return new Promise((resolve) => {
        const sender = Number.isInteger(tabId) ? { tab: { id: tabId, windowId } } : {};
        let responded = false;
        const sendResponse = (resp) => {
          if (responded) return;
          responded = true;
          resolve(structuredClone(resp));
        };
        let keepOpen = false;
        hub._inSyncMessageDispatch = true;
        try {
          for (const fn of [...hub.bgListeners.onMessage]) {
            const ret = fn(structuredClone(message), sender, sendResponse);
            if (ret === true) keepOpen = true;
          }
        } finally {
          hub._inSyncMessageDispatch = false;
        }
        if (!keepOpen && !responded) {
          resolve(null);
        }
      });
    });

    await page.exposeFunction("__hubConnectToBackground", (name) => {
      const bgPort = hub._createBgPort(
        name,
        (msg) => {
          if (!page.isClosed()) {
            page.evaluate(({ portId, msg }) => {
              window.__cgqaHubDeliverPortMessage(portId, msg);
            }, { portId: bgPort._id, msg }).catch(() => {});
          }
        },
        () => {
          if (!page.isClosed()) {
            page.evaluate((portId) => {
              window.__cgqaHubRemoteDisconnect(portId);
            }, bgPort._id).catch(() => {});
          }
        }
      );
      for (const fn of [...hub.bgListeners.onConnect]) {
        fn(bgPort);
      }
      return bgPort._id;
    });

    await page.exposeFunction("__hubPortPostToBg", (portId, msg) => {
      const bgPort = hub.bgPorts.get(portId);
      if (bgPort) bgPort._deliver(msg);
    });

    await page.exposeFunction("__hubPortDisconnectFromPage", (portId) => {
      const bgPort = hub.bgPorts.get(portId);
      if (bgPort) {
        hub.bgPorts.delete(portId);
        bgPort._remoteDisconnect(null);
      }
    });

    await page.evaluate(({ role }) => {
      const storageListeners = new Set();
      const messageListeners = new Set();
      const connectListeners = new Set();
      const ports = new Map();

      function makePagePort(portId, name, queuedMessages = []) {
        const msgListeners = new Set();
        const discListeners = new Set();
        let disconnected = false;
        const port = {
          name,
          _id: portId,
          onMessage: {
            addListener(fn) { msgListeners.add(fn); },
            removeListener(fn) { msgListeners.delete(fn); }
          },
          onDisconnect: {
            addListener(fn) { discListeners.add(fn); },
            removeListener(fn) { discListeners.delete(fn); }
          },
          postMessage(msg) {
            if (disconnected) return;
            if (port._id === null) {
              queuedMessages.push(msg);
              return;
            }
            window.__hubPortPostToBg(port._id, msg);
          },
          disconnect() {
            if (disconnected) return;
            disconnected = true;
            if (port._id !== null) {
              ports.delete(port._id);
              window.__hubPortDisconnectFromPage(port._id);
            }
          },
          _deliver(msg) {
            if (disconnected) return;
            for (const fn of [...msgListeners]) fn(msg);
          },
          _remoteDisconnect() {
            if (disconnected) return;
            disconnected = true;
            if (port._id !== null) ports.delete(port._id);
            for (const fn of [...discListeners]) fn();
          }
        };
        if (portId !== null) ports.set(portId, port);
        return port;
      }

      window.__cgqaHubStorageChanged = (changes) => {
        for (const fn of [...storageListeners]) fn(changes, "local");
      };
      window.__cgqaHubDeliverPortMessage = (portId, msg) => {
        const port = ports.get(portId);
        if (port) port._deliver(msg);
      };
      window.__cgqaHubRemoteDisconnect = (portId) => {
        const port = ports.get(portId);
        if (port) port._remoteDisconnect();
      };
      window.__cgqaHubAcceptIncomingPort = (portId, name) => {
        const port = makePagePort(portId, name);
        for (const fn of [...connectListeners]) fn(port);
      };

      globalThis.chrome = {
        runtime: {
          id: "cgqa-sidepanel-test",
          lastError: null,
          getURL: (p) => `chrome-extension://cgqa-sidepanel-test/${p}`,
          sendMessage(message, callback) {
            window.__hubSendRuntimeMessage(message).then((resp) => {
              if (typeof callback === "function") callback(resp);
            });
          },
          connect(connectInfo) {
            const name = connectInfo && connectInfo.name || "";
            const queued = [];
            const port = makePagePort(null, name, queued);
            window.__hubConnectToBackground(name).then((portId) => {
              port._id = portId;
              ports.set(portId, port);
              while (queued.length) {
                window.__hubPortPostToBg(portId, queued.shift());
              }
            });
            return port;
          },
          onMessage: {
            addListener(fn) { messageListeners.add(fn); },
            removeListener(fn) { messageListeners.delete(fn); }
          },
          onConnect: {
            addListener(fn) { connectListeners.add(fn); },
            removeListener(fn) { connectListeners.delete(fn); }
          }
        },
        storage: {
          onChanged: {
            addListener(fn) { storageListeners.add(fn); },
            removeListener(fn) { storageListeners.delete(fn); }
          },
          local: {
            get(keys, cb) { window.__hubStorageGet(keys).then((r) => cb(r)); },
            set(update, cb) { window.__hubStorageSet(update).then(() => cb && cb()); },
            remove(keys, cb) { window.__hubStorageRemove(keys).then(() => cb && cb()); }
          }
        },
        tabs: {
          query(_q, cb) { window.__hubQueryActiveTab().then((tabs) => cb(tabs)); },
          create(opts, cb) { window.__hubTabsCreate(opts).then((t) => cb && cb(t)); }
        },
        ...(role === "popup" ? {
          sidePanel: {
            open(opts) {
              // Track synchronous call inside user gesture handler before returning promise.
              window.__cgqaPopupDirectOpenCalledSync = true;
              return window.__hubSidePanelOpenDirect(opts).then((res) => {
                if (!res.ok) throw new Error(res.error);
              });
            }
          }
        } : {})
      };
    }, { role });
  }

  activateTab(tabId, windowId = 1) {
    this.activeTabByWindow.set(windowId, tabId);
    for (const fn of [...this.bgListeners.onTabActivated]) {
      fn({ tabId, windowId });
    }
  }

  simulateServiceWorkerRestart() {
    const oldPorts = [...this.bgPorts.values()];
    this.bgPorts.clear();
    this._bootBackground();
    for (const port of oldPorts) {
      port.disconnect();
    }
  }

  async simulateSidePanelPortTimeoutDrop(sidePanelPage) {
    const spPorts = [...this.bgPorts.values()].filter((port) => port.name === "cgqa-sidepanel");
    for (const port of spPorts) {
      this.bgPorts.delete(port._id);
      port._remoteDisconnect(null);
      if (sidePanelPage && !sidePanelPage.isClosed()) {
        await sidePanelPage.evaluate((portId) => {
          window.__cgqaHubRemoteDisconnect(portId);
        }, port._id);
      }
    }
  }

  dropTabBridgePortsAbruptly() {
    const tabPorts = [...this.bgPorts.values()].filter((port) => port.name === "cgqa-sidepanel-bridge");
    for (const port of tabPorts) {
      this.bgPorts.delete(port._id);
      port.disconnect();
    }
  }
}

async function createChatGPTTab(browser, hub, { tabId, url, title, initialQuote, hasContentScript = true }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`tab${tabId}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`tab${tabId}: ${m.text()}`); });

  await page.route("**/*", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html class='light'><head><meta charset='UTF-8'><title>${title} - ChatGPT</title></head><body>
      <div id='active-workspace'>
        <main id='chat' class='thread-scroll-container' style='overflow-y:auto;height:360px;'>
          <div class='transcriptContent-l_FOQD'>
            ${modernMessage("user", "u-init", "<p>Initial prompt</p>")}
            ${modernMessage("assistant", "a-init", `<p id='chosen'>${initialQuote}</p>`)}
            <div style='height:900px'></div>
          </div>
        </main>
        <div data-map-composer-conversation='conv'><form data-chatgpt-composer data-composer-placement='thread'>
          <div data-composer-surface-variant='default'>
            <div contenteditable='true' role='textbox' class='ProseMirror' data-composer-markdown aria-label='Ask ChatGPT'></div>
            <button type='submit' aria-label='Send'>Send</button>
          </div>
        </form></div>
      </div>
    </body></html>`
  }));
  await page.goto(url);
  hub.tabs.set(tabId, { tabId, windowId: 1, url, page, hasContentScript });

  if (hasContentScript) {
    for (const file of ["src/theme.css", "src/styles.css"]) {
      await page.addStyleTag({ path: path.join(project, file) });
    }
    await hub.attachChromeMock(page, { role: "content", tabId, windowId: 1 });
    await page.evaluate(({ userMarkup, answerMarkup }) => {
      document.querySelector("form[data-chatgpt-composer]").addEventListener("submit", (event) => {
        event.preventDefault();
        window.fixtureSendCount = (window.fixtureSendCount || 0) + 1;
        const suffix = window.fixtureSendCount;
        const editor = document.querySelector("[data-composer-markdown]");
        const submittedPrompt = editor.innerText;
        window.fixtureLastPrompt = submittedPrompt;
        const tpl = document.createElement("template");
        tpl.innerHTML = userMarkup.replaceAll("USER_ID", `sent-${suffix}`) + answerMarkup.replaceAll("ANS_ID", `ans-${suffix}`);
        const [user, answer] = tpl.content.children;
        user.querySelector("[data-user-message-bubble]").textContent = submittedPrompt;
        editor.textContent = "";
        window.fixtureAnswer = answer;
        window.fixturePrompt = user;
        const stop = document.createElement("button");
        stop.type = "button";
        stop.setAttribute("aria-label", "Stop generating");
        stop.textContent = "Stop";
        stop.addEventListener("click", () => {
          window.fixtureStoppedCount = (window.fixtureStoppedCount || 0) + 1;
          stop.remove();
        });
        window.fixtureStop = stop;
        document.querySelector("form[data-chatgpt-composer]").append(stop);
        document.querySelector("#chat .transcriptContent-l_FOQD").append(user, answer);
        window.streamRichUpdate = (html) => {
          answer.querySelector("[data-markdown-text-style]").innerHTML = html;
        };
        window.finishFixtureReply = (html) => {
          if (html) answer.querySelector("[data-markdown-text-style]").innerHTML = html;
          answer.querySelector("[data-markdown-text-style]").parentElement.setAttribute("data-chatgpt-selection-message-id", `ans-${suffix}`);
          stop.remove();
        };
      });
    }, {
      userMarkup: modernMessage("user", "USER_ID", ""),
      answerMarkup: "<div data-chatgpt-search-message-ids='ANS_ID'><div><div data-markdown-text-style='assistant-message'><p>Streaming chunk one.</p></div></div></div>"
    });
    for (const file of [
      "src/theme.js", "src/storage.js", "src/sanitize.js", "src/provider-input-blocker.js",
      "src/scroll-lock.js", "src/quote-highlights.js", "src/providers/chatgpt-dom.js",
      "src/providers/chatgpt.js", "src/provider.js", "src/sidebar.js", "src/content.js"
    ]) {
      await page.addScriptTag({ path: path.join(project, file) });
    }
  }
  return { page, errors };
}

async function openExtensionPage(browser, hub, htmlFile, role) {
  const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`${role}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${role}: ${m.text()}`); });

  await page.route("**/*", (route) => {
    const reqUrl = new URL(route.request().url());
    const rel = reqUrl.pathname.replace(/^\/+/, "");
    const target = path.join(project, rel);
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      const ext = path.extname(target).toLowerCase();
      const contentType = ext === ".html" ? "text/html; charset=utf-8"
        : ext === ".css" ? "text/css; charset=utf-8"
        : ext === ".js" ? "application/javascript; charset=utf-8"
        : "application/octet-stream";
      route.fulfill({ contentType, body: fs.readFileSync(target) });
      return;
    }
    route.abort();
  });

  // Load page HTML first without executing inline/external scripts yet? No: setContent after attachChromeMock!
  // Load via a lightweight shell URL on extension origin, attach chrome mock BEFORE injecting HTML/scripts!
  const htmlRaw = fs.readFileSync(path.join(project, htmlFile), "utf8");
  const scriptSrcs = [...htmlRaw.matchAll(/<script\s+src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const styleHrefs = [...htmlRaw.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)">/g)].map((m) => m[1]);
  const bodyMatch = htmlRaw.match(/<body>([\s\S]*?)<\/body>/i);
  const bodyWithoutScripts = bodyMatch[1].replace(/<script\s+src="[^"]+"><\/script>/g, "");

  await page.setContent(`<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'></head><body>${bodyWithoutScripts}</body></html>`);
  for (const href of styleHrefs) {
    await page.addStyleTag({ path: path.join(project, href) });
  }
  await hub.attachChromeMock(page, { role, windowId: 1 });
  for (const src of scriptSrcs) {
    await page.addScriptTag({ path: path.join(project, src) });
  }
  return { page, errors };
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {})
  });
  const allErrors = [];
  try {
    const hub = new ExtensionTestHub();

    const tab1 = await createChatGPTTab(browser, hub, {
      tabId: 101,
      url: "https://chatgpt.com/c/sp-conv-1",
      title: "Architecture Discussion",
      initialQuote: "Alpha quoted text in conversation one."
    });
    const tab2 = await createChatGPTTab(browser, hub, {
      tabId: 102,
      url: "https://chatgpt.com/c/sp-conv-2",
      title: "Second Conversation",
      initialQuote: "Beta quoted text in conversation two."
    });
    const tab3 = await createChatGPTTab(browser, hub, {
      tabId: 103,
      url: "https://example.com/",
      title: "Unsupported Site",
      initialQuote: "Nothing here",
      hasContentScript: false
    });
    const tab4 = await createChatGPTTab(browser, hub, {
      tabId: 104,
      url: "https://chatgpt.com/",
      title: "ChatGPT Home",
      initialQuote: "Home page"
    });
    allErrors.push(tab1.errors, tab2.errors, tab3.errors, tab4.errors);

    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab2.page.locator(".cgqa-quick-ask-dock").waitFor();

    // Pre-seed a thread in Tab 2 so tab switching verifies strict isolation
    await tab2.page.evaluate(async () => {
      await CGQAStorage.saveThread({
        threadType: "quick",
        threadId: "tab2-thread-1",
        quoteId: "",
        quoteText: "",
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-2",
        displayIndex: 1,
        messages: [
          { role: "user", content: "Question strictly in Tab 2", status: "completed", createdAt: Date.now() },
          { role: "assistant", content: "Answer strictly in Tab 2", status: "completed", contentFormat: "text", createdAt: Date.now() }
        ],
        mainChatItems: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      }, { title: "Second Conversation" });
      CGQAApp.destroy();
    });
    await tab2.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab2.page.locator(".cgqa-quick-ask-dock").waitFor();

    // 1. Test popup.html panel mode persistence & synchronous sidePanel.open
    const popup = await openExtensionPage(browser, hub, "popup.html", "popup");
    allErrors.push(popup.errors);
    await popup.page.locator("#panel-mode-group [data-panel-mode='floating'][aria-checked='true']").waitFor();
    await popup.page.locator("#panel-mode-group [data-panel-mode='sidepanel']").click();
    await popup.page.locator("#panel-mode-group [data-panel-mode='sidepanel'][aria-checked='true']").waitFor();
    await popup.page.waitForFunction(() => document.querySelector("#repair-status").textContent.includes("浏览器侧边栏"));
    assert.equal(await popup.page.evaluate(() => window.__cgqaPopupDirectOpenCalledSync), true, "popup must call chrome.sidePanel.open synchronously on click");
    assert.equal(hub.sidePanelOpenCalls.at(-1).tabId, 101);
    assert.equal(hub.storage["cgqa:settings:v1"].panelMode, "sidepanel");
    await popup.page.close();
    console.log("PASS popup.html panelMode persistence and synchronous sidePanel.open user gesture");

    // 2. Test sidePanel.open failure graceful fallback to floating panel
    hub.sidePanelOpenShouldFail = true;
    await tab1.page.evaluate(() => {
      const node = document.querySelector("#chosen");
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      node.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    await tab1.page.locator(".cgqa-floating-selection-menu .cgqa-selection-attached-button").click();
    await tab1.page.locator(".cgqa-root").waitFor({ timeout: 5000 });
    assert.equal(hub.sidePanelOpenCalls.at(-1).source, "background");
    assert.equal(hub.sidePanelOpenCalls.at(-1).synchronous, true, "background.js must call chrome.sidePanel.open synchronously inside onMessage");
    assert.match(await tab1.page.locator(".cgqa-toast").textContent(), /已临时使用页内悬浮窗/);
    // Close fallback draft cleanly
    await tab1.page.locator(".cgqa-panel-header > .cgqa-icon-button").click();
    assert.equal(await tab1.page.locator(".cgqa-root").count(), 0);
    hub.sidePanelOpenShouldFail = false;
    console.log("PASS synchronous background sidePanel.open and graceful fallback to floating panel when blocked");

    // 3. Test floating dock right-click quick settings mode switch
    await tab1.page.locator(".cgqa-quick-ask-dock").click({ button: "right" });
    await tab1.page.locator(".cgqa-quick-settings-menu").waitFor();
    await tab1.page.locator(".cgqa-quick-settings-item").filter({ hasText: "页内悬浮窗" }).click();
    await tab1.page.waitForFunction(() => document.querySelector(".cgqa-quick-settings-item.is-active")?.textContent.includes("页内悬浮窗"));
    assert.equal(hub.storage["cgqa:settings:v1"].panelMode, "floating");
    const openCallsBeforeDock = hub.sidePanelOpenCalls.length;
    await tab1.page.locator(".cgqa-quick-settings-item").filter({ hasText: "浏览器侧边栏" }).click();
    await tab1.page.waitForFunction(() => !document.querySelector(".cgqa-quick-settings-menu"));
    assert.equal(hub.sidePanelOpenCalls.length, openCallsBeforeDock + 1, "dock quick settings switch to sidepanel triggers sidePanel.open");
    assert.equal(hub.sidePanelOpenCalls.at(-1).synchronous, true);
    assert.equal(hub.storage["cgqa:settings:v1"].panelMode, "sidepanel");
    console.log("PASS floating dock right-click quick settings panelMode toggle");

    // 4. Open real sidepanel.html and run full bidirectional Q&A lifecycle on Tab 1
    let sp = await openExtensionPage(browser, hub, "sidepanel.html", "sidepanel");
    allErrors.push(sp.errors);
    await sp.page.waitForFunction(() => document.querySelector("#sp-conversation-title")?.textContent === "Architecture Discussion");
    await sp.page.locator("#sp-list-view").waitFor({ state: "visible" });
    assert.equal(await sp.page.locator("#sp-provider-badge").textContent(), "ChatGPT");

    // Select text on Tab 1 and click Ask -> opens directly in sidepanel.html, NOT floating .cgqa-root
    await tab1.page.evaluate(() => {
      const node = document.querySelector("#chosen");
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      node.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    await tab1.page.locator(".cgqa-floating-selection-menu .cgqa-selection-attached-button").click();
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await tab1.page.locator(".cgqa-root").count(), 0, "sidepanel mode must not spawn floating .cgqa-root");
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "Tab 1 main composer must remain visible while sidepanel thread is open");
    assert.match(await sp.page.locator(".cgqa-quote-text").textContent(), /Alpha quoted text/);

    // Verify reply style change from sidepanel persists & affects submitted prompt
    await sp.page.locator(".cgqa-reply-style-toggle").click();
    await sp.page.locator(".cgqa-reply-style-option[data-mode='shorter']").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-reply-style-label")?.textContent === "短一点");
    assert.equal(hub.storage["cgqa:settings:v1"].replyStyle.mode, "shorter");

    // Send question from sidepanel -> stream rich HTML (code block + citation) -> complete
    await sp.page.locator(".cgqa-input").fill("Explain architecture briefly");
    await sp.page.locator(".cgqa-send-button").click();
    await sp.page.locator(".cgqa-send-button.is-generating").waitFor();
    await tab1.page.waitForFunction(() => window.fixtureSendCount === 1);
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "Tab 1 composer stays visible during sidepanel generation");
    await tab1.page.waitForFunction(() => Boolean(document.querySelector(".cgqa-provider-input-blocker:not([hidden])")));
    assert.ok(await tab1.page.evaluate(() => window.fixtureLastPrompt.includes("尽量简洁回答")), "reply style synced from sidepanel must shape prompt");

    const richHtml = `<p>Summary with citation <span data-testid='webpage-citation-pill'><a href='https://example.org/spec'><span>SpecDoc</span><span>+2</span></a></span>.</p><pre><div><span>js</span><button>Copy code</button></div><code class='language-js'>const ok = true;</code></pre>`;
    await tab1.page.evaluate((html) => window.streamRichUpdate(html), richHtml);
    await sp.page.locator(".cgqa-message[data-message-index='1'] .cgqa-code-block .cgqa-code-copy").waitFor();
    await sp.page.locator(".cgqa-message[data-message-index='1'] a.cgqa-rich-citation").waitFor();
    await tab1.page.evaluate(() => window.finishFixtureReply());
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    assert.equal(await tab1.page.locator(".cgqa-provider-input-blocker:not([hidden])").count(), 0, "input blocker must clear once generation finishes");

    // Verify sidepanel reused shared code block header & citation pill rendering
    const renderedRich = await sp.page.evaluate(() => ({
      lang: document.querySelector(".cgqa-code-lang")?.textContent,
      citationHref: document.querySelector("a.cgqa-rich-citation")?.getAttribute("href"),
      citationCount: document.querySelector("a.cgqa-rich-citation .cgqa-citation-count")?.textContent,
      code: document.querySelector(".cgqa-code-block pre code")?.textContent
    }));
    assert.deepEqual(renderedRich, { lang: "js", citationHref: "https://example.org/spec", citationCount: "+2", code: "const ok = true;" });

    // Verify ChatGPT learning_block widget capture + live spotlight & snapshot sync from sidepanel!
    await tab1.page.evaluate(() => {
      const widgetHtml = `<div data-client-defined-widget="learning_block"><div id="sp-live-widget" data-learning-block="true" data-conversation-component="learning" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;"><div class="learning-block-wide-playback" style="width:460px;padding:16px;background:rgb(255,255,255);"><div role="img" style="width:420px;height:120px;"><div id="sp-widget-stage-title" style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Step 1: Compare 5 and 2</div><div style="width:48px;height:60px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;background:color(srgb 0.00784314 0.521569 1 / 0.18);">5</div></div></div><div class="caption-panel"><div class="caption-text"><span id="sp-widget-caption" data-learning-block-caption-line="">Swap 5 and 2</span></div></div><div class="control-panel"><div data-input-selector-group="true"><div><div data-input-selector-variable="true">Sorting step</div><input id="sp-widget-step-input" type="text" value="1"></div></div><button id="sp-widget-step-btn" type="button">Step</button></div></div><div><button type="button">提供反馈</button></div></div>`;
      const container = document.createElement("div");
      container.innerHTML = widgetHtml;
      fixtureAnswer.querySelector("[data-markdown-text-style]").append(container.firstElementChild);
      document.getElementById("sp-widget-step-btn").addEventListener("click", () => {
        document.getElementById("sp-widget-stage-title").textContent = "Step 2: Compare 5 and 7";
        document.getElementById("sp-widget-caption").textContent = "Keep 5 and 7";
        document.getElementById("sp-widget-step-input").value = "2";
      });
    });
    await sp.page.locator(".cgqa-message-refresh").click();
    await sp.page.locator(".cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-widget-open-btn").waitFor();
    assert.equal(await sp.page.locator(".cgqa-rich-widget-badge").textContent(), "交互演示 · 冒泡排序");
    assert.equal(await sp.page.locator(".cgqa-rich-widget-summary").textContent(), "Sorting step: 1");

    // Click "交互演示" inside sidepanel -> pops live widget spotlight on Tab 1 -> click Step -> sync back to sidepanel!
    await sp.page.locator(".cgqa-widget-open-btn").click();
    await tab1.page.locator(".cgqa-widget-spotlight-bar").waitFor({ state: "visible" });
    await tab1.page.locator("#sp-widget-step-btn").click();
    await tab1.page.locator(".cgqa-widget-spotlight-btn.is-primary").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-rich-widget-summary")?.textContent === "Sorting step: 2");
    assert.ok((await sp.page.locator(".cgqa-rich-widget-caption").textContent()).includes("Keep 5 and 7"));
    await tab1.page.keyboard.press("Escape");
    await tab1.page.waitForFunction(() => !document.querySelector(".cgqa-widget-spotlight-bar"));

    // Verify showPluginMainChatMessages toggle (default false -> hidden; toggle ON/OFF across Side Panel, Popup, and Floating Dock)
    assert.equal(Boolean(hub.storage["cgqa:settings:v1"]?.showPluginMainChatMessages), false, "showPluginMainChatMessages must default to false (hidden)");
    assert.equal(await sp.page.locator("#sp-toggle-main-chat").getAttribute("aria-pressed"), "false");
    assert.deepEqual(await tab1.page.evaluate(() => ({
      promptDisplay: getComputedStyle(window.fixturePrompt).display,
      answerDisplay: getComputedStyle(window.fixtureAnswer).display
    })), { promptDisplay: "none", answerDisplay: "none" }, "plugin turns must stay hidden by default");

    // Toggle ON from Side Panel header -> immediately unhides native turns and survives scroll/repair
    await sp.page.locator("#sp-toggle-main-chat").click();
    await sp.page.waitForFunction(() => document.querySelector("#sp-toggle-main-chat")?.getAttribute("aria-pressed") === "true");
    await tab1.page.waitForFunction(() => getComputedStyle(window.fixturePrompt).display !== "none" && getComputedStyle(window.fixtureAnswer).display !== "none");
    assert.equal(hub.storage["cgqa:settings:v1"].showPluginMainChatMessages, true);
    await tab1.page.evaluate(() => {
      document.querySelector("#chat").dispatchEvent(new Event("scroll", { bubbles: false }));
    });
    await tab1.page.waitForTimeout(300);
    assert.equal(await tab1.page.evaluate(() => getComputedStyle(window.fixturePrompt).display !== "none" && getComputedStyle(window.fixtureAnswer).display !== "none"), true, "scroll sync must not re-hide plugin turns while showPluginMainChatMessages is enabled");

    // Verify popup.html reflects true state and toggling OFF immediately re-hides & syncs Side Panel
    const popupVis = await openExtensionPage(browser, hub, "popup.html", "popup");
    allErrors.push(popupVis.errors);
    await popupVis.page.waitForFunction(() => document.querySelector("#main-chat-visibility-toggle")?.checked === true);
    await popupVis.page.locator("#main-chat-visibility-toggle").uncheck({ force: true });
    await tab1.page.waitForFunction(() => getComputedStyle(window.fixturePrompt).display === "none" && getComputedStyle(window.fixtureAnswer).display === "none");
    await sp.page.waitForFunction(() => document.querySelector("#sp-toggle-main-chat")?.getAttribute("aria-pressed") === "false");
    assert.equal(hub.storage["cgqa:settings:v1"].showPluginMainChatMessages, false);
    await popupVis.page.close();

    // Verify Floating Dock right-click quick settings toggle ON -> OFF
    await tab1.page.locator(".cgqa-quick-ask-dock").click({ button: "right" });
    await tab1.page.locator(".cgqa-quick-settings-menu").waitFor();
    await tab1.page.locator(".cgqa-quick-settings-item").filter({ hasText: "在主页面显示插件提问" }).click();
    await tab1.page.waitForFunction(() => getComputedStyle(window.fixturePrompt).display !== "none" && getComputedStyle(window.fixtureAnswer).display !== "none");
    await sp.page.waitForFunction(() => document.querySelector("#sp-toggle-main-chat")?.getAttribute("aria-pressed") === "true");
    await tab1.page.locator(".cgqa-quick-settings-item").filter({ hasText: "在主页面显示插件提问" }).click();
    await tab1.page.waitForFunction(() => getComputedStyle(window.fixturePrompt).display === "none" && getComputedStyle(window.fixtureAnswer).display === "none");
    await sp.page.waitForFunction(() => document.querySelector("#sp-toggle-main-chat")?.getAttribute("aria-pressed") === "false");
    await tab1.page.keyboard.press("Escape");
    await tab1.page.waitForFunction(() => !document.querySelector(".cgqa-quick-settings-menu"));
    console.log("PASS showPluginMainChatMessages toggle: default hidden, live show/hide synced across Side Panel, Popup, and Floating Dock");

    // Refresh assistant message from sidepanel
    await tab1.page.evaluate(() => {
      const p = document.createElement("p");
      p.textContent = "Appended update after refresh.";
      fixtureAnswer.querySelector("[data-markdown-text-style]").append(p);
      p.insertAdjacentHTML("afterend", "<details><summary>History</summary><p>Retained disclosure</p></details>");
    });
    await sp.page.locator(".cgqa-message-refresh").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='1']")?.textContent.includes("Appended update after refresh."));
    assert.equal(await sp.page.locator(".cgqa-toast").textContent(), "已重新获取回复。");

    // Ongoing capture must not resend the entire thread on each decoration
    // timer. Keep actual nodes so re-creating identical markup also fails.
    await sp.page.evaluate(() => {
      const originalDeliver = window.__cgqaHubDeliverPortMessage;
      const history = document.querySelector(".cgqa-message[data-message-index='1']");
      const details = history.querySelector("details");
      details.open = true;
      const retained = [
        document.querySelector(".cgqa-root"), document.querySelector(".cgqa-input"),
        history, history.querySelector(".cgqa-code-block"), history.querySelector(".cgqa-rich-widget"), details
      ];
      const events = window.__cgqaStreamEvents = {
        snapshots: [], updates: 0, drop: false, dropped: 0,
        intact: () => retained.every((node) => node?.isConnected) && details.open,
        restore: () => { window.__cgqaHubDeliverPortMessage = originalDeliver; }
      };
      window.__cgqaHubDeliverPortMessage = (id, event) => {
        const payload = event.payload;
        if (payload?.kind === "stateSnapshot") {
          events.snapshots.push(payload.snapshot.renderReason);
        }
        if (payload?.kind === "streamUpdate") {
          events.updates++;
          if (events.drop) {
            events.dropped++;
            return;
          }
          events.sendStale = () => originalDeliver(id, {
            ...event,
            payload: { ...payload, conversationId: "stale", update: { text: "stale frame" } }
          });
        }
        originalDeliver(id, event);
      };
    });
    await sp.page.locator(".cgqa-input").fill("Second question to stop");
    await sp.page.locator(".cgqa-send-button").click();
    await sp.page.locator(".cgqa-send-button.is-generating").waitFor();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='3']")?.textContent.includes("Streaming chunk one"));
    await tab1.page.evaluate(async () => {
      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark");
      for (let step = 1; step <= 10; step++) {
        window.streamRichUpdate(`<p>Streaming chunk one, frame ${step}</p>`);
        await new Promise((resolve) => setTimeout(resolve, 95));
      }
    });
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='3']")?.textContent.includes("frame 10"));
    await sp.page.waitForFunction(() => document.documentElement.dataset.cgqaColorScheme === "dark");
    await tab1.page.evaluate(() => {
      document.documentElement.classList.replace("dark", "light");
      window.streamRichUpdate("<p>Streaming chunk one, frame 10 (new theme)</p>");
    });
    await sp.page.waitForFunction(() => document.documentElement.dataset.cgqaColorScheme === "light");
    await sp.page.locator("#sp-toggle-list").click();
    await sp.page.locator("#sp-list-view").waitFor();
    await sp.page.locator("#sp-toggle-list").click();
    await sp.page.evaluate(() => window.__cgqaStreamEvents.sendStale());
    await sp.page.waitForTimeout(450);
    assert.deepEqual(await sp.page.evaluate(() => ({
      snapshots: window.__cgqaStreamEvents.snapshots,
      streamed: window.__cgqaStreamEvents.updates >= 3,
      intact: window.__cgqaStreamEvents.intact(),
      latest: document.querySelector(".cgqa-message[data-message-index='3']").textContent.includes("frame 10")
    })), { snapshots: ["send"], streamed: true, intact: true, latest: true });

    // Lose an incremental update, then require a fresh snapshot on reconnect.
    await sp.page.evaluate(() => { window.__cgqaStreamEvents.drop = true; });
    await tab1.page.evaluate(() => window.streamRichUpdate("<p>Streaming chunk one, recovered frame</p>"));
    await sp.page.waitForFunction(() => window.__cgqaStreamEvents.dropped > 0);
    hub.simulateServiceWorkerRestart();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='3']")?.textContent.includes("recovered frame"));
    assert.deepEqual(await sp.page.evaluate(() => window.__cgqaStreamEvents.snapshots), ["send", "sync"]);
    await sp.page.evaluate(() => { window.__cgqaStreamEvents.drop = false; });

    // Stop generation from sidepanel
    await sp.page.locator(".cgqa-send-button.is-generating").click();
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    assert.equal(await tab1.page.evaluate(() => window.fixtureStoppedCount), 1);
    assert.ok((await sp.page.locator(".cgqa-message[data-message-index='3']").textContent()).includes("Streaming chunk one"));
    assert.deepEqual(await sp.page.evaluate(() => {
      const events = window.__cgqaStreamEvents;
      events.restore();
      delete window.__cgqaStreamEvents;
      return { snapshots: events.snapshots, intact: events.intact() };
    }), { snapshots: ["send", "sync", "complete"], intact: true });
    console.log("PASS stream-only bridge, stale conversation rejection, incremental history DOM, and mid-stream recovery");

    // Regenerate target assistant message from sidepanel
    await sp.page.locator(".cgqa-message[data-message-index='3'] .cgqa-message-regenerate").click();
    await sp.page.locator(".cgqa-send-button.is-generating").waitFor();
    await tab1.page.waitForFunction(() => window.fixtureSendCount === 3);
    await tab1.page.evaluate(() => window.finishFixtureReply("<p>Regenerated clean answer.</p>"));
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    assert.ok((await sp.page.locator(".cgqa-message[data-message-index='3']").textContent()).includes("Regenerated clean answer."));

    // Rejected send while host main chat is busy: toast shown, input re-enabled & draft text preserved!
    await tab1.page.evaluate(() => {
      const busyStop = document.createElement("button");
      busyStop.id = "host-busy-stop";
      busyStop.type = "button";
      busyStop.setAttribute("aria-label", "Stop generating");
      busyStop.textContent = "Stop";
      document.querySelector("form[data-chatgpt-composer]").append(busyStop);
    });
    await sp.page.locator(".cgqa-input").fill("Preserve this draft on busy rejection");
    await sp.page.locator(".cgqa-send-button").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-toast")?.textContent.includes("仍在完成上一条回复"));
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-input")?.disabled);
    assert.equal(await sp.page.locator(".cgqa-input").inputValue(), "Preserve this draft on busy rejection", "rejected send must restore input with typed text preserved");
    await tab1.page.evaluate(() => document.querySelector("#host-busy-stop")?.remove());

    // Dark mode sync from Tab 1 into sidepanel.html
    await tab1.page.evaluate(() => {
      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark");
      CGQATheme.syncDocumentColorScheme();
    });
    // Trigger snapshot sync via list toggle / refresh or theme setting
    await sp.page.locator("#sp-quick-ask").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-panel-title")?.textContent.startsWith("隐藏提问"));
    assert.equal(await sp.page.evaluate(() => document.documentElement.dataset.cgqaColorScheme), "dark");
    assert.equal(await sp.page.evaluate(() => getComputedStyle(document.querySelector(".cgqa-root")).backgroundColor), "rgb(33, 33, 33)");
    assert.equal(await sp.page.locator(".cgqa-quote-preview").count(), 0, "quick ask in sidepanel must omit quote preview");

    // A lost send acknowledgement can be superseded by a reconnect snapshot.
    await sp.page.evaluate(() => {
      const deliver = window.__cgqaHubDeliverPortMessage;
      window.__cgqaHubDeliverPortMessage = (id, event) => {
        if (event.payload?.snapshot?.renderReason === "send") {
          window.__cgqaHubDeliverPortMessage = deliver;
          window.lostSend = true;
          return;
        }
        deliver(id, event);
      };
    });
    await sp.page.locator(".cgqa-input").fill("Hidden quick ask via sidepanel");
    await sp.page.locator(".cgqa-send-button").click();
    await tab1.page.waitForFunction(() => window.fixtureSendCount === 4);
    await sp.page.waitForFunction(() => window.lostSend);
    hub.simulateServiceWorkerRestart();
    await sp.page.locator(".cgqa-send-button.is-generating").waitFor();
    assert.equal(await sp.page.locator(".cgqa-input").inputValue(), "", "accepted question must not reappear as a draft on reconnect");
    await tab1.page.evaluate(() => window.finishFixtureReply("<p>Quick ask answer.</p>"));
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    await sp.page.locator(".cgqa-panel-actions > .cgqa-text-button").click();
    await sp.page.locator("#sp-list-view").waitFor({ state: "visible" });
    assert.equal(await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").count(), 1, "deleted quick ask removed from thread list");
    console.log("PASS sidepanel.html full lifecycle: draft quote, rich streaming/code/citation reuse, refresh, stop, regenerate, reply style, dark-mode sync, quick ask and delete");

    // 5. Strict multi-tab isolation & tab switching
    await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").first().click();
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0);

    // Switch Tab 1 -> Tab 2
    hub.activateTab(102, 1);
    await sp.page.waitForFunction(() => document.querySelector("#sp-conversation-title")?.textContent === "Second Conversation");
    await sp.page.locator("#sp-list-view").waitFor({ state: "visible" });
    const tab2Items = await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").allTextContents();
    assert.equal(tab2Items.length, 1);
    assert.ok(tab2Items[0].includes("Question strictly in Tab 2"), "Tab 2 must show only Tab 2 threads");
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "Tab 1 composer stays visible on tab switch");

    // Verify stale event from Tab 1 cannot corrupt Tab 2's view
    for (const bgPort of hub.bgPorts.values()) {
      if (bgPort.name === "cgqa-sidepanel") {
        bgPort.postMessage({
          type: "CONTENT_EVENT",
          tabId: 101,
          payload: {
            kind: "stateSnapshot",
            snapshot: { active: true, providerLabel: "ChatGPT", conversationTitle: "LEAKED TAB 1", threads: [] }
          }
        });
      }
    }
    await sp.page.waitForTimeout(80);
    assert.equal(await sp.page.locator("#sp-conversation-title").textContent(), "Second Conversation", "stale events from another tabId must be ignored");

    // Switch to Tab 3 (unsupported site)
    hub.activateTab(103, 1);
    await sp.page.locator("#sp-empty-view").waitFor({ state: "visible" });
    assert.match(await sp.page.locator("#sp-empty-title").textContent(), /暂不支持提问助手/);

    // Switch to Tab 4 (ChatGPT homepage non-chat route)
    hub.activateTab(104, 1);
    await sp.page.waitForFunction(() => document.querySelector("#sp-empty-title")?.textContent.includes("请先进入具体对话页面"));
    assert.equal(await sp.page.locator("#sp-provider-badge").textContent(), "ChatGPT");

    // Switch back to Tab 1 -> suspended persisted thread restores seamlessly!
    hub.activateTab(101, 1);
    await sp.page.waitForFunction(() => document.querySelector("#sp-conversation-title")?.textContent === "Architecture Discussion");
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await sp.page.locator(".cgqa-panel-title").textContent(), "提问 1");

    // Disable chatgpt provider -> sidepanel shows exact disabled guidance; re-enable -> recovers!
    await tab1.page.evaluate(async () => { await CGQAStorage.saveProviderSettings({ chatgpt: false }); });
    await sp.page.waitForFunction(() => document.querySelector("#sp-empty-title")?.textContent.includes("已暂停启用"));
    await tab1.page.evaluate(async () => { await CGQAStorage.saveProviderSettings({ chatgpt: true }); });
    await sp.page.waitForFunction(() => document.querySelector("#sp-conversation-title")?.textContent === "Architecture Discussion");
    console.log("PASS multi-tab isolation, tab switch restoration, unsupported site / non-chat route / disabled provider empty states");

    // 6. MV3 Service Worker restart, 5-minute port drop, keepalive ping/pong, and slow-wake resumeThreadId recovery
    await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").first().click().catch(() => {});
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await sp.page.locator(".cgqa-panel-title").textContent(), "提问 1");
    await sp.page.locator(".cgqa-input").fill("Draft surviving SW sleep");

    // Verify background responds to SIDEPANEL_PING keepalive with SIDEPANEL_PONG
    const spPortForPing = [...hub.bgPorts.values()].find((p) => p.name === "cgqa-sidepanel");
    assert.ok(spPortForPing, "active sidepanel port must exist");
    let sawPong = false;
    const origPost = spPortForPing.postMessage.bind(spPortForPing);
    spPortForPing.postMessage = (msg) => {
      if (msg && msg.type === "SIDEPANEL_PONG") sawPong = true;
      return origPost(msg);
    };
    spPortForPing._deliver({ type: "SIDEPANEL_PING" });
    spPortForPing.postMessage = origPost;
    assert.equal(sawPong, true, "background must answer SIDEPANEL_PING with SIDEPANEL_PONG");

    // Install DOM flash detector on sidepanel so any momentary jump to list/empty view fails immediately
    await sp.page.evaluate(() => {
      window.__cgqaViewFlashes = [];
      const record = (el) => {
        if (!el.hidden) window.__cgqaViewFlashes.push(el.id);
      };
      const obs = new MutationObserver((records) => {
        for (const r of records) record(r.target);
      });
      obs.observe(document.querySelector("#sp-list-view"), { attributes: true, attributeFilter: ["hidden"] });
      obs.observe(document.querySelector("#sp-empty-view"), { attributes: true, attributeFilter: ["hidden"] });
      window.__cgqaFlashObserver = obs;
    });

    // 6a. Abrupt MV3 SW cold restart (drops both ports without SIDEPANEL_DETACH)
    hub.simulateServiceWorkerRestart();
    await sp.page.waitForTimeout(550);
    assert.deepEqual(await sp.page.evaluate(() => window.__cgqaViewFlashes), [], "SW restart must never flash back to list or empty view");
    assert.equal(await sp.page.locator("#sp-thread-view").isVisible(), true);
    assert.equal(await sp.page.locator(".cgqa-panel-title").textContent(), "提问 1");
    assert.equal(await sp.page.locator("#sp-toggle-list").isVisible(), true);
    assert.equal(await sp.page.locator(".cgqa-input").inputValue(), "Draft surviving SW sleep", "typed draft must survive SW restart");

    // 6b. 5-minute MV3 port cutoff while SW is still alive (disconnects sidepanel port without SIDEPANEL_CLOSING)
    await hub.simulateSidePanelPortTimeoutDrop(sp.page);
    await sp.page.waitForTimeout(550);
    assert.deepEqual(await sp.page.evaluate(() => window.__cgqaViewFlashes), [], "5-minute port timeout drop must never flash back to list view");
    assert.equal(await sp.page.locator("#sp-thread-view").isVisible(), true);
    assert.equal(await sp.page.locator(".cgqa-panel-title").textContent(), "提问 1");
    assert.equal(await sp.page.locator(".cgqa-input").inputValue(), "Draft surviving SW sleep", "typed draft must survive port timeout drop");

    // 6c. Slow wake (>2s grace expiry on Tab 1) followed by reconnect with resumeThreadId
    hub.dropTabBridgePortsAbruptly();
    await tab1.page.waitForFunction(() => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 180;
      chat.dispatchEvent(new Event("scroll"));
      return chat.scrollTop === 180;
    }, null, { timeout: 4500 });
    // Now trigger sidepanel reconnect to fresh SW -> resumeThreadId restores active thread without flashing list view!
    hub.simulateServiceWorkerRestart();
    await sp.page.waitForTimeout(600);
    assert.deepEqual(await sp.page.evaluate(() => window.__cgqaViewFlashes), [], "slow-wake resumeThreadId reconnect must never flash back to list view");
    assert.equal(await sp.page.locator("#sp-thread-view").isVisible(), true);
    assert.equal(await sp.page.locator(".cgqa-panel-title").textContent(), "提问 1");
    assert.equal(await sp.page.locator(".cgqa-input").inputValue(), "Draft surviving SW sleep", "typed draft must survive slow-wake resumeThreadId recovery");
    await sp.page.evaluate(() => {
      window.__cgqaFlashObserver && window.__cgqaFlashObserver.disconnect();
      delete window.__cgqaFlashObserver;
    });
    // Confirm Tab 1 scroll lock is re-engaged after resumeThreadId recovery
    const relockedScrollTop = await tab1.page.evaluate(async () => {
      const chat = document.querySelector("#chat");
      const base = chat.scrollTop;
      chat.scrollTop = base + 120;
      chat.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
      return chat.scrollTop - base;
    });
    assert.equal(relockedScrollTop, 0, "scroll lock must re-engage after slow-wake resumeThreadId recovery");
    console.log("PASS MV3 SW keepalive ping/pong, abrupt SW restart, 5-min port drop, and slow-wake resumeThreadId recovery with zero list-view flash");

    // 7. Side Panel close releases page scroll lock AND unsent draft state while keeping main composer visible!
    await sp.page.locator("#sp-quick-ask").click();
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "main composer stays visible on quick-ask in sidepanel");
    // Verify scroll lock is active on Tab 1 while sidepanel thread is open
    const lockedScrollTop = await tab1.page.evaluate(async () => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 0;
      chat.scrollTop = 240;
      chat.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
      return chat.scrollTop;
    });
    assert.notEqual(lockedScrollTop, 240, "scroll lock must prevent programmatic scroll while sidepanel thread is open");

    // Close sidepanel page -> sends SIDEPANEL_CLOSING -> background detaches Tab 1 with reason panel-closed immediately
    const closeStartedAt = Date.now();
    await sp.page.close();
    await tab1.page.waitForFunction(() => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 240;
      chat.dispatchEvent(new Event("scroll"));
      return chat.scrollTop === 240;
    }, null, { timeout: 1500 });
    assert.ok(Date.now() - closeStartedAt < 1500, "explicit user close via SIDEPANEL_CLOSING must release scroll lock immediately without waiting for 2s grace timer");
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0);
    console.log("PASS sidepanel close releases draft state and page scroll lock immediately while keeping main composer visible");

    // 8. Legacy flattened Bubble Sort thread saved before widget support auto-upgrades on open (even after prompt virtualization without assistantSignature!)
    await tab1.page.evaluate(async () => {
      await CGQAStorage.savePanelModeSettings("floating");
      const legacyTurn = document.createElement("div");
      legacyTurn.id = "legacy-bubble-turn";
      legacyTurn.className = "cgqa-main-turn-hidden";
      legacyTurn.setAttribute("data-chatgpt-search-message-ids", "legacy-bubble-msg");
      legacyTurn.innerHTML = `<div data-chatgpt-selection-message-id="legacy-bubble-msg"><div data-markdown-text-style="assistant-message"><h2>排序过程演示</h2><div data-client-defined-widget="learning_block"><div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;"><div class="learning-block-wide-playback" style="width:440px;padding:16px;background:rgb(255,255,255);"><div role="img" data-sort-bar-visualization="true" style="width:400px;height:100px;"><div style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Compare 5 and 2 → swap</div><div style="width:44px;height:52px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">2</div></div></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div><div class="caption-text"><span data-learning-block-caption-line="">Result: 2, 5; 5 moves one place right</span></div></div><div class="control-panel"><div data-input-selector-group="true"><div><div data-input-selector-variable="true">Sorting step</div><input type="text" value="1"></div></div></div></div><div><button type="button">提供反馈</button></div></div></div></div>`;
      document.querySelector("#chat .transcriptContent-l_FOQD").append(legacyTurn);
      const legacySavedContent = "排序过程演示\n\nCompare 5 and 2 → swap\n2\nSwap\nResult: 2, 5; 5 moves one place right\nSorting step";
      const legacySavedHtml = "<h2>排序过程演示</h2><div><div>Compare 5 and 2 → swap</div><div>2</div><div>Swap</div><div>Result: 2, 5; 5 moves one place right</div><div>Sorting step</div></div>";
      await CGQAStorage.saveThread({
        threadId: "legacy-bubble-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 9,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:virtualized-legacy", createdAt: Date.now() - 5000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "演示冒泡排序", createdAt: Date.now() - 5000, status: "completed" },
          { role: "assistant", content: legacySavedContent, html: legacySavedHtml, contentFormat: "html", createdAt: Date.now() - 4000, status: "completed" }
        ],
        createdAt: Date.now() - 5000,
        updatedAt: Date.now() - 4000
      }, { title: "Architecture Discussion" });
      CGQAApp.destroy();
    });
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab1.page.waitForTimeout(150);
    await tab1.page.evaluate(() => CGQAApp.openThread("legacy-bubble-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor();
    assert.equal(await tab1.page.locator(".cgqa-root .cgqa-rich-widget-badge").textContent(), "交互演示 · 冒泡排序", "legacy flattened Bubble Sort thread must auto-upgrade to crisp SVG card on open");
    assert.equal(await tab1.page.locator(".cgqa-root .cgqa-rich-widget-summary").textContent(), "Sorting step: 1");
    await tab1.page.waitForTimeout(120);
    const persistedLegacy = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "legacy-bubble-thread");
      return thread && { html: thread.messages[1].html, sig: thread.mainChatItems[0].assistantSignature };
    });
    assert.ok(persistedLegacy?.html.includes("cgqa-rich-widget"), "upgraded legacy Bubble Sort HTML must persist back to storage");
    assert.equal(persistedLegacy?.sig, "message:legacy-bubble-msg", "upgraded legacy thread must persist confirmed assistantSignature");
    console.log("PASS legacy flattened Bubble Sort thread auto-upgrades to interactive SVG widget on open and persists confirmed signature");

    // 9. End-to-end async ResizeObserver hydration upgrade for placeholder-only saved widget (preserving typed draft)
    //    AND stepped-widget virtualized-prompt recovery via proseOutsideWidgets!
    await tab1.page.evaluate(async () => {
      const chatRoot = document.querySelector("#chat .transcriptContent-l_FOQD");

      // 9a. Hidden turn with ResizeObserver-backed Bubble Sort widget (unmounts bars when display:none / width < 100)
      const roTurn = document.createElement("div");
      roTurn.id = "ro-bubble-turn";
      roTurn.className = "cgqa-main-turn-hidden";
      roTurn.setAttribute("data-chatgpt-search-message-ids", "ro-bubble-msg");
      roTurn.innerHTML = `<div data-chatgpt-selection-message-id="ro-bubble-msg"><div data-markdown-text-style="assistant-message"><h2>冒泡排序动画</h2><div data-client-defined-widget="learning_block"><div id="ro-bubble-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;"><div id="ro-bubble-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div></div></div></div></div></div>`;
      chatRoot.append(roTurn);
      const roWidget = roTurn.querySelector("#ro-bubble-widget");
      const roStage = roTurn.querySelector("#ro-bubble-stage");
      window.__cgqaTestRo = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          if (!roStage.children.length) {
            roStage.innerHTML = `<div role="img" data-sort-bar-visualization="true" style="width:${Math.floor(w - 32)}px;height:120px;padding:12px;"><div style="width:44px;height:68px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">5</div></div>`;
          }
        } else if (roStage.children.length) {
          roStage.innerHTML = "";
        }
      });
      window.__cgqaTestRo.observe(roWidget);

      // 9b. Hidden turn where user already stepped Bubble Sort on ChatGPT (widget text changed), prompt virtualized, surrounding prose >= 40 chars unchanged
      const steppedTurn = document.createElement("div");
      steppedTurn.id = "stepped-bubble-turn";
      steppedTurn.className = "cgqa-main-turn-hidden";
      steppedTurn.setAttribute("data-chatgpt-search-message-ids", "stepped-bubble-msg");
      steppedTurn.innerHTML = `<div data-chatgpt-selection-message-id="stepped-bubble-msg"><div data-markdown-text-style="assistant-message"><p>冒泡排序会反复扫描数组并比较相邻的两个元素，只要前一个大于后一个就交换它们的位置。</p><div data-client-defined-widget="learning_block"><div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;"><div class="learning-block-wide-playback" style="width:440px;padding:12px;background:rgb(255,255,255);"><div role="img" data-sort-bar-visualization="true" style="width:400px;height:90px;"><div style="font-size:12px;color:rgb(13,13,13);">Compare 6 and 3 → swap (Step 4)</div><div style="width:40px;height:60px;border:2px solid rgb(2,133,255);">6</div></div></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Step 4 Swap</span></div></div></div></div><p>在最坏情况下，冒泡排序的时间复杂度为 O(n²)，空间复杂度为 O(1)，属于稳定排序算法。</p></div></div>`;
      chatRoot.append(steppedTurn);

      const now = Date.now();
      await CGQAStorage.saveThread({
        threadId: "placeholder-ro-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 10,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:ro-placeholder", assistantSignature: "message:ro-bubble-msg", createdAt: now - 3000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "演示冒泡排序动画", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "冒泡排序动画\n\n[交互演示：冒泡排序] Swap", html: `<h2>冒泡排序动画</h2><div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT"><span class="cgqa-rich-placeholder">[交互演示：冒泡排序]</span><div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">Swap</p></div></div>`, contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      await CGQAStorage.saveThread({
        threadId: "stepped-legacy-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 11,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:stepped-virtualized", createdAt: now - 3000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "详细讲解冒泡排序", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "冒泡排序会反复扫描数组并比较相邻的两个元素，只要前一个大于后一个就交换它们的位置。\n\nCompare 5 and 2 → swap (Step 1)\nSwap\n\n在最坏情况下，冒泡排序的时间复杂度为 O(n²)，空间复杂度为 O(1)，属于稳定排序算法。", html: "<p>冒泡排序会反复扫描数组并比较相邻的两个元素，只要前一个大于后一个就交换它们的位置。</p><div>Compare 5 and 2 → swap (Step 1)</div><p>在最坏情况下，冒泡排序的时间复杂度为 O(n²)，空间复杂度为 O(1)，属于稳定排序算法。</p>", contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      CGQAApp.destroy();
    });
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab1.page.waitForTimeout(150);

    // Open placeholder-only thread, immediately type into input, and confirm async hydration upgrades to SVG without losing typed draft!
    await tab1.page.evaluate(() => CGQAApp.openThread("placeholder-ro-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-input").fill("Keep this draft while upgrading");
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 3000 });
    assert.equal(await tab1.page.locator(".cgqa-root .cgqa-input").inputValue(), "Keep this draft while upgrading", "async widget hydration upgrade must preserve user's typed draft");
    await tab1.page.waitForTimeout(120);
    const persistedRo = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "placeholder-ro-thread");
      return thread && { html: thread.messages[1].html };
    });
    assert.ok(persistedRo?.html.includes("<svg"), "placeholder-only Bubble Sort widget must upgrade and persist SVG after async ResizeObserver hydration");

    // Open stepped-widget virtualized-prompt legacy thread -> upgrades via proseOutsideWidgets!
    await tab1.page.evaluate(() => CGQAApp.openThread("stepped-legacy-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 3000 });
    await tab1.page.waitForTimeout(120);
    const persistedStepped = await tab1.page.evaluate(async () => {
      window.__cgqaTestRo && window.__cgqaTestRo.disconnect();
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "stepped-legacy-thread");
      return thread && { html: thread.messages[1].html, sig: thread.mainChatItems[0].assistantSignature };
    });
    assert.ok(persistedStepped?.html.includes("<svg"), "stepped-widget legacy Bubble Sort thread must upgrade via proseOutsideWidgets");
    assert.equal(persistedStepped?.sig, "message:stepped-bubble-msg", "stepped-widget legacy upgrade must persist confirmed assistantSignature");
    console.log("PASS async ResizeObserver placeholder-widget hydration upgrade (preserving draft) and stepped-widget virtualized-prompt legacy recovery");

    // 10. Round 2 edge cases:
    //     10a. Floating mode + manually opened Side Panel: async widget hydration upgrade & restore pass must NEVER pop open floating .cgqa-root
    //     10b. Legacy flattened Bubble Sort thread missing mainChatItems ([]): auto-upgrades cleanly via unique prose match without crashing
    //     10c. Multi-source openAssistantCitation saves upgraded primary href with correct saveThread(thread, meta, { allowCreate: false }) args
    await tab1.page.evaluate(async () => {
      await CGQAStorage.savePanelModeSettings("floating");
      const chatRoot = document.querySelector("#chat .transcriptContent-l_FOQD");

      // 10a turn: ResizeObserver-backed hidden Bubble Sort widget
      const roFloatTurn = document.createElement("div");
      roFloatTurn.id = "ro-float-sp-turn";
      roFloatTurn.className = "cgqa-main-turn-hidden";
      roFloatTurn.setAttribute("data-chatgpt-search-message-ids", "ro-float-sp-msg");
      roFloatTurn.innerHTML = `<div data-chatgpt-selection-message-id="ro-float-sp-msg"><div data-markdown-text-style="assistant-message"><h2>侧栏模式防弹出冒泡排序</h2><div data-client-defined-widget="learning_block"><div id="ro-float-sp-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;"><div id="ro-float-sp-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Float SP Swap</span></div></div></div></div></div></div>`;
      chatRoot.append(roFloatTurn);
      const roFloatWidget = roFloatTurn.querySelector("#ro-float-sp-widget");
      const roFloatStage = roFloatTurn.querySelector("#ro-float-sp-stage");
      window.__cgqaFloatSpRo = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          if (!roFloatStage.children.length) {
            roFloatStage.innerHTML = `<div role="img" data-sort-bar-visualization="true" style="width:${Math.floor(w - 32)}px;height:110px;padding:12px;"><div style="width:42px;height:64px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">8</div></div>`;
          }
        } else if (roFloatStage.children.length) {
          roFloatStage.innerHTML = "";
        }
      });
      window.__cgqaFloatSpRo.observe(roFloatWidget);

      // 10a-sw turn: ResizeObserver-backed hidden Bubble Sort widget used during MV3 SW bridge reconnect grace window
      const roSwTurn = document.createElement("div");
      roSwTurn.id = "ro-float-sw-turn";
      roSwTurn.className = "cgqa-main-turn-hidden";
      roSwTurn.setAttribute("data-chatgpt-search-message-ids", "ro-float-sw-msg");
      roSwTurn.innerHTML = `<div data-chatgpt-selection-message-id="ro-float-sw-msg"><div data-markdown-text-style="assistant-message"><h2>断线重连防弹出冒泡排序</h2><div data-client-defined-widget="learning_block"><div id="ro-float-sw-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;"><div id="ro-float-sw-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">SW Reconnect Swap</span></div></div></div></div></div></div>`;
      chatRoot.append(roSwTurn);
      const roSwWidget = roSwTurn.querySelector("#ro-float-sw-widget");
      const roSwStage = roSwTurn.querySelector("#ro-float-sw-stage");
      window.__cgqaFloatSwRo = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          if (!roSwStage.children.length) {
            roSwStage.innerHTML = `<div role="img" data-sort-bar-visualization="true" style="width:${Math.floor(w - 32)}px;height:110px;padding:12px;"><div style="width:42px;height:64px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">6</div></div>`;
          }
        } else if (roSwStage.children.length) {
          roSwStage.innerHTML = "";
        }
      });
      window.__cgqaFloatSwRo.observe(roSwWidget);

      // 10b turn: hidden Bubble Sort turn for legacy thread with empty mainChatItems
      const noItemTurn = document.createElement("div");
      noItemTurn.id = "no-item-bubble-turn";
      noItemTurn.className = "cgqa-main-turn-hidden";
      noItemTurn.setAttribute("data-chatgpt-search-message-ids", "no-item-bubble-msg");
      noItemTurn.innerHTML = `<div data-chatgpt-selection-message-id="no-item-bubble-msg"><div data-markdown-text-style="assistant-message"><h2>无主会话索引冒泡排序</h2><div data-client-defined-widget="learning_block"><div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;"><div class="learning-block-wide-playback" style="width:440px;padding:14px;background:rgb(255,255,255);"><div role="img" data-sort-bar-visualization="true" style="width:400px;height:96px;"><div id="no-item-stage-title" style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Compare 9 and 1 → swap without mainChatItems</div><div style="width:44px;height:56px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">9</div></div></div><div class="caption-panel"><div class="caption-text"><span id="no-item-caption" data-learning-block-caption-line="">No-item Swap</span></div></div><div class="control-panel"><button id="no-item-step-btn" type="button">Step</button></div></div></div></div></div>`;
      chatRoot.append(noItemTurn);
      noItemTurn.querySelector("#no-item-step-btn").addEventListener("click", () => {
        noItemTurn.querySelector("#no-item-stage-title").textContent = "Compare 4 and 8 → stepped without mainChatItems";
        noItemTurn.querySelector("#no-item-caption").textContent = "No-item Step 3";
      });

      // 10c turn: hidden turn with multi-link hover citation trigger
      const multiCiteTurn = document.createElement("div");
      multiCiteTurn.id = "multi-cite-turn";
      multiCiteTurn.className = "cgqa-main-turn-hidden";
      multiCiteTurn.setAttribute("data-chatgpt-search-message-ids", "multi-cite-msg");
      multiCiteTurn.innerHTML = `<div data-chatgpt-selection-message-id="multi-cite-msg"><div data-markdown-text-style="assistant-message"><p>冒泡排序稳定性分析可参考权威资料。<span id="multi-cite-trigger" role="button" data-d-component="popover-trigger" tabindex="0"><span data-d-component="badge"><span>AlgoDocs</span><span>+1</span></span></span></p></div></div>`;
      chatRoot.append(multiCiteTurn);
      let multiCitePopover = null;
      const multiCiteTrigger = multiCiteTurn.querySelector("#multi-cite-trigger");
      multiCiteTrigger.addEventListener("pointerenter", () => {
        if (multiCitePopover) return;
        multiCitePopover = document.createElement("div");
        multiCitePopover.setAttribute("data-radix-popper-content-wrapper", "");
        multiCitePopover.innerHTML = `<a href="https://algodocs.example.org/bubble-sort">AlgoDocs: Bubble Sort</a><a href="https://backup.example.org/sorting">Backup Sorting Guide</a>`;
        document.body.append(multiCitePopover);
      });
      multiCiteTrigger.addEventListener("pointerleave", () => {
        multiCitePopover?.remove();
        multiCitePopover = null;
      });

      const now = Date.now();
      await CGQAStorage.saveThread({
        threadId: "ro-float-sp-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 12,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:ro-float-sp", assistantSignature: "message:ro-float-sp-msg", createdAt: now - 3000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "悬浮模式下手动侧栏异步升级", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "侧栏模式防弹出冒泡排序\n\n[交互演示：冒泡排序] Float SP Swap", html: `<h2>侧栏模式防弹出冒泡排序</h2><div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT"><span class="cgqa-rich-placeholder">[交互演示：冒泡排序]</span><div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">Float SP Swap</p></div></div>`, contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      await CGQAStorage.saveThread({
        threadId: "ro-float-sw-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 15,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:ro-float-sw", assistantSignature: "message:ro-float-sw-msg", createdAt: now - 3000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "SW断线窗口防弹出异步升级", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "断线重连防弹出冒泡排序\n\n[交互演示：冒泡排序] SW Reconnect Swap", html: `<h2>断线重连防弹出冒泡排序</h2><div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT"><span class="cgqa-rich-placeholder">[交互演示：冒泡排序]</span><div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">SW Reconnect Swap</p></div></div>`, contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      await CGQAStorage.saveThread({
        threadId: "no-item-legacy-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 13,
        mainChatItems: [],
        messages: [
          { role: "user", content: "无 mainChatItems 旧线程", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "无主会话索引冒泡排序\n\nCompare 9 and 1 → swap without mainChatItems\n9\nNo-item Swap", html: "<h2>无主会话索引冒泡排序</h2><div>Compare 9 and 1 → swap without mainChatItems</div><div>9</div><div>No-item Swap</div>", contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      await CGQAStorage.saveThread({
        threadId: "multi-cite-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 14,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:multi-cite", assistantSignature: "message:multi-cite-msg", createdAt: now - 3000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "多来源引用保存测试", createdAt: now - 3000, status: "completed" },
          { role: "assistant", content: "冒泡排序稳定性分析可参考权威资料。[AlgoDocs +1]", html: `<p>冒泡排序稳定性分析可参考权威资料。<span class="cgqa-rich-citation">AlgoDocs +1</span></p>`, contentFormat: "html", createdAt: now - 2000, status: "completed" }
        ],
        createdAt: now - 3000,
        updatedAt: now - 2000
      }, { title: "Architecture Discussion" });

      CGQAApp.destroy();
    });
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab1.page.waitForTimeout(150);

    // 10a: Manually open Side Panel while panelMode === "floating", open placeholder RO thread in Side Panel
    hub.activateTab(101, 1);
    const sp2 = await openExtensionPage(browser, hub, "sidepanel.html", "sidepanel");
    allErrors.push(sp2.errors);
    await sp2.page.locator("#sp-mode-banner").waitFor({ state: "visible" });
    await sp2.page.locator("#sp-list-view .cgqa-thread-list-item", { hasText: "隐藏提问 12" }).click();
    await sp2.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    await sp2.page.locator(".cgqa-input").fill("Keep sidepanel draft in floating mode");
    await sp2.page.locator("#sp-thread-view .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 3000 });
    assert.equal(await sp2.page.locator(".cgqa-input").inputValue(), "Keep sidepanel draft in floating mode", "floating-mode manual Side Panel must preserve draft across async widget upgrade");
    // Wait through restore timer pass too, ensuring neither scheduleAsyncWidgetUpgrade nor runRestorePass pops .cgqa-root!
    await tab1.page.waitForTimeout(400);
    assert.equal(await tab1.page.locator(".cgqa-root.is-open").count(), 0, "async widget upgrade and restore pass in floating-mode manual Side Panel must NEVER pop open floating .cgqa-root");
    const persistedFloatSp = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "ro-float-sp-thread");
      return thread && { html: thread.messages[1].html };
    });
    assert.ok(persistedFloatSp?.html.includes("<svg"), "floating-mode manual Side Panel async widget upgrade must persist SVG");

    // 10a+: Abrupt MV3 bridge disconnect during floating-mode manual Side Panel async widget upgrade must ALSO never pop floating .cgqa-root!
    await sp2.page.locator("#sp-toggle-list").click();
    await sp2.page.locator("#sp-list-view .cgqa-thread-list-item", { hasText: "隐藏提问 15" }).click();
    hub.dropTabBridgePortsAbruptly();
    await tab1.page.waitForTimeout(300);
    assert.equal(await tab1.page.locator(".cgqa-root.is-open").count(), 0, "background async widget upgrade during MV3 bridge reconnect grace window must NEVER pop open floating .cgqa-root");
    const persistedFloatSw = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "ro-float-sw-thread");
      return thread && { html: thread.messages[1].html };
    });
    assert.ok(persistedFloatSw?.html.includes("<svg"), "SW-reconnect async widget upgrade must still persist SVG");
    await sp2.page.close();
    await tab1.page.waitForTimeout(120);

    // 10b: Legacy flattened Bubble Sort thread missing mainChatItems auto-upgrades on open,
    //      supports manual Refresh, AND supports Spotlight stepping + "同步画面到提问" even with short surrounding prose!
    await tab1.page.evaluate(() => CGQAApp.openThread("no-item-legacy-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 3000 });
    await tab1.page.waitForTimeout(120);
    const persistedNoItem = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "no-item-legacy-thread");
      return thread && { html: thread.messages[1].html, mainChatItemsLen: (thread.mainChatItems || []).length };
    });
    assert.ok(persistedNoItem?.html.includes("<svg"), "legacy Bubble Sort thread without mainChatItems must auto-upgrade via unique prose match and persist SVG");
    assert.equal(persistedNoItem?.mainChatItemsLen, 0);

    // Restart CGQAApp so in-memory resolvedAssistantSignatures is cold/empty;
    // proves normalizeProseForRefreshMatch keeps "[交互演示：冒泡排序]" intact for short-caption widget replies across reloads!
    await tab1.page.evaluate(() => CGQAApp.destroy());
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab1.page.waitForTimeout(150);
    await tab1.page.evaluate(() => CGQAApp.openThread("no-item-legacy-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 3000 });

    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-message-refresh").click();
    await tab1.page.waitForTimeout(160);
    const noItemRefreshToast = await tab1.page.locator(".cgqa-toast").textContent().catch(() => "");
    assert.notEqual(noItemRefreshToast, "找不到对应的主页面回复。", "manual Refresh on legacy thread without mainChatItems must not fail with missing mainChatItem error");

    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-widget-open-btn").click();
    await tab1.page.locator(".cgqa-widget-spotlight-bar").waitFor({ state: "visible" });
    await tab1.page.locator("#no-item-step-btn").click();
    await tab1.page.locator(".cgqa-widget-spotlight-btn.is-primary").click();
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-rich-widget-caption")?.textContent || "").includes("No-item Step 3"), { timeout: 3000 });
    await tab1.page.locator(".cgqa-widget-spotlight-bar .cgqa-widget-spotlight-btn:not(.is-primary)").click();
    await tab1.page.waitForTimeout(120);
    const persistedNoItemStepped = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "no-item-legacy-thread");
      return thread && { html: thread.messages[1].html, content: thread.messages[1].content };
    });
    assert.ok(persistedNoItemStepped?.html.includes("No-item Step 3") && persistedNoItemStepped?.html.includes("<svg"), "Spotlight sync on legacy thread without mainChatItems must persist stepped Bubble Sort SVG");

    // 10c: Multi-source openAssistantCitation saves upgraded href with correct saveThread args and no bogus storage key,
    //      and handles storage save rejection cleanly without ReferenceError while still opening the popover!
    const storageKeysBeforeCite = Object.keys(hub.storage).sort();
    await tab1.page.evaluate(() => CGQAApp.openThread("multi-cite-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] span.cgqa-rich-citation.is-resolvable").click();
    await tab1.page.locator(".cgqa-citation-popover a[href='https://algodocs.example.org/bubble-sort']").waitFor({ timeout: 3000 });
    await tab1.page.waitForTimeout(120);
    const persistedMultiCite = await tab1.page.evaluate(async () => {
      const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "sp-conv-1" });
      const thread = (threads || []).find((t) => t.threadId === "multi-cite-thread");
      return thread && { html: thread.messages[1].html };
    });
    const storageKeysAfterCite = Object.keys(hub.storage).sort();
    assert.ok(persistedMultiCite?.html.includes('href="https://algodocs.example.org/bubble-sort"'), "multi-source openAssistantCitation must persist upgraded primary href to the real conversation thread");
    assert.deepEqual(storageKeysAfterCite, storageKeysBeforeCite, "multi-source openAssistantCitation must never create a bogus storage key from swapped saveThread arguments");

    // 10c+: Inject storage rejection on multi-source citation save -> verify catch branch calls reportRuntimeError cleanly & opens popover
    const errorsBeforeInjectedReject = tab1.errors.length;
    await tab1.page.evaluate(async () => {
      const thread = CGQAApp.getThread("multi-cite-thread");
      if (thread && thread.messages && thread.messages[1]) {
        thread.messages[1].html = `<p>冒泡排序稳定性分析可参考权威资料。<span class="cgqa-rich-citation">AlgoDocs +1</span></p>`;
      }
      window.__origSaveThread = CGQAStorage.saveThread;
      CGQAStorage.saveThread = () => Promise.reject(new Error("Simulated quota error"));
      CGQAApp.openThread("multi-cite-thread");
    });
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] span.cgqa-rich-citation.is-resolvable").click();
    await tab1.page.locator(".cgqa-citation-popover a[href='https://algodocs.example.org/bubble-sort']").waitFor({ timeout: 3000 });
    await tab1.page.waitForTimeout(80);
    await tab1.page.evaluate(() => {
      if (window.__origSaveThread) {
        CGQAStorage.saveThread = window.__origSaveThread;
        delete window.__origSaveThread;
      }
    });
    const injectedRejectErrors = tab1.errors.splice(errorsBeforeInjectedReject);
    assert.equal(injectedRejectErrors.length, 1, "rejected multi-source citation save must log once via reportRuntimeError without throwing ReferenceError");
    assert.ok(injectedRejectErrors[0].includes("save citation link failed"), `expected reportRuntimeError log, got: ${injectedRejectErrors[0]}`);

    // 10d: End-to-end scheduleStableCandidateCapture, refreshAssistantMessage, and stopActiveGeneration
    //      against a hidden ResizeObserver-unmounting Bubble Sort widget!
    await tab1.page.locator(".cgqa-panel-header > .cgqa-icon-button").click();
    await tab1.page.locator(".cgqa-quick-ask-dock").click({ button: "right" });
    await tab1.page.locator(".cgqa-quick-settings-item").filter({ hasText: "隐藏提问" }).click();
    const sendCountBeforeLiveRo1 = await tab1.page.evaluate(() => window.fixtureSendCount || 0);
    await tab1.page.locator(".cgqa-root .cgqa-input").fill("演示隐藏 RO 冒泡排序完整捕获");
    await tab1.page.locator(".cgqa-root .cgqa-send-button").click();
    await tab1.page.waitForFunction((prev) => (window.fixtureSendCount || 0) > prev && Boolean(window.fixtureAnswer && window.fixtureStop && window.fixtureStop.isConnected), sendCountBeforeLiveRo1, { timeout: 5000 });
    await tab1.page.evaluate(() => {
      window.__cgqaE2eRoStep = 1;
      const mountLiveRoWidget = (answerEl, idPrefix) => {
        answerEl.querySelector("[data-markdown-text-style]").innerHTML = `<h2>实时隐藏冒泡排序</h2><div data-client-defined-widget="learning_block"><div id="${idPrefix}-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;"><div id="${idPrefix}-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div><div class="caption-panel"><div class="caption-text"><span id="${idPrefix}-cap" data-learning-block-caption-line="">RO Capture Step 1</span></div></div></div></div>`;
        const widgetEl = answerEl.querySelector(`#${idPrefix}-widget`);
        const stageEl = answerEl.querySelector(`#${idPrefix}-stage`);
        const ro = new ResizeObserver((entries) => {
          const w = entries[0]?.contentRect?.width || 0;
          if (w >= 300) {
            const step = window.__cgqaE2eRoStep || 1;
            stageEl.innerHTML = `<div role="img" data-sort-bar-visualization="true" style="width:${Math.floor(w - 32)}px;height:110px;padding:12px;"><div style="font-size:12px;color:#111;">Live RO Step ${step}</div><div style="width:44px;height:62px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">${step}</div></div>`;
          } else if (stageEl.children.length) {
            stageEl.innerHTML = "";
          }
        });
        ro.observe(widgetEl);
        window.__cgqaE2eRos = window.__cgqaE2eRos || [];
        window.__cgqaE2eRos.push(ro);
      };
      window.__cgqaMountLiveRoWidget = mountLiveRoWidget;
      mountLiveRoWidget(window.fixtureAnswer, "live-ro-1");
    });
    // Wait until plugin hides the main turn and ResizeObserver genuinely unmounts #live-ro-1-stage before finishing generation!
    await tab1.page.waitForFunction(() => Boolean(window.fixtureAnswer?.classList.contains("cgqa-main-turn-hidden")) && (document.getElementById("live-ro-1-stage")?.children.length === 0), { timeout: 5000 });
    await tab1.page.evaluate(() => window.finishFixtureReply());
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 6000 });
    await tab1.page.waitForFunction(() => !document.querySelector(".cgqa-root .cgqa-send-button.is-generating") && document.querySelector(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-message-refresh"), { timeout: 6000 });
    const liveRoStageText1 = await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget-stage svg").textContent();
    assert.ok(liveRoStageText1.includes("Live RO Step 1"), "scheduleStableCandidateCapture must hydrate hidden RO Bubble Sort widget continuously and capture crisp SVG");

    // Mutate hidden RO widget state (while turn is hidden and stage is unmounted) and click Refresh -> refreshAssistantMessage!
    await tab1.page.waitForFunction(() => document.getElementById("live-ro-1-stage")?.children.length === 0, { timeout: 3000 });
    await tab1.page.evaluate(() => {
      window.__cgqaE2eRoStep = 2;
      const cap = document.getElementById("live-ro-1-cap");
      if (cap) cap.textContent = "RO Capture Step 2";
    });
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-message-refresh").click();
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-rich-widget-stage svg")?.textContent || "").includes("Live RO Step 2"), { timeout: 4000 });

    // Send a 2nd follow-up in the same thread and stop mid-stream -> stopActiveGeneration must continuously hydrate hidden RO widget!
    const sendCountBeforeLiveRo2 = await tab1.page.evaluate(() => window.fixtureSendCount || 0);
    await tab1.page.locator(".cgqa-root .cgqa-input").fill("测试手动停止时隐藏 RO 冒泡排序捕获");
    await tab1.page.locator(".cgqa-root .cgqa-send-button").click();
    await tab1.page.waitForFunction((prev) => (window.fixtureSendCount || 0) > prev && Boolean(window.fixtureAnswer && window.fixtureStop && window.fixtureStop.isConnected && document.querySelector(".cgqa-root .cgqa-send-button.is-generating")), sendCountBeforeLiveRo2, { timeout: 5000 });
    await tab1.page.evaluate(() => {
      window.__cgqaE2eRoStep = 9;
      window.__cgqaMountLiveRoWidget(window.fixtureAnswer, "live-ro-2");
    });
    await tab1.page.waitForFunction(() => Boolean(window.fixtureAnswer?.classList.contains("cgqa-main-turn-hidden")) && (document.getElementById("live-ro-2-stage")?.children.length === 0), { timeout: 5000 });
    await tab1.page.locator(".cgqa-root .cgqa-send-button.is-generating").click();
    await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='3'] .cgqa-rich-widget .cgqa-rich-widget-stage svg").waitFor({ timeout: 6000 });
    await tab1.page.waitForFunction(() => !document.querySelector(".cgqa-root .cgqa-send-button.is-generating"), { timeout: 6000 });
    const stoppedRoStageText = await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='3'] .cgqa-rich-widget-stage svg").textContent();
    assert.ok(stoppedRoStageText.includes("Live RO Step 9"), "stopActiveGeneration must continuously hydrate hidden RO Bubble Sort widget and preserve SVG on manual stop");

    // 10e. Self-heal an already-saved degenerate "\\text{了解更多}" giant-SVG widget snapshot automatically on open!
    await tab1.page.evaluate(async () => {
      const now = Date.now();
      await CGQAStorage.saveThread({
        threadId: "broken-latex-widget-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 16,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:broken-latex", assistantSignature: "message:no-item-bubble-msg", createdAt: now - 2000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "修复异常保存的了解更多 SVG 卡片", createdAt: now - 2000, status: "completed" },
          { role: "assistant", content: "无主会话索引冒泡排序", html: `<h2>无主会话索引冒泡排序</h2><div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0"><div class="cgqa-rich-widget-stage"><svg viewBox="0 0 85 20" role="img"><rect x="0" y="0" width="85" height="20" fill="rgb(255,255,255)"></rect><text x="42" y="10" font-size="12px" fill="rgb(13,13,13)">\\text{了解更多}</text></svg></div></div>`, contentFormat: "html", createdAt: now - 1000, status: "completed" }
        ],
        createdAt: now - 2000,
        updatedAt: now - 1000
      }, { title: "Architecture Discussion" });
      CGQAApp.destroy();
    });
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();
    await tab1.page.evaluate(() => CGQAApp.openThread("broken-latex-widget-thread"));
    await tab1.page.locator(".cgqa-root .cgqa-rich-widget[data-cgqa-widget-type='BUBBLE_SORT'] .cgqa-rich-widget-stage svg").waitFor({ timeout: 5000 });
    const healedHtml = await tab1.page.locator(".cgqa-root .cgqa-message[data-message-index='1'] .cgqa-message-html").innerHTML();
    assert.equal(healedHtml.includes("\\text{"), false, "degenerate saved \\text{了解更多} widget snapshot must self-heal on open");
    assert.ok(healedHtml.includes("交互演示 · 冒泡排序"), "healed card must display real Bubble Sort badge");

    // 10f. End-to-end Option 1: In-panel interactive sorting controls + live Play streaming in BOTH Side Panel & Floating Panel!
    await tab1.page.evaluate(async () => {
      const chatRoot = document.querySelector("#chat .transcriptContent-l_FOQD");
      const turn = document.createElement("div");
      turn.id = "e2e-interactive-sort-turn";
      turn.className = "cgqa-main-turn-hidden";
      turn.setAttribute("data-chatgpt-search-message-ids", "e2e-interactive-sort-msg");
      turn.innerHTML = `
        <div data-chatgpt-selection-message-id="e2e-interactive-sort-msg">
          <div data-markdown-text-style="assistant-message">
            <h2>冒泡排序原地交互测试</h2>
            <div data-client-defined-widget="learning_block">
              <div data-learning-block="true" data-conversation-component="learning" data-conversation-learning-type="BUBBLE_SORT" style="width:474px;background:#fff;border-radius:24px;">
                <div class="learning-block-wide-playback" style="position:relative;width:460px;padding:18px;box-sizing:border-box;background:rgb(255,255,255);">
                  <div role="img" data-sort-bar-visualization="true" style="width:420px;height:130px;">
                    <div id="e2e-sort-head" style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Interactive Step 1</div>
                    <div id="e2e-sort-bar" style="width:48px;height:48px;margin-top:10px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;background:color(srgb 0.00784314 0.521569 1 / 0.18);">1</div>
                  </div>
                </div>
                <div class="caption-panel">
                  <div class="caption-text"><span id="e2e-sort-cap" data-learning-block-caption-line="">Caption step 1</span></div>
                </div>
                <div class="control-panel">
                  <div data-input-selector-group="true">
                    <div>
                      <div data-input-selector-variable="true">Sorting step</div>
                      <div><input id="e2e-sort-input" type="text" aria-label="Sorting step" value="1"></div>
                      <div>
                        <span data-input-selector-slider="true" style="display:block;width:200px;height:20px;position:relative;">
                          <span id="e2e-sort-slider" role="slider" aria-label="Sorting step" aria-valuemin="1" aria-valuemax="8" aria-valuenow="1" style="display:block;width:20px;height:20px;"></span>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div role="group" aria-label="Bubble sort actions">
                    <button id="e2e-sort-shuffle" type="button">Shuffle</button>
                    <button id="e2e-sort-play" type="button">Play</button>
                    <button id="e2e-sort-step" type="button">Step</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
      chatRoot.append(turn);

      const head = turn.querySelector("#e2e-sort-head");
      const bar = turn.querySelector("#e2e-sort-bar");
      const cap = turn.querySelector("#e2e-sort-cap");
      const inp = turn.querySelector("#e2e-sort-input");
      const slider = turn.querySelector("#e2e-sort-slider");
      const btnShuffle = turn.querySelector("#e2e-sort-shuffle");
      const btnPlay = turn.querySelector("#e2e-sort-play");
      const btnStep = turn.querySelector("#e2e-sort-step");
      let step = 1;
      let playTimer = 0;
      let nativePlayDisabled = false;
      let autoPausedByDisplayNone = false;

      const renderHost = () => {
        head.textContent = `Interactive Step ${step}`;
        bar.textContent = String(step);
        bar.style.height = `${30 + step * 10}px`;
        cap.textContent = `Caption step ${step}`;
        inp.value = String(step);
        slider.setAttribute("aria-valuenow", String(step));
        btnPlay.textContent = playTimer ? "Pause" : "Play";
      };
      const stopPlay = () => {
        if (playTimer) {
          clearInterval(playTimer);
          playTimer = 0;
        }
        renderHost();
      };
      // Simulate real ChatGPT auto-pausing Play immediately if the turn ever drops back to display:none!
      const classWatcher = new MutationObserver(() => {
        if (playTimer && turn.classList.contains("cgqa-main-turn-hidden") && !turn.classList.contains("cgqa-offscreen-measure-host")) {
          autoPausedByDisplayNone = true;
          stopPlay();
        }
      });
      classWatcher.observe(turn, { attributes: true, attributeFilter: ["class"] });
      window.__cgqaE2eRos = window.__cgqaE2eRos || [];
      window.__cgqaE2eRos.push(classWatcher);
      window.__e2eSetNativePlayDisabled = (disabled) => { nativePlayDisabled = Boolean(disabled); };
      window.__e2eInteractiveSortState = () => ({ step, playing: Boolean(playTimer), autoPausedByDisplayNone, hostMeasuring: turn.classList.contains("cgqa-offscreen-measure-host") });
      btnShuffle.addEventListener("click", () => { stopPlay(); step = 1; renderHost(); });
      btnStep.addEventListener("click", () => { stopPlay(); step = Math.min(8, step + 1); renderHost(); });
      btnPlay.addEventListener("click", () => {
        if (nativePlayDisabled) {
          return;
        }
        if (playTimer) {
          stopPlay();
          return;
        }
        playTimer = setInterval(() => {
          step = Math.min(8, step + 1);
          if (step >= 8) {
            stopPlay();
          } else {
            renderHost();
          }
        }, 120);
        renderHost();
      });
      inp.addEventListener("change", () => {
        const v = Number(inp.value);
        if (Number.isFinite(v)) {
          stopPlay();
          step = Math.max(1, Math.min(8, Math.round(v)));
          renderHost();
        }
      });

      // Save legacy snapshot WITHOUT .cgqa-rich-widget-controls to verify auto-upgrade adds live controls on open!
      const now = Date.now();
      await CGQAStorage.saveThread({
        threadId: "e2e-interactive-sort-thread",
        threadType: "quick",
        quoteId: "",
        quoteText: "",
        anchor: null,
        sourceProviderId: "chatgpt",
        sourceProviderLabel: "ChatGPT",
        sourceConversationId: "sp-conv-1",
        displayIndex: 17,
        mainChatItems: [{ promptToken: "CGQA_PROMPT:e2e-sort", assistantSignature: "message:e2e-interactive-sort-msg", createdAt: now - 2000, assistantMessageIndex: 1 }],
        messages: [
          { role: "user", content: "原地交互排序测试", createdAt: now - 2000, status: "completed" },
          { role: "assistant", content: "冒泡排序原地交互测试", html: `<h2>冒泡排序原地交互测试</h2><div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT"><div class="cgqa-rich-widget-stage"><svg viewBox="0 0 420 130" width="420" height="130" role="img"><rect x="0" y="0" width="420" height="130" fill="rgb(255,255,255)"></rect><text x="210" y="65" font-size="12px" fill="rgb(13,13,13)">Interactive Step 1</text></svg></div><div class="cgqa-rich-widget-meta"><span class="cgqa-rich-widget-summary">Sorting step: 1</span></div></div>`, contentFormat: "html", createdAt: now - 1000, status: "completed" }
        ],
        createdAt: now - 2000,
        updatedAt: now - 1000
      }, { title: "Architecture Discussion" });
      await CGQAStorage.saveSettings({ panelMode: "sidepanel" });
      CGQAApp.destroy();
    });
    await tab1.page.addScriptTag({ path: path.join(project, "src/content.js") });
    await tab1.page.locator(".cgqa-quick-ask-dock").waitFor();

    hub.activateTab(101, 1);
    const sp3 = await openExtensionPage(browser, hub, "sidepanel.html", "sidepanel");
    allErrors.push(sp3.errors);
    await sp3.page.locator("#sp-list-view .cgqa-thread-list-item", { hasText: "隐藏提问 17" }).click();
    await sp3.page.locator("#sp-thread-view .cgqa-widget-live-controls .cgqa-widget-range").waitFor({ timeout: 4000 });

    // Stamp the range input node to prove subsequent Step / Slider / Play updates patch IN-PLACE without replacing it!
    await sp3.page.evaluate(() => {
      window.__spRangeRef = document.querySelector("#sp-thread-view .cgqa-widget-range");
    });
    // Click Step in Side Panel -> hidden host advances to Step 2 -> Side Panel SVG & slider patch in-place
    await sp3.page.locator("#sp-thread-view .cgqa-widget-action-btn", { hasText: "Step" }).click();
    await sp3.page.waitForFunction(() => (document.querySelector("#sp-thread-view .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 2"), { timeout: 3000 });
    const afterSpStep = await sp3.page.evaluate(() => ({
      sameRangeNode: window.__spRangeRef === document.querySelector("#sp-thread-view .cgqa-widget-range"),
      rangeVal: document.querySelector("#sp-thread-view .cgqa-widget-range")?.value,
      listVisible: !document.getElementById("sp-list-view").hidden
    }));
    assert.equal(afterSpStep.sameRangeNode, true, "Side Panel widgetUpdate must patch in-place without recreating range input");
    assert.equal(afterSpStep.rangeVal, "2");
    assert.equal(afterSpStep.listVisible, false, "widgetUpdate must never flash back to list view");

    // Drag slider in Side Panel to Step 5
    await sp3.page.evaluate(() => {
      const range = document.querySelector("#sp-thread-view .cgqa-widget-range");
      range.value = "5";
      range.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await sp3.page.waitForFunction(() => (document.querySelector("#sp-thread-view .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 5"), { timeout: 3000 });

    // Click Play in Side Panel -> starts live frame stream, advances through steps, flips Play -> Pause -> Play!
    await sp3.page.locator("#sp-thread-view .cgqa-widget-action-btn", { hasText: "Play" }).click();
    await sp3.page.waitForFunction(() => {
      const btn = [...document.querySelectorAll("#sp-thread-view .cgqa-widget-action-btn")][1];
      return btn && btn.textContent === "Pause" && btn.classList.contains("is-playing");
    }, { timeout: 2000 });
    // Wait until playback streams at least one live frame forward (e.g. step >= 6) with ZERO display:none auto-pause!
    await sp3.page.waitForFunction(() => Number(document.querySelector("#sp-thread-view .cgqa-widget-range")?.value || 0) >= 6, { timeout: 3000 });
    const nativePlayCheck = await tab1.page.evaluate(() => window.__e2eInteractiveSortState());
    assert.equal(nativePlayCheck.autoPausedByDisplayNone, false, "zero-gap warm lease must keep offscreen measure host alive across Play click without display:none drop");

    // Closing Side Panel while playing must pause the hidden host widget and release offscreen measure host!
    await sp3.page.evaluate(() => {
      const btn = [...document.querySelectorAll("#sp-thread-view .cgqa-widget-action-btn")][0]; // Shuffle back to 1
      btn.click();
    });
    await sp3.page.waitForFunction(() => (document.querySelector("#sp-thread-view .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 1"), { timeout: 3000 });
    await sp3.page.locator("#sp-thread-view .cgqa-widget-action-btn", { hasText: "Play" }).click();
    await sp3.page.waitForFunction(() => [...document.querySelectorAll("#sp-thread-view .cgqa-widget-action-btn")][1]?.textContent === "Pause", { timeout: 2000 });
    await sp3.page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await sp3.page.close();
    await tab1.page.waitForFunction(() => {
      const st = window.__e2eInteractiveSortState();
      return !st.playing && !st.hostMeasuring;
    }, { timeout: 3000 });

    // Also test Floating Panel mode: in-panel interaction, coalesced slider drag, step-driver fallback Play/Pause, & missing-turn fallback
    await tab1.page.evaluate(async () => {
      await CGQAStorage.saveSettings({ panelMode: "floating" });
      CGQAApp.openThread("e2e-interactive-sort-thread");
    });
    await tab1.page.locator(".cgqa-root .cgqa-widget-live-controls .cgqa-widget-action-btn", { hasText: "Shuffle" }).click();
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 1"), { timeout: 3000 });
    await tab1.page.locator(".cgqa-root .cgqa-widget-live-controls .cgqa-widget-action-btn", { hasText: "Step" }).click();
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 2"), { timeout: 3000 });

    // Rapid coalesced slider drag: fire 3 -> 5 -> 7 rapidly and verify latest step 7 commits smoothly
    await tab1.page.evaluate(() => {
      const range = document.querySelector(".cgqa-root .cgqa-widget-range");
      for (const v of ["3", "5", "7"]) {
        range.value = v;
        range.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 7"), { timeout: 3000 });

    // Step-driver auto-play on hidden turn (including rewind when starting Play at final step 8/8!)
    await tab1.page.evaluate(() => window.__e2eSetNativePlayDisabled(true));
    await tab1.page.evaluate(() => {
      const range = document.querySelector(".cgqa-root .cgqa-widget-range");
      range.value = "8";
      range.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-root .cgqa-rich-widget-stage svg")?.textContent || "").includes("Interactive Step 8"), { timeout: 3000 });
    await tab1.page.locator(".cgqa-root .cgqa-widget-live-controls .cgqa-widget-action-btn", { hasText: "Play" }).click();
    await tab1.page.waitForFunction(() => {
      const btn = [...document.querySelectorAll(".cgqa-root .cgqa-widget-action-btn")][1];
      return btn && btn.textContent === "Pause" && btn.classList.contains("is-playing");
    }, { timeout: 2000 });
    await tab1.page.waitForFunction(() => {
      const v = Number(document.querySelector(".cgqa-root .cgqa-widget-range")?.value || 0);
      return v >= 1 && v <= 3;
    }, { timeout: 3500 });
    await tab1.page.waitForFunction(() => Number(document.querySelector(".cgqa-root .cgqa-widget-range")?.value || 0) >= 2, { timeout: 3500 });
    await tab1.page.locator(".cgqa-root .cgqa-widget-live-controls .cgqa-widget-action-btn", { hasText: "Pause" }).click();
    await tab1.page.waitForFunction(() => {
      const btn = [...document.querySelectorAll(".cgqa-root .cgqa-widget-action-btn")][1];
      return btn && btn.textContent === "Play" && !btn.classList.contains("is-playing");
    }, { timeout: 2000 });

    // Remove host turn to verify graceful missing-turn toast & state reconciliation
    await tab1.page.evaluate(() => {
      document.getElementById("e2e-interactive-sort-turn")?.remove();
    });
    await tab1.page.locator(".cgqa-root .cgqa-widget-live-controls .cgqa-widget-action-btn", { hasText: "Step" }).click();
    await tab1.page.waitForFunction(() => (document.querySelector(".cgqa-toast")?.textContent || "").includes("未在当前主页面找到对应的原始交互演示"), { timeout: 3000 });

    await tab1.page.evaluate(() => {
      window.__cgqaFloatSpRo && window.__cgqaFloatSpRo.disconnect();
      window.__cgqaFloatSwRo && window.__cgqaFloatSwRo.disconnect();
      (window.__cgqaE2eRos || []).forEach((ro) => ro.disconnect());
    });
    console.log("PASS floating-mode manual Side Panel + SW-reconnect no-pop upgrade, no-mainChatItems refresh/spotlight sync, multi-source citation error/save, live hidden RO capture/refresh/stop, broken \\text{了解更多} auto-heal, and in-panel interactive widget remote controls (Side Panel + Floating Panel + live Play stream + teardown pause)");

    for (const tab of [tab1, tab2, tab3, tab4]) {
      await tab.page.evaluate(() => globalThis.CGQAApp && CGQAApp.destroy()).catch(() => {});
      await tab.page.close();
    }
    const flatErrors = allErrors.flat();
    assert.deepEqual(flatErrors, [], `unexpected console/page errors: ${flatErrors.join("; ")}`);
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
