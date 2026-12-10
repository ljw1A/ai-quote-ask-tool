(function () {
  "use strict";

  const BLOCKER_CLASS = "cgqa-provider-input-blocker";
  const DEFAULT_TEXT = "AI 正在回复，暂时锁定主输入";

  function create(options = {}) {
    let blocker = null;
    let cleanup = null;

    function setBlocked(blocked) {
      if (!blocked) {
        remove();
        return;
      }
      ensure();
      update();
    }

    function syncBlockerColorScheme() {
      if (!blocker) {
        return;
      }
      if (globalThis.CGQATheme && typeof CGQATheme.applyHostColorScheme === "function") {
        CGQATheme.applyHostColorScheme(blocker);
      }
    }

    function ensure() {
      if (!blocker) {
        blocker = document.createElement("div");
        blocker.className = BLOCKER_CLASS;
        blocker.setAttribute("aria-hidden", "true");
        blocker.textContent = options.text || DEFAULT_TEXT;
        syncBlockerColorScheme();
        document.body.append(blocker);
      }
      if (!cleanup) {
        window.addEventListener("resize", update, true);
        window.addEventListener("scroll", update, true);
        cleanup = () => {
          window.removeEventListener("resize", update, true);
          window.removeEventListener("scroll", update, true);
        };
      }
    }

    function update() {
      if (!blocker) {
        return;
      }

      syncBlockerColorScheme();
      const target = typeof options.getTarget === "function" ? options.getTarget() : null;
      const isHidden = target && typeof options.isTargetHidden === "function" && options.isTargetHidden(target);
      if (!target || isHidden) {
        blocker.hidden = true;
        return;
      }

      const rect = target.getBoundingClientRect();
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const visibleLeft = Math.max(0, rect.left);
      const visibleTop = Math.max(0, rect.top);
      const visibleRight = Math.min(viewportWidth, rect.right);
      const visibleBottom = Math.min(viewportHeight, rect.bottom);
      const visibleWidth = visibleRight - visibleLeft;
      const visibleHeight = visibleBottom - visibleTop;
      if (rect.width <= 0 || rect.height <= 0 || visibleWidth <= 0 || visibleHeight <= 0) {
        blocker.hidden = true;
        return;
      }
      blocker.hidden = false;
      Object.assign(blocker.style, {
        left: `${visibleLeft}px`,
        top: `${visibleTop}px`,
        width: `${visibleWidth}px`,
        height: `${visibleHeight}px`
      });
    }

    function remove() {
      if (cleanup) {
        cleanup();
        cleanup = null;
      }
      if (blocker) {
        blocker.remove();
        blocker = null;
      }
    }

    return {
      setBlocked,
      update,
      remove
    };
  }

  globalThis.CGQAProviderInputBlocker = { create };
})();
