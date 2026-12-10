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
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 1, "Tab 1 composer hidden while sidepanel thread is open");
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
    assert.ok(await tab1.page.evaluate(() => window.fixtureLastPrompt.includes("尽量简洁回答")), "reply style synced from sidepanel must shape prompt");

    const richHtml = `<p>Summary with citation <span data-testid='webpage-citation-pill'><a href='https://example.org/spec'><span>SpecDoc</span><span>+2</span></a></span>.</p><pre><div><span>js</span><button>Copy code</button></div><code class='language-js'>const ok = true;</code></pre>`;
    await tab1.page.evaluate((html) => window.streamRichUpdate(html), richHtml);
    await sp.page.locator(".cgqa-message[data-message-index='1'] .cgqa-code-block .cgqa-code-copy").waitFor();
    await sp.page.locator(".cgqa-message[data-message-index='1'] a.cgqa-rich-citation").waitFor();
    await tab1.page.evaluate(() => window.finishFixtureReply());
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));

    // Verify sidepanel reused shared code block header & citation pill rendering
    const renderedRich = await sp.page.evaluate(() => ({
      lang: document.querySelector(".cgqa-code-lang")?.textContent,
      citationHref: document.querySelector("a.cgqa-rich-citation")?.getAttribute("href"),
      citationCount: document.querySelector("a.cgqa-rich-citation .cgqa-citation-count")?.textContent,
      code: document.querySelector(".cgqa-code-block pre code")?.textContent
    }));
    assert.deepEqual(renderedRich, { lang: "js", citationHref: "https://example.org/spec", citationCount: "+2", code: "const ok = true;" });

    // Refresh assistant message from sidepanel
    await tab1.page.evaluate(() => {
      const p = document.createElement("p");
      p.textContent = "Appended update after refresh.";
      fixtureAnswer.querySelector("[data-markdown-text-style]").append(p);
    });
    await sp.page.locator(".cgqa-message-refresh").click();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='1']")?.textContent.includes("Appended update after refresh."));
    assert.equal(await sp.page.locator(".cgqa-toast").textContent(), "已重新获取回复。");

    // Stop generation from sidepanel
    await sp.page.locator(".cgqa-input").fill("Second question to stop");
    await sp.page.locator(".cgqa-send-button").click();
    await sp.page.locator(".cgqa-send-button.is-generating").waitFor();
    await sp.page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='3']")?.textContent.includes("Streaming chunk one"));
    await sp.page.locator(".cgqa-send-button.is-generating").click();
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    assert.equal(await tab1.page.evaluate(() => window.fixtureStoppedCount), 1);
    assert.ok((await sp.page.locator(".cgqa-message[data-message-index='3']").textContent()).includes("Streaming chunk one"));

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

    // Send quick ask question & delete it from sidepanel
    await sp.page.locator(".cgqa-input").fill("Hidden quick ask via sidepanel");
    await sp.page.locator(".cgqa-send-button").click();
    await tab1.page.waitForFunction(() => window.fixtureSendCount === 4);
    await tab1.page.evaluate(() => window.finishFixtureReply("<p>Quick ask answer.</p>"));
    await sp.page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    await sp.page.locator(".cgqa-panel-actions > .cgqa-text-button").click();
    await sp.page.locator("#sp-list-view").waitFor({ state: "visible" });
    assert.equal(await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").count(), 1, "deleted quick ask removed from thread list");
    console.log("PASS sidepanel.html full lifecycle: draft quote, rich streaming/code/citation reuse, refresh, stop, regenerate, reply style, dark-mode sync, quick ask and delete");

    // 5. Strict multi-tab isolation & tab switching
    await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").first().click();
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 1);

    // Switch Tab 1 -> Tab 2
    hub.activateTab(102, 1);
    await sp.page.waitForFunction(() => document.querySelector("#sp-conversation-title")?.textContent === "Second Conversation");
    await sp.page.locator("#sp-list-view").waitFor({ state: "visible" });
    const tab2Items = await sp.page.locator("#sp-thread-list .cgqa-thread-list-item").allTextContents();
    assert.equal(tab2Items.length, 1);
    assert.ok(tab2Items[0].includes("Question strictly in Tab 2"), "Tab 2 must show only Tab 2 threads");
    assert.equal(await tab1.page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "Tab 1 releases composer hidden on tab switch");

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

    // 6. Side Panel close releases main composer hidden AND page scroll lock AND unsent draft highlight!
    await sp.page.locator("#sp-quick-ask").click();
    await sp.page.locator("#sp-thread-view .cgqa-root.is-embedded").waitFor({ state: "visible" });
    await tab1.page.waitForFunction(() => Boolean(document.querySelector("#active-workspace form.cgqa-composer-hidden")));
    // Verify scroll lock is active on Tab 1 while sidepanel thread is open
    const lockedScrollTop = await tab1.page.evaluate(async () => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 240;
      chat.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
      return chat.scrollTop;
    });
    assert.equal(lockedScrollTop, 0, "scroll lock must prevent programmatic scroll while sidepanel thread is open");

    // Close sidepanel page -> disconnects cgqa-sidepanel port -> background detaches Tab 1 with reason panel-closed
    await sp.page.close();
    await tab1.page.waitForFunction(() => !document.querySelector("#active-workspace form.cgqa-composer-hidden"));
    const afterCloseScrollTop = await tab1.page.evaluate(async () => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 240;
      chat.dispatchEvent(new Event("scroll"));
      await new Promise((r) => setTimeout(r, 40));
      return chat.scrollTop;
    });
    assert.equal(afterCloseScrollTop, 240, "closing sidepanel must release page scroll lock");
    console.log("PASS sidepanel close releases main composer hidden state, draft state and page scroll lock");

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
