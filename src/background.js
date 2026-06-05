(function () {
  "use strict";

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "CGQA_OPEN_MANAGER") {
      return false;
    }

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
  });
})();
