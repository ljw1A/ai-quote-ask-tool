(function () {
  "use strict";

  const PANEL_POSITION_KEY = "cgqa:panel-position";
  const QUICK_ASK_DOCK_POSITION_KEY = "cgqa:quick-ask-dock-position";
  const PANEL_MARGIN = 12;
  const PANEL_DEFAULT_RIGHT = 28;
  const PANEL_DEFAULT_TOP = 140;
  const PANEL_DEFAULT_WIDTH = 408;
  const PANEL_DEFAULT_HEIGHT = 720;
  const PANEL_MIN_WIDTH = 320;
  const PANEL_MIN_HEIGHT = 480;
  const QUICK_ASK_DOCK_MARGIN = 6;
  const QUICK_ASK_DOCK_DEFAULT_TOP_RATIO = 0.48;
  const QUICK_ASK_DOCK_VISIBLE_WIDTH = 16;
  const QUICK_ASK_DOCK_HIDE_THRESHOLD = 22;
  const INPUT_MAX_HEIGHT = 96;
  const MESSAGE_SCROLL_BOTTOM_THRESHOLD = 24;
  const ATTACHED_SELECTION_BUTTON_CLASS = "cgqa-selection-attached-button";
  const STREAM_FORMAT_MIN_INTERVAL_MS = 400;
  const STREAM_FORMAT_MIN_TEXT_DELTA = 120;

  let panelPosition = readPanelPosition();
  let quickAskDockPosition = readQuickAskDockPosition();
  let selectionCleanup = null;
  let dockMenu = null;
  let programmaticScrollResetTimer = 0;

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

  function createSvgIcon(name, className = "cgqa-svg-icon") {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    getIconPaths(name).forEach((pathData) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      svg.append(path);
    });

    return svg;
  }

  function getIconPaths(name) {
    const icons = {
      arrowDown: ["M12 5v14", "M19 12l-7 7-7-7"],
      arrowUp: ["M12 19V5", "M5 12l7-7 7 7"],
      chevronUp: ["M6 15l6-6 6 6"],
      check: ["M20 6L9 17l-5-5"],
      copy: ["M9 9h10v10H9z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"],
      clock: ["M12 6v6l4 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"],
      externalLink: ["M7 17 17 7", "M9 7h8v8"],
      eye: ["M2 12C6 3 18 3 22 12c-4 9-16 9-20 0z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
      play: ["M8 5.5v13l10-6.5z"],
      power: ["M12 2v10", "M18.4 6.6a9 9 0 1 1-12.8 0"],
      quote: ["M4 7h6v6H4z", "M10 13c0 4-2 5-5 5", "M14 7h6v6h-6z", "M20 13c0 4-2 5-5 5"],
      refresh: ["M21 12a9 9 0 0 1-15.4 6.4L3 16", "M3 21v-5h5", "M3 12A9 9 0 0 1 18.4 5.6L21 8", "M21 3v5h-5"],
      resize: ["M8 20 20 8", "M14 20l6-6"],
      settings: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M2 14h4", "M10 8h4", "M18 16h4"],
      sparkles: [
        "M12 3l1.6 4.6L18 9.2l-4.4 1.6L12 15l-1.6-4.2L6 9.2l4.4-1.6L12 3z",
        "M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"
      ],
      square: ["M6 6h12v12H6z"],
      message: [
        "M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z",
        "M8 9h8",
        "M8 13h5"
      ],
      list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
      panelRight: ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M15 3v18"],
      floatingWindow: ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M3 9h18"]
    };
    return icons[name] || [];
  }

  function appendOverlayRoot(node) {
    (document.body || document.documentElement).appendChild(node);
  }

  function removePanel() {
    document.querySelectorAll(".cgqa-root").forEach((node) => node.remove());
  }

  function applyPanelStyle(panel) {
    panel.style.cssText = [
      "all: initial !important",
      "box-sizing: border-box !important",
      "position: fixed !important",
      "top: 0 !important",
      "left: 0 !important",
      "right: auto !important",
      "z-index: 2147483645 !important",
      "display: flex !important",
      "flex-direction: column !important",
      `width: min(${PANEL_DEFAULT_WIDTH}px, calc(100vw - 24px)) !important`,
      `height: min(${PANEL_DEFAULT_HEIGHT}px, calc(100vh - 24px)) !important`,
      "max-width: calc(100vw - 24px) !important",
      "max-height: calc(100vh - 24px) !important",
      "overflow: hidden !important",
      "visibility: visible !important",
      "opacity: 1 !important",
      "pointer-events: auto !important",
      "cursor: var(--cgqa-panel-cursor, auto) !important",
      "user-select: var(--cgqa-panel-user-select, auto) !important",
      "color: var(--cgqa-panel-text) !important",
      "background: var(--cgqa-panel-bg) !important",
      "border: 1px solid var(--cgqa-panel-border, rgba(13,13,13,0.1)) !important",
      "border-radius: 20px !important",
      "box-shadow: var(--cgqa-panel-shadow, 0 24px 64px rgba(0,0,0,0.12), 0 8px 24px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.04)) !important",
      "font-family: ui-sans-serif, -apple-system, system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important"
    ].join(";");
  }

  function detectHostInlineColorScheme() {
    const targets = [document.documentElement, document.body].filter(Boolean);
    for (const target of targets) {
      const classes = target.classList;
      if (classes && (classes.contains("dark") || classes.contains("dark-theme") || classes.contains("theme-dark")
        || classes.contains("light") || classes.contains("light-theme") || classes.contains("theme-light"))) {
        // Class-based host themes are driven directly by reactive CSS selectors in theme.css.
        return "";
      }
      for (const attr of ["data-theme", "data-color-mode", "data-color-scheme"]) {
        const value = (target.getAttribute(attr) || "").trim().toLowerCase();
        if (value === "dark" || value === "light") {
          return "";
        }
      }
    }
    for (const target of targets) {
      const inlineScheme = (target.style && target.style.colorScheme || "").trim().toLowerCase();
      if (inlineScheme === "dark" || inlineScheme === "light") {
        return inlineScheme;
      }
    }
    const computedScheme = (getComputedStyle(document.documentElement).colorScheme || "").trim().toLowerCase();
    return computedScheme === "dark" || computedScheme === "light" ? computedScheme : "";
  }

  function applyHostColorScheme(node) {
    if (!node || !node.dataset) {
      return;
    }
    if (globalThis.CGQATheme && typeof CGQATheme.applyHostColorScheme === "function") {
      CGQATheme.applyHostColorScheme(node);
      return;
    }
    const scheme = detectHostInlineColorScheme();
    if (scheme) {
      node.dataset.cgqaColorScheme = scheme;
    } else {
      delete node.dataset.cgqaColorScheme;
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
    copyButton.title = "复制代码";
    copyButton.setAttribute("aria-label", "复制代码");
    const renderCopyButtonState = (copied) => {
      copyButton.classList.toggle("is-copied", copied);
      copyButton.replaceChildren(
        createSvgIcon(copied ? "check" : "copy", "cgqa-svg-icon cgqa-code-copy-icon"),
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
        showToast("复制代码失败，请手动选中复制。");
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

  function parseWidgetFiniteNumber(value) {
    if (value === null || value === undefined) {
      return null;
    }
    const raw = String(value).trim();
    if (!raw) {
      return null;
    }
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function formatWidgetSliderValue(num, step) {
    if (!Number.isFinite(num)) {
      return "";
    }
    const stepStr = String(step ?? "");
    const decMatch = stepStr.match(/\.(\d+)/);
    const decimals = decMatch ? Math.min(4, decMatch[1].length) : 0;
    if (decimals > 0) {
      return String(Number(num.toFixed(decimals)));
    }
    return String(Math.round(num * 10000) / 10000);
  }

  function computeRangePercent(value, min, max) {
    if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      return 0;
    }
    return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  }

  function readWidgetControlsFromCard(card) {
    const controlsWrap = card && card.querySelector(":scope > .cgqa-rich-widget-controls");
    if (!controlsWrap) {
      return [];
    }
    const controls = [];
    Array.from(controlsWrap.querySelectorAll(":scope > .cgqa-rich-widget-control")).forEach((node) => {
      const kind = String(node.getAttribute("data-cgqa-control-kind") || "").trim().toLowerCase();
      if (kind !== "slider" && kind !== "radiogroup" && kind !== "actions") {
        return;
      }
      const controlIndex = Number(node.getAttribute("data-cgqa-control-index"));
      const label = String(node.getAttribute("data-cgqa-control-label") || "").trim();
      const disabled = node.getAttribute("data-cgqa-control-disabled") === "true";
      if (kind === "slider") {
        const value = String(node.getAttribute("data-cgqa-control-value") || "").trim();
        const min = parseWidgetFiniteNumber(node.getAttribute("data-cgqa-control-min"));
        const max = parseWidgetFiniteNumber(node.getAttribute("data-cgqa-control-max"));
        const parsedStep = parseWidgetFiniteNumber(node.getAttribute("data-cgqa-control-step"));
        const step = parsedStep !== null && parsedStep > 0 ? parsedStep : 1;
        controls.push({
          kind,
          controlIndex: Number.isInteger(controlIndex) && controlIndex >= 0 ? controlIndex : 0,
          label,
          value,
          min,
          max,
          step,
          disabled
        });
        return;
      }
      const options = [];
      Array.from(node.querySelectorAll(":scope > .cgqa-rich-widget-option")).forEach((optEl) => {
        const optionLabel = String(optEl.getAttribute("data-cgqa-option-label") || "").trim();
        if (!optionLabel) {
          return;
        }
        const optIdx = Number(optEl.getAttribute("data-cgqa-option-index"));
        options.push({
          index: Number.isInteger(optIdx) && optIdx >= 0 ? optIdx : options.length,
          label: optionLabel,
          selected: optEl.getAttribute("data-cgqa-option-selected") === "true",
          disabled: optEl.getAttribute("data-cgqa-option-disabled") === "true",
          playing: optEl.getAttribute("data-cgqa-option-playing") === "true"
        });
      });
      if (options.length) {
        controls.push({
          kind,
          controlIndex: Number.isInteger(controlIndex) && controlIndex >= 0 ? controlIndex : 0,
          label,
          disabled,
          options
        });
      }
    });
    return controls;
  }

  function getWidgetControlsStructureSignature(controls) {
    return controls.map((ctrl) => {
      if (ctrl.kind === "slider") {
        const hasRange = Number.isFinite(ctrl.min) && Number.isFinite(ctrl.max) && ctrl.max > ctrl.min ? 1 : 0;
        return `slider:${ctrl.controlIndex}:${hasRange}:${ctrl.label ? 1 : 0}`;
      }
      return `${ctrl.kind}:${ctrl.controlIndex}:${(ctrl.options || []).length}:${ctrl.label ? 1 : 0}`;
    }).join("|");
  }

  function buildLiveWidgetControlsElement(controls) {
    const container = createElement("div", "cgqa-widget-live-controls");
    container.dataset.cgqaControlSignature = getWidgetControlsStructureSignature(controls);

    controls.forEach((ctrl) => {
      if (ctrl.kind === "slider") {
        const hasRange = Number.isFinite(ctrl.min) && Number.isFinite(ctrl.max) && ctrl.max > ctrl.min;
        const row = createElement("div", `cgqa-widget-control-row cgqa-widget-slider-row${hasRange ? " has-range" : " is-stepper-only"}`);
        row.dataset.cgqaControlKind = "slider";
        row.dataset.cgqaControlIndex = String(ctrl.controlIndex);
        row.dataset.cgqaControlLabel = ctrl.label || "";
        row.dataset.cgqaControlStep = String(ctrl.step);
        if (Number.isFinite(ctrl.min)) {
          row.dataset.cgqaControlMin = String(ctrl.min);
        }
        if (Number.isFinite(ctrl.max)) {
          row.dataset.cgqaControlMax = String(ctrl.max);
        }
        row.dataset.cgqaLastValue = ctrl.value || "";

        if (ctrl.label) {
          row.append(createElement("span", "cgqa-widget-control-label", ctrl.label));
        }

        const valueBox = createElement("div", "cgqa-widget-slider-value-box");
        const numVal = parseWidgetFiniteNumber(ctrl.value);
        const rangeVal = numVal !== null ? numVal : (Number.isFinite(ctrl.min) ? ctrl.min : 0);

        if (!hasRange) {
          const decBtn = createElement("button", "cgqa-widget-stepper-btn", "−");
          decBtn.type = "button";
          decBtn.dataset.cgqaStepDir = "-1";
          decBtn.setAttribute("aria-label", `${ctrl.label || "数值"} 减少`);
          decBtn.disabled = Boolean(ctrl.disabled || (Number.isFinite(ctrl.min) && numVal !== null && numVal <= ctrl.min));
          valueBox.append(decBtn);
        }

        const numInput = document.createElement("input");
        numInput.type = "text";
        numInput.inputMode = "decimal";
        numInput.className = "cgqa-widget-number-input";
        numInput.value = ctrl.value || "";
        numInput.disabled = Boolean(ctrl.disabled);
        numInput.setAttribute("aria-label", ctrl.label || "数值");
        valueBox.append(numInput);

        if (!hasRange) {
          const incBtn = createElement("button", "cgqa-widget-stepper-btn", "+");
          incBtn.type = "button";
          incBtn.dataset.cgqaStepDir = "1";
          incBtn.setAttribute("aria-label", `${ctrl.label || "数值"} 增加`);
          incBtn.disabled = Boolean(ctrl.disabled || (Number.isFinite(ctrl.max) && numVal !== null && numVal >= ctrl.max));
          valueBox.append(incBtn);
        }

        row.append(valueBox);

        if (hasRange) {
          const rangeWrap = createElement("div", "cgqa-widget-range-wrap");
          const rangeInput = document.createElement("input");
          rangeInput.type = "range";
          rangeInput.className = "cgqa-widget-range";
          rangeInput.min = String(ctrl.min);
          rangeInput.max = String(ctrl.max);
          rangeInput.step = String(ctrl.step);
          rangeInput.value = String(rangeVal);
          rangeInput.disabled = Boolean(ctrl.disabled);
          rangeInput.setAttribute("aria-label", ctrl.label || "滑动调节");
          rangeInput.style.setProperty("--cgqa-range-pct", `${computeRangePercent(rangeVal, ctrl.min, ctrl.max)}%`);
          rangeWrap.append(rangeInput);
          row.append(rangeWrap);
        }

        container.append(row);
        return;
      }

      if (ctrl.kind === "radiogroup") {
        const row = createElement("div", "cgqa-widget-control-row cgqa-widget-radio-row");
        row.dataset.cgqaControlKind = "radiogroup";
        row.dataset.cgqaControlIndex = String(ctrl.controlIndex);
        row.dataset.cgqaControlLabel = ctrl.label || "";
        if (ctrl.label) {
          row.append(createElement("span", "cgqa-widget-control-label", ctrl.label));
        }
        const group = createElement("div", "cgqa-widget-radio-group");
        group.setAttribute("role", "radiogroup");
        if (ctrl.label) {
          group.setAttribute("aria-label", ctrl.label);
        }
        ctrl.options.forEach((opt) => {
          const btn = createElement("button", `cgqa-widget-radio-btn${opt.selected ? " is-active" : ""}`, opt.label);
          btn.type = "button";
          btn.setAttribute("role", "radio");
          btn.setAttribute("aria-checked", opt.selected ? "true" : "false");
          btn.disabled = Boolean(ctrl.disabled || opt.disabled);
          btn.dataset.cgqaOptionIndex = String(opt.index);
          btn.dataset.cgqaOptionLabel = opt.label;
          group.append(btn);
        });
        row.append(group);
        container.append(row);
        return;
      }

      if (ctrl.kind === "actions") {
        const grid = createElement("div", "cgqa-widget-control-row cgqa-widget-action-grid");
        grid.setAttribute("role", "group");
        if (ctrl.label) {
          grid.setAttribute("aria-label", ctrl.label);
        }
        grid.dataset.cgqaControlKind = "actions";
        grid.dataset.cgqaControlIndex = String(ctrl.controlIndex);
        grid.dataset.cgqaControlLabel = ctrl.label || "";
        ctrl.options.forEach((opt) => {
          const cls = `cgqa-widget-action-btn${opt.selected ? " is-active" : ""}${opt.playing ? " is-playing" : ""}`;
          const btn = createElement("button", cls, opt.label);
          btn.type = "button";
          btn.disabled = Boolean(ctrl.disabled || opt.disabled);
          btn.dataset.cgqaOptionIndex = String(opt.index);
          btn.dataset.cgqaOptionLabel = opt.label;
          if (opt.selected || opt.playing) {
            btn.setAttribute("aria-pressed", "true");
          }
          grid.append(btn);
        });
        container.append(grid);
      }
    });

    return container;
  }

  function reconcileLiveWidgetControls(card, controls, enabled, options = {}) {
    if (!card) {
      return;
    }
    const forcedPlaying = options && options.forcedPlayingControl && typeof options.forcedPlayingControl === "object"
      ? options.forcedPlayingControl
      : null;
    const effectiveControls = forcedPlaying
      ? controls.map((ctrl) => {
        if (ctrl.kind !== "actions" || ctrl.controlIndex !== forcedPlaying.controlIndex) {
          return ctrl;
        }
        return {
          ...ctrl,
          options: (ctrl.options || []).map((opt) => (
            opt.index === forcedPlaying.optionIndex
              ? { ...opt, label: forcedPlaying.label || "Pause", playing: true, selected: true }
              : opt
          ))
        };
      })
      : controls;
    const existing = card.querySelector(":scope > .cgqa-widget-live-controls");
    if (!enabled || !Array.isArray(effectiveControls) || !effectiveControls.length) {
      if (existing) {
        existing.remove();
      }
      card.classList.remove("has-live-controls");
      return;
    }
    const nextSignature = getWidgetControlsStructureSignature(effectiveControls);
    if (!existing || existing.dataset.cgqaControlSignature !== nextSignature) {
      const fresh = buildLiveWidgetControlsElement(effectiveControls);
      if (existing) {
        existing.replaceWith(fresh);
      } else {
        card.append(fresh);
      }
      card.classList.add("has-live-controls");
      return;
    }

    const rows = Array.from(existing.querySelectorAll(":scope > .cgqa-widget-control-row"));
    effectiveControls.forEach((ctrl, index) => {
      const row = rows[index];
      if (!row) {
        return;
      }
      if (ctrl.kind === "slider") {
        row.dataset.cgqaControlStep = String(ctrl.step);
        if (Number.isFinite(ctrl.min)) {
          row.dataset.cgqaControlMin = String(ctrl.min);
        } else {
          delete row.dataset.cgqaControlMin;
        }
        if (Number.isFinite(ctrl.max)) {
          row.dataset.cgqaControlMax = String(ctrl.max);
        } else {
          delete row.dataset.cgqaControlMax;
        }
        row.dataset.cgqaLastValue = ctrl.value || "";
        delete row.dataset.cgqaLastSentValue;
        const numVal = parseWidgetFiniteNumber(ctrl.value);
        const rangeInput = row.querySelector(".cgqa-widget-range");
        const isDragging = Boolean(rangeInput && rangeInput.dataset.cgqaDragging === "true");
        if (rangeInput) {
          rangeInput.min = String(ctrl.min);
          rangeInput.max = String(ctrl.max);
          rangeInput.step = String(ctrl.step);
          rangeInput.disabled = Boolean(ctrl.disabled);
          if (!isDragging && numVal !== null) {
            rangeInput.value = String(numVal);
            rangeInput.style.setProperty("--cgqa-range-pct", `${computeRangePercent(numVal, ctrl.min, ctrl.max)}%`);
          }
        }
        const numInput = row.querySelector(".cgqa-widget-number-input");
        if (numInput) {
          numInput.disabled = Boolean(ctrl.disabled);
          if (!isDragging && document.activeElement !== numInput) {
            numInput.value = ctrl.value || "";
          }
        }
        const decBtn = row.querySelector(".cgqa-widget-stepper-btn[data-cgqa-step-dir='-1']");
        if (decBtn) {
          decBtn.disabled = Boolean(ctrl.disabled || (Number.isFinite(ctrl.min) && numVal !== null && numVal <= ctrl.min));
        }
        const incBtn = row.querySelector(".cgqa-widget-stepper-btn[data-cgqa-step-dir='1']");
        if (incBtn) {
          incBtn.disabled = Boolean(ctrl.disabled || (Number.isFinite(ctrl.max) && numVal !== null && numVal >= ctrl.max));
        }
        return;
      }

      if (ctrl.kind === "radiogroup") {
        const buttons = Array.from(row.querySelectorAll(".cgqa-widget-radio-btn"));
        ctrl.options.forEach((opt, optIdx) => {
          const btn = buttons[optIdx];
          if (!btn) {
            return;
          }
          btn.textContent = opt.label;
          btn.dataset.cgqaOptionIndex = String(opt.index);
          btn.dataset.cgqaOptionLabel = opt.label;
          btn.classList.toggle("is-active", Boolean(opt.selected));
          btn.setAttribute("aria-checked", opt.selected ? "true" : "false");
          btn.disabled = Boolean(ctrl.disabled || opt.disabled);
        });
        return;
      }

      if (ctrl.kind === "actions") {
        const buttons = Array.from(row.querySelectorAll(".cgqa-widget-action-btn"));
        ctrl.options.forEach((opt, optIdx) => {
          const btn = buttons[optIdx];
          if (!btn) {
            return;
          }
          btn.textContent = opt.label;
          btn.dataset.cgqaOptionIndex = String(opt.index);
          btn.dataset.cgqaOptionLabel = opt.label;
          btn.classList.toggle("is-active", Boolean(opt.selected));
          btn.classList.toggle("is-playing", Boolean(opt.playing));
          btn.disabled = Boolean(ctrl.disabled || opt.disabled);
          if (opt.selected || opt.playing) {
            btn.setAttribute("aria-pressed", "true");
          } else {
            btn.removeAttribute("aria-pressed");
          }
        });
      }
    });
    card.classList.add("has-live-controls");
  }

  function enhanceInteractiveWidget(card, options = {}) {
    if (!card) {
      return;
    }
    const interactiveWidgets = typeof options === "boolean" ? options : Boolean(options.interactiveWidgets);
    const interactiveWidgetControls = typeof options === "boolean" ? false : Boolean(options.interactiveWidgetControls);
    if (!card.querySelector(":scope > .cgqa-rich-widget-header")) {
      const widgetType = card.getAttribute("data-cgqa-widget-type") || "";
      const header = createElement("div", "cgqa-rich-widget-header");
      const badge = createElement("span", "cgqa-rich-widget-badge", formatWidgetTypeLabel(widgetType));
      header.append(badge);
      if (interactiveWidgets) {
        const openBtn = createElement("button", "cgqa-widget-open-btn");
        openBtn.type = "button";
        openBtn.title = "在主页面大屏打开原生可交互演示";
        openBtn.append(
          createSvgIcon("play", "cgqa-svg-icon cgqa-widget-open-icon"),
          createElement("span", "", "交互演示")
        );
        header.append(openBtn);
      }
      card.prepend(header);
    }
    const controls = readWidgetControlsFromCard(card);
    reconcileLiveWidgetControls(card, controls, interactiveWidgetControls);
  }

  function enhanceRenderedRichHtml(container, options = {}) {
    if (!container) {
      return;
    }
    const resolvableCitations = Boolean(options.resolvableCitations);
    const interactiveWidgets = Boolean(options.interactiveWidgets);
    const interactiveWidgetControls = Boolean(options.interactiveWidgetControls);
    container.querySelectorAll(".cgqa-rich-citation").forEach((pill) => {
      if (resolvableCitations && pill.tagName === "SPAN") {
        pill.classList.add("is-resolvable");
        pill.setAttribute("role", "button");
        pill.tabIndex = 0;
        if (!pill.title) {
          pill.title = "点击打开来源链接";
        }
      }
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
    Array.from(container.querySelectorAll(".cgqa-rich-widget")).forEach((card) => {
      enhanceInteractiveWidget(card, { interactiveWidgets, interactiveWidgetControls });
    });
    Array.from(container.querySelectorAll("pre")).forEach(enhanceCodeBlock);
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

  function buildSidebar(callbacks, buildOptions = {}) {
    const embedded = Boolean(buildOptions && buildOptions.embedded);
    const mountContainer = buildOptions && buildOptions.container || null;
    let colorScheme = String(buildOptions && buildOptions.colorScheme || "");
    let root = null;
    let input = null;
    let activeThreadId = "";
    let autoScrollMessages = true;
    let streamingFrame = 0;
    let pendingStreamingUpdate = null;
    let formattedStreamingTimer = 0;
    let deferredFormattedUpdate = null;
    let streamingRenderStates = new Map();
    let panelSize = null;
    let panelInteractions = null;
    let panelCleanup = null;
    let renderedPanel = null;
    let quoteView = null;
    let quoteState = createQuoteViewState();
    let replySourcePicker = null;
    let citationPopover = null;
    let widgetInteractionCleanups = [];
    const resolvableCitations = Boolean(callbacks && typeof callbacks.onOpenCitation === "function");
    const interactiveWidgets = Boolean(callbacks && typeof callbacks.onOpenInteractiveWidget === "function");
    const interactiveWidgetControls = Boolean(callbacks && typeof callbacks.onInteractWidget === "function");

    function removeOwnedPanel() {
      if (embedded) {
        if (root) {
          root.remove();
        }
        if (mountContainer) {
          mountContainer.querySelectorAll(".cgqa-root").forEach((node) => node.remove());
        }
        return;
      }
      removePanel();
    }

    // The floating runtime mutates message objects in place. Keep the last
    // presented values, independent of both those objects and port snapshots.
    function updateCurrentPanel(thread, reason) {
      if (!renderedPanel || !root?.isConnected || activeThreadId !== thread.threadId
        || reason === "open" || renderedPanel.quickAsk !== isQuickAskThread(thread)
        || renderedPanel.displayIndex !== thread.displayIndex || renderedPanel.quoteText !== thread.quoteText
        || renderedPanel.assistantLabel !== getAssistantLabel(callbacks, thread)) {
        return false;
      }
      const messages = getMessageScrollElement(root);
      // Quote panels prepend a blockquote inside this same scroll container.
      const rows = messages && Array.from(messages.children).filter((node) => node.classList.contains("cgqa-message"));
      const previous = renderedPanel.messages;
      const next = thread.messages || [];
      if (!rows || next.length < previous.length || rows.length !== previous.length) {
        return false;
      }
      const changes = [];
      next.forEach((message, index) => {
        const old = previous[index];
        if (old && old.role === message.role && old.status === message.status
          && old.createdAt === message.createdAt && old.content === message.content
          && old.contentFormat === message.contentFormat && old.html === message.html) {
          return;
        }
        const node = renderMessage(message, renderedPanel.assistantLabel, callbacks, thread.threadId, index);
        if (old) {
          restoreDisclosureStates(node, readDisclosureStates(rows[index]));
        }
        changes.push({ index, node });
      });

      const generating = hasGeneratingMessage(thread);
      const submitted = renderedPanel.submitted;
      const accepted = submitted && next[submitted.index]?.role === "user"
        && next[submitted.index].content === submitted.value.trim();
      if (accepted || reason === "send-rejected") {
        renderedPanel.submitted = null;
      }
      if (changes.length) {
        closeReplySourcePicker();
        closeCitationPopover();
        if (changes.some(({ index }) => previous[index]?.status === "generating")) {
          cancelPendingStreamingUpdate();
          clearStreamingRenderStates();
        }
        const scrollSnapshot = getMessageScrollSnapshot(messages);
        if (!previous.length) {
          messages.querySelector(":scope > .cgqa-empty")?.remove();
        }
        changes.forEach(({ index, node }) => {
          const old = rows[index];
          if (old) {
            old.replaceWith(node);
          } else {
            messages.append(node);
          }
          previous[index] = { ...next[index] };
        });
        // A reconnect can deliver the accepted question in a sync snapshot
        // without the original send event. Never clear an unrelated draft.
        if (accepted && input.value === submitted.value) {
          input.value = "";
          autoResizeInput(input);
        }
        renderedPanel.setGenerating(generating);
        applyMessageScrollState(messages, scrollSnapshot, {
          sameThread: true,
          reason,
          shouldAutoScroll: autoScrollMessages,
          onAutoScrollChange: (enabled) => { autoScrollMessages = enabled; }
        });
        syncCurrentMessageScrollStatus();
      } else if (reason === "send-rejected" || reason === "sync") {
        renderedPanel.setGenerating(generating);
      }
      if (callbacks.getReplyStyle) {
        updateReplyStyle(callbacks.getReplyStyle());
      }
      return true;
    }

    function render(thread, options = {}) {
      if (thread && updateCurrentPanel(thread, options.reason || "update")) {
        return;
      }
      clearPanelInteractions();
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      if (!thread) {
        removeOwnedPanel();
        root = null;
        input = null;
        activeThreadId = "";
        autoScrollMessages = true;
        panelSize = null;
        quoteState = createQuoteViewState();
        clearProgrammaticScrollReset();
        return;
      }

      const previousMessages = root && root.querySelector(".cgqa-messages");
      const previousInput = root && root.querySelector(".cgqa-input");
      const shouldPreserveInput = Boolean(options.preserveInput && previousInput && activeThreadId === thread.threadId);
      const preservedInputValue = shouldPreserveInput ? previousInput.value : "";
      const preservedInputFocused = Boolean(shouldPreserveInput && document.activeElement === previousInput);
      const preservedSelectionStart = preservedInputFocused && Number.isInteger(previousInput.selectionStart)
        ? previousInput.selectionStart
        : null;
      const preservedSelectionEnd = preservedInputFocused && Number.isInteger(previousInput.selectionEnd)
        ? previousInput.selectionEnd
        : null;
      const preservedSelectionDirection = preservedInputFocused && typeof previousInput.selectionDirection === "string"
        ? previousInput.selectionDirection
        : undefined;
      const preservedInputScrollTop = shouldPreserveInput && Number.isFinite(previousInput.scrollTop)
        ? previousInput.scrollTop
        : 0;
      const scrollSnapshot = getMessageScrollSnapshot(previousMessages);
      const sameThread = activeThreadId === thread.threadId;
      const reason = options.reason || "update";
      const disclosureStates = new Map();
      if (sameThread && reason !== "open" && previousMessages) {
        previousMessages.querySelectorAll(".cgqa-message").forEach((message) => {
          disclosureStates.set(message.dataset.messageIndex, readDisclosureStates(message));
        });
      }
      if (!sameThread || reason === "open") {
        autoScrollMessages = true;
        panelSize = null;
        quoteState = createQuoteViewState();
      }

      const panelView = createPanel(callbacks, thread, {
        embedded,
        container: mountContainer,
        colorScheme,
        quoteState,
        onSubmit: (value) => {
          renderedPanel.submitted = { index: renderedPanel.messages.length, value };
        },
        onQuoteLayoutChange: () => {
          autoScrollMessages = isMessageScrollNearBottom(getMessageScrollElement(root));
          syncCurrentMessageScrollStatus();
        },
        onRequestMessageScrollToBottom: requestMessageScrollToBottom
      });
      root = panelView.root;
      renderedPanel = {
        quickAsk: isQuickAskThread(thread),
        displayIndex: thread.displayIndex,
        quoteText: thread.quoteText,
        assistantLabel: getAssistantLabel(callbacks, thread),
        messages: (thread.messages || []).map((message) => ({ ...message })),
        submitted: null,
        setGenerating: panelView.setGenerating
      };
      quoteView = panelView.quoteView;
      panelCleanup = panelView.cleanup || null;
      input = root.querySelector(".cgqa-input");
      if (preservedInputValue && input && !input.disabled) {
        input.value = preservedInputValue;
        const send = root.querySelector(".cgqa-send-button");
        updateSendState(input, send, root.dataset.cgqaInputDisabled === "true");
      }
      activeThreadId = thread.threadId;
      if (!embedded) {
        syncPanelToViewport(root, panelSize || getDefaultPanelSize());
      }
      autoResizeInput(input);
      if (preservedInputScrollTop > 0 && input) {
        input.scrollTop = preservedInputScrollTop;
      }
      syncQuoteView();
      if (preservedInputFocused && input && !input.disabled && root.dataset.cgqaInputDisabled !== "true") {
        input.focus({ preventScroll: true });
        if (preservedSelectionStart !== null && preservedSelectionEnd !== null && typeof input.setSelectionRange === "function") {
          try {
            input.setSelectionRange(preservedSelectionStart, preservedSelectionEnd, preservedSelectionDirection);
          } catch (_error) {
            // Ignore selection range errors on unsupported inputs.
          }
        }
      }
      if (!embedded) {
        panelInteractions = bindPanelInteractions(root, (size) => {
          panelSize = size;
          autoResizeInput(input);
          syncQuoteView();
          syncCurrentMessageScrollStatus();
        });
      }
      const messages = root.querySelector(".cgqa-messages");
      messages.querySelectorAll(".cgqa-message").forEach((message) => {
        restoreDisclosureStates(message, disclosureStates.get(message.dataset.messageIndex));
      });
      bindMessageScrollState(messages);
      bindCitationInteractions(messages, thread.threadId);
      bindWidgetInteractions(messages, thread.threadId);
      applyMessageScrollState(messages, scrollSnapshot, {
        sameThread,
        reason,
        shouldAutoScroll: autoScrollMessages,
        onAutoScrollChange: (enabled) => {
          autoScrollMessages = enabled;
        }
      });
      syncCurrentMessageScrollStatus();
    }

    function requestMessageScrollToBottom() {
      const messages = getMessageScrollElement(root);
      autoScrollMessages = true;
      if (messages) {
        scrollMessagesToBottom(messages);
        syncCurrentMessageScrollStatus();
      }
    }

    function focusInput() {
      if (!input) {
        return;
      }
      if (root && root.dataset.cgqaInputDisabled === "true") {
        return;
      }
      input.disabled = false;
      input.focus();
    }

    function isOpen() {
      return Boolean(root && root.isConnected);
    }

    function updateReplyStyle(replyStyle) {
      if (!root || !root.isConnected) {
        return;
      }
      const control = root.querySelector(".cgqa-reply-style");
      if (control) {
        updateReplyStyleControl(control, replyStyle);
      }
    }

    function updateStreamingMessage(threadId, messageIndex, update) {
      if (!root || !root.isConnected || threadId !== activeThreadId) {
        return false;
      }
      pendingStreamingUpdate = {
        threadId,
        messageIndex,
        ...normalizeStreamingUpdate(update)
      };
      const presented = renderedPanel?.messages[messageIndex];
      if (presented && presented.status === "generating") {
        presented.content = pendingStreamingUpdate.text;
        presented.html = pendingStreamingUpdate.html;
        presented.contentFormat = presented.html ? "html" : "text";
      }
      if (streamingFrame) {
        return true;
      }
      streamingFrame = requestAnimationFrame(() => {
        streamingFrame = 0;
        const update = pendingStreamingUpdate;
        pendingStreamingUpdate = null;
        if (update) {
          applyStreamingMessageUpdate(update);
        }
      });
      return true;
    }

    function setColorScheme(nextScheme) {
      colorScheme = String(nextScheme || "").trim().toLowerCase();
      if (root && root.dataset) {
        if (colorScheme === "dark" || colorScheme === "light") {
          root.dataset.cgqaColorScheme = colorScheme;
        } else {
          delete root.dataset.cgqaColorScheme;
        }
      }
    }

    function handleResize() {
      closeReplySourcePicker();
      closeCitationPopover();
      if (root && root.isConnected) {
        if (!embedded && panelInteractions) {
          panelInteractions.cancel();
          syncPanelToViewport(root, panelSize || getDefaultPanelSize());
        }
        autoResizeInput(input);
        syncQuoteView();
        syncCurrentMessageScrollStatus();
      }
    }

    function destroy() {
      window.removeEventListener("resize", handleResize);
      clearPanelInteractions();
      cancelPendingStreamingUpdate();
      clearStreamingRenderStates();
      clearProgrammaticScrollReset();
      removeOwnedPanel();
      root = null;
      input = null;
      activeThreadId = "";
      autoScrollMessages = true;
      panelSize = null;
      quoteState = createQuoteViewState();
    }

    function clearPanelInteractions() {
      renderedPanel = null;
      closeReplySourcePicker();
      closeCitationPopover();
      if (panelCleanup) {
        panelCleanup();
        panelCleanup = null;
      }
      if (quoteView) {
        quoteView.destroy();
        quoteView = null;
      }
      if (panelInteractions) {
        panelInteractions.destroy();
        panelInteractions = null;
      }
      widgetInteractionCleanups.splice(0).forEach((cleanup) => {
        try {
          cleanup();
        } catch (_error) {
          // Ignore widget interaction cleanup errors.
        }
      });
    }

    function syncQuoteView() {
      if (quoteView) {
        quoteView.sync();
      }
    }

    function closeReplySourcePicker(restoreFocus = false) {
      const picker = replySourcePicker;
      if (!picker) {
        return;
      }
      replySourcePicker = null;
      document.removeEventListener("pointerdown", picker.onOutsidePointer, true);
      document.removeEventListener("keydown", picker.onEscape, true);
      picker.dialog.remove();
      if (restoreFocus && picker.previousFocus?.isConnected) {
        picker.previousFocus.focus({preventScroll: true});
      }
    }

    function showReplySourcePicker(threadId, sources, onChoose) {
      closeReplySourcePicker();
      if (!root?.isConnected || threadId !== activeThreadId || !sources.length) {
        return false;
      }
      const panel = root;
      const previousFocus = document.activeElement;
      if (quoteView) {
        quoteView.close({ restoreFocus: false });
      }
      const dialog = createElement("section", "cgqa-reply-source-picker");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-label", "选择对应的图片");
      const header = createElement("header", "cgqa-reply-source-header");
      header.append(createElement("strong", "", "选择对应的图片"));
      const close = createElement("button", "cgqa-icon-button", "×");
      close.type = "button";
      close.setAttribute("aria-label", "关闭图片选择");
      close.addEventListener("click", () => closeReplySourcePicker(true));
      header.append(close);
      const description = createElement("p", "cgqa-reply-source-description", "主页面提问已不可用，请选中这次生成的图片。");
      const choices = createElement("div", "cgqa-reply-source-choices");
      sources.forEach((source) => {
        const choice = createElement("button", "cgqa-reply-source-choice");
        choice.type = "button";
        const preview = createElement("div", "cgqa-message-html cgqa-reply-source-preview");
        preview.innerHTML = CGQASanitize.sanitizeMessageHtml(source.html || "");
        const image = preview.querySelector("img");
        if (image) {
          image.loading = "eager";
          preview.replaceChildren(image);
        } else {
          preview.textContent = source.text || "图片预览";
        }
        choice.append(preview, createElement("span", "cgqa-reply-source-label", "使用这张图片"));
        choice.addEventListener("click", () => {
          if (replySourcePicker?.dialog !== dialog || root !== panel || activeThreadId !== threadId) {
            return;
          }
          closeReplySourcePicker();
          onChoose(source.key);
        });
        choices.append(choice);
      });
      const onOutsidePointer = (event) => {
        if (!dialog.contains(event.target)) closeReplySourcePicker();
      };
      const onEscape = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeReplySourcePicker(true);
        }
      };
      dialog.append(header, description, choices);
      dialog.style.setProperty("--cgqa-reply-source-top", `${panel.querySelector(".cgqa-panel-header").offsetHeight + 8}px`);
      panel.append(dialog);
      replySourcePicker = {dialog, previousFocus, onOutsidePointer, onEscape};
      document.addEventListener("pointerdown", onOutsidePointer, true);
      document.addEventListener("keydown", onEscape, true);
      choices.querySelector("button").focus({preventScroll: true});
      return true;
    }

    function closeCitationPopover(restoreFocus = false) {
      const active = citationPopover;
      if (!active) {
        return;
      }
      citationPopover = null;
      document.removeEventListener("pointerdown", active.onOutsidePointer, true);
      document.removeEventListener("keydown", active.onEscape, true);
      active.dialog.remove();
      if (restoreFocus && active.previousFocus && active.previousFocus.isConnected) {
        active.previousFocus.focus({ preventScroll: true });
      }
    }

    function showCitationSourcesPopover(threadId, messageIndex, citationIndex, links, anchorPill = null) {
      closeCitationPopover();
      if (!root || !root.isConnected || threadId !== activeThreadId || !Array.isArray(links) || !links.length) {
        return false;
      }
      const panel = root;
      const previousFocus = document.activeElement;
      if (quoteView) {
        quoteView.close({ restoreFocus: false });
      }
      closeReplySourcePicker();

      let anchor = anchorPill && anchorPill.isConnected ? anchorPill : null;
      if (!anchor && Number.isInteger(messageIndex)) {
        const msgEl = panel.querySelector(`.cgqa-message[data-message-index='${messageIndex}']`);
        const pills = msgEl ? msgEl.querySelectorAll(".cgqa-rich-citation") : [];
        if (Number.isInteger(citationIndex) && citationIndex >= 0 && citationIndex < pills.length) {
          anchor = pills[citationIndex];
        }
      }

      const dialog = createElement("section", "cgqa-citation-popover");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-label", "引用来源链接");
      const header = createElement("header", "cgqa-citation-popover-header");
      header.append(createElement("strong", "cgqa-citation-popover-title", `引用来源 (${links.length})`));
      const close = createElement("button", "cgqa-icon-button", "×");
      close.type = "button";
      close.setAttribute("aria-label", "关闭来源列表");
      close.addEventListener("click", () => closeCitationPopover(true));
      header.append(close);

      const list = createElement("div", "cgqa-citation-popover-list");
      links.forEach((item) => {
        if (!item || !/^https?:\/\//i.test(item.href || "")) {
          return;
        }
        const link = createElement("a", "cgqa-citation-popover-link");
        link.href = item.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        const titleEl = createElement("span", "cgqa-citation-popover-item-title", item.title || item.domain || item.href);
        const domainEl = createElement("span", "cgqa-citation-popover-item-domain", item.domain || item.href);
        link.append(titleEl, domainEl);
        link.addEventListener("click", () => {
          closeCitationPopover(false);
        });
        list.append(link);
      });
      if (!list.childElementCount) {
        return false;
      }

      const onOutsidePointer = (event) => {
        if (!dialog.contains(event.target) && (!anchor || !anchor.contains(event.target))) {
          closeCitationPopover();
        }
      };
      const onEscape = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          closeCitationPopover(true);
        }
      };

      dialog.append(header, list);
      panel.append(dialog);

      const panelRect = panel.getBoundingClientRect();
      const headerHeight = panel.querySelector(".cgqa-panel-header")?.offsetHeight || 56;
      const dialogRect = dialog.getBoundingClientRect();
      let top = headerHeight + 8;
      if (anchor) {
        const anchorRect = anchor.getBoundingClientRect();
        const belowTop = anchorRect.bottom - panelRect.top + 6;
        const aboveTop = anchorRect.top - panelRect.top - dialogRect.height - 6;
        if (belowTop + dialogRect.height <= panelRect.height - 12) {
          top = belowTop;
        } else if (aboveTop >= headerHeight + 4) {
          top = aboveTop;
        } else {
          top = Math.max(headerHeight + 6, Math.min(belowTop, panelRect.height - dialogRect.height - 12));
        }
      }
      dialog.style.setProperty("--cgqa-citation-popover-top", `${Math.round(top)}px`);

      citationPopover = { dialog, previousFocus, onOutsidePointer, onEscape };
      document.addEventListener("pointerdown", onOutsidePointer, true);
      document.addEventListener("keydown", onEscape, true);
      const firstLink = list.querySelector("a");
      if (firstLink) {
        firstLink.focus({ preventScroll: true });
      }
      return true;
    }

    function bindCitationInteractions(messages, threadId) {
      if (!messages || !resolvableCitations) {
        return;
      }
      const activate = async (event) => {
        const pill = event.target && event.target.closest ? event.target.closest("span.cgqa-rich-citation.is-resolvable") : null;
        if (!pill || !messages.contains(pill) || pill.classList.contains("is-loading")) {
          return;
        }
        const messageEl = pill.closest(".cgqa-message[data-message-index]");
        const htmlBody = pill.closest(".cgqa-message-html");
        if (!messageEl || !htmlBody) {
          return;
        }
        const messageIndex = Number(messageEl.dataset.messageIndex);
        if (!Number.isInteger(messageIndex)) {
          return;
        }
        const allPills = [...htmlBody.querySelectorAll(".cgqa-rich-citation")];
        const citationIndex = allPills.indexOf(pill);
        const label = String(pill.textContent || "").replace(/\s+/g, " ").trim();
        event.preventDefault();
        event.stopPropagation();
        pill.classList.add("is-loading");
        try {
          const result = await callbacks.onOpenCitation(threadId, messageIndex, {
            citationIndex,
            label
          });
          if (!root || !root.isConnected || activeThreadId !== threadId) {
            return;
          }
          if (result && result.ok && Array.isArray(result.links) && result.links.length > 1 && !result.opened) {
            showCitationSourcesPopover(threadId, messageIndex, citationIndex, result.links, pill);
          }
        } finally {
          if (pill.isConnected) {
            pill.classList.remove("is-loading");
          }
        }
      };
      messages.addEventListener("click", activate);
      messages.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          activate(event);
        }
      });
    }

    function resolveWidgetContextFromElement(targetEl) {
      const widgetEl = targetEl && targetEl.closest ? targetEl.closest(".cgqa-rich-widget") : null;
      const messageEl = targetEl && targetEl.closest ? targetEl.closest(".cgqa-message[data-message-index]") : null;
      const htmlBody = targetEl && targetEl.closest ? targetEl.closest(".cgqa-message-html") : null;
      if (!widgetEl || !messageEl || !htmlBody) {
        return null;
      }
      const messageIndex = Number(messageEl.dataset.messageIndex);
      if (!Number.isInteger(messageIndex)) {
        return null;
      }
      const attrIndex = Number(widgetEl.getAttribute("data-cgqa-widget-index"));
      const allWidgets = [...htmlBody.querySelectorAll(".cgqa-rich-widget")];
      const widgetIndex = Number.isInteger(attrIndex) && attrIndex >= 0 ? attrIndex : allWidgets.indexOf(widgetEl);
      const widgetType = widgetEl.getAttribute("data-cgqa-widget-type") || "";
      return {
        widgetEl,
        messageEl,
        htmlBody,
        messageIndex,
        widgetInfo: { widgetIndex, widgetType }
      };
    }

    function updateInteractiveWidget(threadId, messageIndex, widgetIndex, nextWidgetHtml, options = {}) {
      if (!root || !root.isConnected || threadId !== activeThreadId || !Number.isInteger(messageIndex)) {
        return false;
      }
      const messages = root.querySelector(".cgqa-messages");
      const body = getMessageBodyByIndex(messages, messageIndex);
      const htmlBody = body && body.querySelector(".cgqa-message-html");
      if (!htmlBody) {
        return false;
      }
      const allWidgets = [...htmlBody.querySelectorAll(".cgqa-rich-widget")];
      let targetCard = allWidgets.find((card) => Number(card.getAttribute("data-cgqa-widget-index")) === widgetIndex) || null;
      if (!targetCard && Number.isInteger(widgetIndex) && widgetIndex >= 0 && widgetIndex < allWidgets.length) {
        targetCard = allWidgets[widgetIndex];
      }
      if (!targetCard) {
        return false;
      }
      const safeHtml = options.sanitized
        ? String(nextWidgetHtml || "")
        : (globalThis.CGQASanitize && typeof CGQASanitize.sanitizeMessageHtml === "function"
          ? CGQASanitize.sanitizeMessageHtml(nextWidgetHtml)
          : "");
      if (!safeHtml) {
        return false;
      }
      const temp = document.createElement("div");
      temp.innerHTML = safeHtml;
      const incomingCard = temp.querySelector(".cgqa-rich-widget");
      if (!incomingCard) {
        return false;
      }

      const incomingType = incomingCard.getAttribute("data-cgqa-widget-type");
      if (incomingType) {
        targetCard.setAttribute("data-cgqa-widget-type", incomingType);
      }
      const header = targetCard.querySelector(":scope > .cgqa-rich-widget-header");
      const badge = header && header.querySelector(".cgqa-rich-widget-badge");
      if (badge && incomingType) {
        badge.textContent = formatWidgetTypeLabel(incomingType);
      }

      const nextStage = incomingCard.querySelector(":scope > .cgqa-rich-widget-stage, :scope > .cgqa-rich-placeholder");
      const currentStage = targetCard.querySelector(":scope > .cgqa-rich-widget-stage, :scope > .cgqa-rich-placeholder");
      if (nextStage) {
        if (currentStage) {
          currentStage.replaceWith(nextStage);
        } else if (header) {
          header.after(nextStage);
        } else {
          targetCard.prepend(nextStage);
        }
      }

      const syncOptionalSection = (selector, anchorAfter) => {
        const nextNode = incomingCard.querySelector(`:scope > ${selector}`);
        const currentNode = targetCard.querySelector(`:scope > ${selector}`);
        if (nextNode) {
          if (currentNode) {
            currentNode.replaceWith(nextNode);
          } else if (anchorAfter && anchorAfter.parentNode === targetCard) {
            anchorAfter.after(nextNode);
          } else {
            const liveControls = targetCard.querySelector(":scope > .cgqa-widget-live-controls");
            if (liveControls) {
              targetCard.insertBefore(nextNode, liveControls);
            } else {
              targetCard.append(nextNode);
            }
          }
          return nextNode;
        }
        if (currentNode) {
          currentNode.remove();
        }
        return anchorAfter;
      };

      let anchor = targetCard.querySelector(":scope > .cgqa-rich-widget-stage, :scope > .cgqa-rich-placeholder") || header;
      anchor = syncOptionalSection(".cgqa-rich-widget-caption", anchor);
      anchor = syncOptionalSection(".cgqa-rich-widget-controls", anchor);
      syncOptionalSection(".cgqa-rich-widget-meta", anchor);

      const nextControls = readWidgetControlsFromCard(targetCard);
      const isGeneratingMessage = Boolean(body && body.classList.contains("is-generating"));
      reconcileLiveWidgetControls(targetCard, nextControls, interactiveWidgetControls && !isGeneratingMessage, {
        forcedPlayingControl: options.forcedPlayingControl || null
      });
      if (typeof options.playing === "boolean") {
        targetCard.dataset.cgqaWidgetPlaying = options.playing ? "true" : "false";
      }
      syncCurrentMessageScrollStatus();
      return true;
    }

    function bindWidgetInteractions(messages, threadId) {
      if (!messages || (!interactiveWidgets && !interactiveWidgetControls)) {
        return;
      }

      const sliderStates = new WeakMap();
      const activeTimers = new Set();

      const clearSliderStateTimer = (sliderState) => {
        if (sliderState && sliderState.timer) {
          clearTimeout(sliderState.timer);
          activeTimers.delete(sliderState.timer);
          sliderState.timer = 0;
        }
      };

      const dispatchSliderValue = (row, rawValue, immediate = false) => {
        if (!interactiveWidgetControls || !row) {
          return;
        }
        const ctx = resolveWidgetContextFromElement(row);
        if (!ctx) {
          return;
        }
        const controlIndex = Number(row.dataset.cgqaControlIndex);
        const controlLabel = row.dataset.cgqaControlLabel || "";
        const valueStr = String(rawValue ?? "").trim();
        if (!valueStr) {
          return;
        }
        let sliderState = sliderStates.get(row);
        if (!sliderState) {
          sliderState = { timer: 0, pendingValue: "" };
          sliderStates.set(row, sliderState);
        }
        const sendNow = (val) => {
          if (val === row.dataset.cgqaLastSentValue && val === row.dataset.cgqaLastValue) {
            return;
          }
          if (!immediate && val === row.dataset.cgqaLastSentValue) {
            return;
          }
          row.dataset.cgqaLastSentValue = val;
          callbacks.onInteractWidget(threadId, ctx.messageIndex, ctx.widgetInfo, {
            kind: "slider",
            controlIndex: Number.isInteger(controlIndex) ? controlIndex : 0,
            controlLabel,
            value: val
          });
        };
        if (immediate) {
          clearSliderStateTimer(sliderState);
          sliderState.pendingValue = "";
          sendNow(valueStr);
          return;
        }
        sliderState.pendingValue = valueStr;
        if (sliderState.timer) {
          return;
        }
        const timerId = setTimeout(() => {
          activeTimers.delete(timerId);
          sliderState.timer = 0;
          if (!row.isConnected) {
            return;
          }
          const nextVal = sliderState.pendingValue;
          sliderState.pendingValue = "";
          if (nextVal) {
            sendNow(nextVal);
          }
        }, 40);
        sliderState.timer = timerId;
        activeTimers.add(timerId);
      };

      const commitNumericRowValue = (row, rawText, immediate = true) => {
        const parsed = parseWidgetFiniteNumber(rawText);
        const numInput = row.querySelector(".cgqa-widget-number-input");
        const rangeInput = row.querySelector(".cgqa-widget-range");
        if (parsed === null) {
          if (numInput) {
            numInput.value = row.dataset.cgqaLastValue || "";
          }
          return;
        }
        const min = parseWidgetFiniteNumber(row.dataset.cgqaControlMin);
        const max = parseWidgetFiniteNumber(row.dataset.cgqaControlMax);
        const step = parseWidgetFiniteNumber(row.dataset.cgqaControlStep) || 1;
        let clamped = parsed;
        if (min !== null && clamped < min) {
          clamped = min;
        }
        if (max !== null && clamped > max) {
          clamped = max;
        }
        const formatted = formatWidgetSliderValue(clamped, step);
        if (numInput) {
          numInput.value = formatted;
        }
        if (rangeInput) {
          rangeInput.value = formatted;
          rangeInput.style.setProperty("--cgqa-range-pct", `${computeRangePercent(clamped, min, max)}%`);
        }
        dispatchSliderValue(row, formatted, immediate);
      };

      const onWindowPointerRelease = () => {
        messages.querySelectorAll(".cgqa-widget-range[data-cgqa-dragging='true']").forEach((range) => {
          delete range.dataset.cgqaDragging;
        });
      };
      window.addEventListener("pointerup", onWindowPointerRelease, true);
      window.addEventListener("pointercancel", onWindowPointerRelease, true);
      widgetInteractionCleanups.push(() => {
        window.removeEventListener("pointerup", onWindowPointerRelease, true);
        window.removeEventListener("pointercancel", onWindowPointerRelease, true);
        activeTimers.forEach((timerId) => clearTimeout(timerId));
        activeTimers.clear();
      });

      messages.addEventListener("click", (event) => {
        const openButton = interactiveWidgets && event.target && event.target.closest
          ? event.target.closest(".cgqa-widget-open-btn")
          : null;
        if (openButton && messages.contains(openButton) && !openButton.disabled) {
          const ctx = resolveWidgetContextFromElement(openButton);
          if (!ctx) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          callbacks.onOpenInteractiveWidget(threadId, ctx.messageIndex, ctx.widgetInfo);
          return;
        }

        if (!interactiveWidgetControls) {
          return;
        }

        const actionBtn = event.target && event.target.closest ? event.target.closest(".cgqa-widget-action-btn") : null;
        if (actionBtn && messages.contains(actionBtn) && !actionBtn.disabled) {
          const row = actionBtn.closest(".cgqa-widget-action-grid");
          const ctx = resolveWidgetContextFromElement(actionBtn);
          if (!row || !ctx) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          callbacks.onInteractWidget(threadId, ctx.messageIndex, ctx.widgetInfo, {
            kind: "action",
            controlIndex: Number(row.dataset.cgqaControlIndex) || 0,
            controlLabel: row.dataset.cgqaControlLabel || "",
            optionIndex: Number(actionBtn.dataset.cgqaOptionIndex) || 0,
            optionLabel: actionBtn.dataset.cgqaOptionLabel || ""
          });
          return;
        }

        const radioBtn = event.target && event.target.closest ? event.target.closest(".cgqa-widget-radio-btn") : null;
        if (radioBtn && messages.contains(radioBtn) && !radioBtn.disabled) {
          const row = radioBtn.closest(".cgqa-widget-radio-row");
          const ctx = resolveWidgetContextFromElement(radioBtn);
          if (!row || !ctx) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          row.querySelectorAll(".cgqa-widget-radio-btn").forEach((btn) => {
            const active = btn === radioBtn;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-checked", active ? "true" : "false");
          });
          callbacks.onInteractWidget(threadId, ctx.messageIndex, ctx.widgetInfo, {
            kind: "radio",
            controlIndex: Number(row.dataset.cgqaControlIndex) || 0,
            controlLabel: row.dataset.cgqaControlLabel || "",
            optionIndex: Number(radioBtn.dataset.cgqaOptionIndex) || 0,
            optionLabel: radioBtn.dataset.cgqaOptionLabel || ""
          });
          return;
        }

        const stepperBtn = event.target && event.target.closest ? event.target.closest(".cgqa-widget-stepper-btn") : null;
        if (stepperBtn && messages.contains(stepperBtn) && !stepperBtn.disabled) {
          const row = stepperBtn.closest(".cgqa-widget-slider-row");
          if (!row) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          const numInput = row.querySelector(".cgqa-widget-number-input");
          const current = parseWidgetFiniteNumber(numInput ? numInput.value : row.dataset.cgqaLastValue) ?? 0;
          const step = parseWidgetFiniteNumber(row.dataset.cgqaControlStep) || 1;
          const dir = Number(stepperBtn.dataset.cgqaStepDir) < 0 ? -1 : 1;
          commitNumericRowValue(row, current + dir * step, true);
        }
      });

      if (!interactiveWidgetControls) {
        return;
      }

      messages.addEventListener("pointerdown", (event) => {
        const range = event.target && event.target.closest ? event.target.closest(".cgqa-widget-range") : null;
        if (range && messages.contains(range) && !range.disabled) {
          range.dataset.cgqaDragging = "true";
        }
      });

      messages.addEventListener("input", (event) => {
        const range = event.target && event.target.closest ? event.target.closest(".cgqa-widget-range") : null;
        if (!range || !messages.contains(range) || range.disabled) {
          return;
        }
        const row = range.closest(".cgqa-widget-slider-row");
        if (!row) {
          return;
        }
        const val = parseWidgetFiniteNumber(range.value);
        const min = parseWidgetFiniteNumber(range.min);
        const max = parseWidgetFiniteNumber(range.max);
        const step = parseWidgetFiniteNumber(row.dataset.cgqaControlStep) || 1;
        const formatted = val !== null ? formatWidgetSliderValue(val, step) : range.value;
        range.style.setProperty("--cgqa-range-pct", `${computeRangePercent(val, min, max)}%`);
        const numInput = row.querySelector(".cgqa-widget-number-input");
        if (numInput) {
          numInput.value = formatted;
        }
        dispatchSliderValue(row, formatted, false);
      });

      messages.addEventListener("change", (event) => {
        const range = event.target && event.target.closest ? event.target.closest(".cgqa-widget-range") : null;
        if (range && messages.contains(range) && !range.disabled) {
          delete range.dataset.cgqaDragging;
          const row = range.closest(".cgqa-widget-slider-row");
          if (row) {
            const val = parseWidgetFiniteNumber(range.value);
            const step = parseWidgetFiniteNumber(row.dataset.cgqaControlStep) || 1;
            const formatted = val !== null ? formatWidgetSliderValue(val, step) : range.value;
            dispatchSliderValue(row, formatted, true);
          }
          return;
        }
        const numInput = event.target && event.target.closest ? event.target.closest(".cgqa-widget-number-input") : null;
        if (numInput && messages.contains(numInput) && !numInput.disabled) {
          const row = numInput.closest(".cgqa-widget-slider-row");
          if (row) {
            commitNumericRowValue(row, numInput.value, true);
          }
        }
      });

      messages.addEventListener("keydown", (event) => {
        const liveCtrl = event.target && event.target.closest ? event.target.closest(".cgqa-widget-live-controls") : null;
        if (!liveCtrl || !messages.contains(liveCtrl)) {
          return;
        }
        event.stopPropagation();
        if (event.key === "Enter" && event.target.classList && event.target.classList.contains("cgqa-widget-number-input")) {
          const row = event.target.closest(".cgqa-widget-slider-row");
          if (row) {
            event.preventDefault();
            commitNumericRowValue(row, event.target.value, true);
            event.target.blur();
          }
        }
      });
    }

    window.addEventListener("resize", handleResize);

    return { render, focusInput, isOpen, updateReplyStyle, updateStreamingMessage, updateInteractiveWidget, showReplySourcePicker, showCitationSourcesPopover, setColorScheme, destroy };

    function bindMessageScrollState(messages) {
      if (!messages) {
        return;
      }
      messages.addEventListener("scroll", () => {
        if (messages.dataset.cgqaProgrammaticScroll === "true") {
          return;
        }
        autoScrollMessages = isMessageScrollNearBottom(messages);
      }, { passive: true });
      // Images can change message height after the HTML snapshot is rendered.
      // These listeners belong to this message container and leave with it.
      messages.addEventListener("load", () => {
        if (autoScrollMessages) {
          scrollMessagesToBottom(messages);
        }
        syncCurrentMessageScrollStatus();
      }, true);
      messages.addEventListener("toggle", syncCurrentMessageScrollStatus, true);
    }

    function applyStreamingMessageUpdate(update) {
      if (!root || !root.isConnected || update.threadId !== activeThreadId) {
        return;
      }
      const messages = root.querySelector(".cgqa-messages");
      const body = getMessageBodyByIndex(messages, update.messageIndex);
      if (!body) {
        return;
      }
      applyMixedStreamingMessageUpdate(body, update);
      if (autoScrollMessages) {
        scrollMessagesToBottom(messages);
      }
      syncCurrentMessageScrollStatus();
    }

    function syncCurrentMessageScrollStatus() {
      if (!root || !root.isConnected) {
        return;
      }
      const messages = root.querySelector(".cgqa-messages");
      const status = root.querySelector(".cgqa-message-scroll-status");
      updateMessageScrollStatus(messages, status, root.dataset.cgqaInputDisabled === "true");
    }

    function cancelPendingStreamingUpdate() {
      if (streamingFrame) {
        cancelAnimationFrame(streamingFrame);
        streamingFrame = 0;
      }
      pendingStreamingUpdate = null;
      clearFormattedStreamingUpdate();
    }

    function clearFormattedStreamingUpdate() {
      if (formattedStreamingTimer) {
        clearTimeout(formattedStreamingTimer);
        formattedStreamingTimer = 0;
      }
      deferredFormattedUpdate = null;
    }

    function deferFormattedStreamingUpdate(update, state) {
      deferredFormattedUpdate = update;
      if (formattedStreamingTimer) {
        return;
      }
      const delay = state.lastFormattedAt
        ? Math.max(0, STREAM_FORMAT_MIN_INTERVAL_MS - (Date.now() - state.lastFormattedAt))
        : STREAM_FORMAT_MIN_INTERVAL_MS;
      formattedStreamingTimer = setTimeout(() => {
        formattedStreamingTimer = 0;
        const next = deferredFormattedUpdate;
        deferredFormattedUpdate = null;
        if (next) {
          applyStreamingMessageUpdate({ ...next, forceFormatted: true });
        }
      }, delay);
    }

    function clearStreamingRenderStates() {
      streamingRenderStates.clear();
    }

    function getStreamingRenderState(update) {
      const key = `${update.threadId}:${update.messageIndex}`;
      let state = streamingRenderStates.get(key);
      if (!state) {
        state = {
          lastFormattedText: "",
          lastFormattedAt: 0,
          formattedView: false
        };
        streamingRenderStates.set(key, state);
      }
      return state;
    }

    function applyMixedStreamingMessageUpdate(body, update) {
      const state = getStreamingRenderState(update);
      if (body.classList.contains("is-generating") && !update.html && isPendingGeneratingText(update.text)) {
        clearFormattedStreamingUpdate();
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
        return;
      }
      if (!hasFormattedStreamingPayload(update)) {
        clearFormattedStreamingUpdate();
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
        return;
      }

      if (update.forceFormatted || shouldRenderFormattedStreamingUpdate(update, state)) {
        clearFormattedStreamingUpdate();
        renderFormattedStreamingUpdate(body, update, state);
        return;
      }

      deferFormattedStreamingUpdate(update, state);

      if (!state.formattedView) {
        replaceMessageBodyText(body, update.text);
      }
    }

    function hasFormattedStreamingPayload(update) {
      return Boolean(update && (update.html || update.markdown));
    }

    function shouldRenderFormattedStreamingUpdate(update, state) {
      const now = Date.now();
      const text = update.text || "";
      const textDelta = Math.abs(text.length - (state.lastFormattedText || "").length);
      if (!state.lastFormattedAt) {
        return Boolean(update.html) || text.length >= STREAM_FORMAT_MIN_TEXT_DELTA
          || hasStreamingStructureBoundary(text, "");
      }
      return now - state.lastFormattedAt >= STREAM_FORMAT_MIN_INTERVAL_MS
        || textDelta >= STREAM_FORMAT_MIN_TEXT_DELTA
        || hasStreamingStructureBoundary(text, state.lastFormattedText || "");
    }

    function renderFormattedStreamingUpdate(body, update, state) {
      try {
        if (update.html) {
          if (!replaceMessageBodyHtml(body, update.html, { sanitized: update.htmlSanitized, resolvableCitations, interactiveWidgets })) {
            state.formattedView = false;
            return;
          }
        } else if (update.markdown) {
          if (!replaceMessageBodyMarkdown(body, update.text, { resolvableCitations, interactiveWidgets })) {
            state.formattedView = false;
            return;
          }
        } else {
          replaceMessageBodyText(body, update.text);
          state.formattedView = false;
          return;
        }
        state.lastFormattedText = update.text || "";
        state.lastFormattedAt = Date.now();
        state.formattedView = true;
      } catch (error) {
        console.warn("[CGQA] streaming formatted render failed", error);
        replaceMessageBodyText(body, update.text);
        state.formattedView = false;
      }
    }
  }

  function createPanel(callbacks, thread, options = {}) {
    const embedded = Boolean(options.embedded);
    const mountContainer = options.container || null;
    if (embedded && mountContainer) {
      mountContainer.querySelectorAll(".cgqa-root").forEach((node) => node.remove());
    } else {
      removePanel();
    }

    const panel = createElement("aside", embedded ? "cgqa-root is-open is-embedded" : "cgqa-root is-open");
    panel.id = embedded ? "cgqa-sidepanel-root" : "cgqa-root";
    panel.setAttribute("aria-live", "polite");
    if (!embedded) {
      applyPanelStyle(panel);
      applyHostColorScheme(panel);
    } else if (options.colorScheme === "dark" || options.colorScheme === "light") {
      panel.dataset.cgqaColorScheme = options.colorScheme;
    }
    const quickAsk = isQuickAskThread(thread);
    panel.classList.toggle("is-quick-ask", quickAsk);
    let inputDisabled = hasGeneratingMessage(thread);
    panel.dataset.cgqaInputDisabled = inputDisabled ? "true" : "false";

    const header = createElement("header", "cgqa-panel-header");
    const titleWrap = createElement("div", "cgqa-panel-title-wrap");
    const title = createElement("h2", "cgqa-panel-title", quickAsk ? `隐藏提问 ${thread.displayIndex}` : `提问 ${thread.displayIndex}`);
    const titleRow = createElement("div", "cgqa-panel-title-row");
    const subtitle = createElement("div", "cgqa-panel-subtitle", quickAsk ? "通过侧栏提问，不污染主对话" : "围绕该内容继续追问");
    const close = createElement("button", "cgqa-icon-button", "×");
    close.type = "button";
    close.title = "关闭";
    close.addEventListener("click", () => callbacks.onClose());
    titleRow.append(title);
    titleWrap.append(titleRow, subtitle);
    header.append(titleWrap, close);

    const messagesShell = createElement("div", "cgqa-messages-shell");
    const messages = createElement("div", "cgqa-messages");
    const assistantLabel = getAssistantLabel(callbacks, thread);
    if (!thread.messages || thread.messages.length === 0) {
      messages.append(createElement("div", "cgqa-empty", quickAsk ? "还没有隐藏提问。" : "还没有围绕这段内容的提问。"));
    } else {
      thread.messages.forEach((message, index) => {
        messages.append(renderMessage(message, assistantLabel, callbacks, thread.threadId, index));
      });
    }

    const footer = createElement("footer", "cgqa-panel-footer");
    const inputRow = createElement("div", "cgqa-input-row");
    const input = createElement("textarea", "cgqa-input");
    input.placeholder = quickAsk ? "输入问题..." : "继续追问...";
    input.rows = 1;
    input.disabled = inputDisabled;
    const send = createElement("button", "cgqa-send-button");
    send.type = "button";
    renderSendButtonState(send, inputDisabled);
    send.disabled = true;
    const submitQuestion = () => {
      if (inputDisabled) {
        if (typeof callbacks.onStopGeneration === "function") {
          callbacks.onStopGeneration();
        }
        return;
      }
      if (!canSubmitInput(input, inputDisabled)) {
        updateSendState(input, send, inputDisabled);
        return;
      }
      if (typeof options.onRequestMessageScrollToBottom === "function") {
        options.onRequestMessageScrollToBottom();
      }
      if (callbacks.onBeforeSend) {
        callbacks.onBeforeSend();
      }
      send.disabled = true;
      input.disabled = true;
      options.onSubmit(input.value);
      Promise.resolve(callbacks.onSend(input.value)).then((accepted) => {
        if (accepted === false && input.isConnected) {
          input.disabled = false;
          updateSendState(input, send, inputDisabled);
          input.focus();
        }
      });
    };
    send.addEventListener("click", submitQuestion);
    input.addEventListener("input", () => {
      autoResizeInput(input);
      updateSendState(input, send, inputDisabled);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !isImeComposing(event)) {
        event.preventDefault();
        submitQuestion();
      }
    });
    inputRow.append(input, send);

    const actions = createElement("div", "cgqa-panel-actions");
    const deleteThread = createElement("button", "cgqa-text-button", "删除提问");
    deleteThread.type = "button";
    deleteThread.addEventListener("click", () => callbacks.onDeleteThread());
    const replyStyle = createReplyStyleControls(callbacks);
    actions.append(deleteThread, replyStyle.control, replyStyle.editor);
    footer.append(inputRow, actions);

    const scrollStatus = createMessageScrollStatusButton(inputDisabled, () => {
      scrollMessagesToBottom(messages);
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, inputDisabled);
    });
    messagesShell.append(messages, scrollStatus);
    panel.append(header, messagesShell, footer);
    const quoteView = quickAsk ? null : createPanelQuoteView(panel, thread, options);
    bindMessageScroll(messages, options, scrollStatus, () => inputDisabled);
    if (embedded && mountContainer) {
      mountContainer.appendChild(panel);
    } else {
      appendOverlayRoot(panel);
    }
    autoResizeInput(input);
    updateSendState(input, send, inputDisabled);
    updateMessageScrollStatus(messages, scrollStatus, inputDisabled);
    const setGenerating = (generating) => {
      inputDisabled = generating;
      panel.dataset.cgqaInputDisabled = String(generating);
      input.disabled = generating;
      updateSendState(input, send, generating);
    };
    return { root: panel, quoteView, cleanup: replyStyle.cleanup, setGenerating };
  }

  function isImeComposing(event) {
    return Boolean(event && (event.isComposing || event.keyCode === 229));
  }

  function createQuoteViewState() {
    return { expanded: false, peekOpen: false };
  }

  function createPanelQuoteView(panel, thread, options) {
    const state = options.quoteState;
    const messages = getMessageScrollElement(panel);
    const quote = createElement("blockquote", "cgqa-quote-preview");
    const text = createElement("div", "cgqa-quote-text", thread.quoteText || "");
    const expand = createElement("button", "cgqa-quote-expand");
    expand.type = "button";
    expand.hidden = true;
    text.id = `cgqa-quote-text-${thread.threadId}`;
    expand.setAttribute("aria-controls", text.id);
    quote.append(text, expand);
    messages.prepend(quote);

    const peekToggle = createElement("button", "cgqa-quote-peek-toggle");
    peekToggle.type = "button";
    peekToggle.title = "查看引用原文";
    peekToggle.setAttribute("aria-haspopup", "dialog");
    peekToggle.append(createSvgIcon("quote"), createElement("span", "", "查看引用"));
    panel.querySelector(".cgqa-panel-title-row").append(peekToggle);
    const popover = createElement("section", "cgqa-quote-popover");
    popover.id = `cgqa-quote-popover-${thread.threadId}`;
    popover.hidden = true;
    popover.tabIndex = -1;
    popover.setAttribute("role", "dialog");
    peekToggle.setAttribute("aria-controls", popover.id);
    const popoverHeader = createElement("header", "cgqa-quote-popover-header");
    const popoverTitle = createElement("span", "cgqa-quote-popover-title", "引用原文");
    popoverTitle.id = `${popover.id}-title`;
    popover.setAttribute("aria-labelledby", popoverTitle.id);
    const close = createElement("button", "cgqa-icon-button", "×");
    close.type = "button";
    close.title = "关闭引用预览";
    close.setAttribute("aria-label", close.title);
    const popoverText = createElement("div", "cgqa-quote-popover-text", thread.quoteText || "");
    popoverText.tabIndex = 0;
    popoverText.setAttribute("role", "region");
    popoverText.setAttribute("aria-label", "引用原文内容");
    popoverHeader.append(popoverTitle, close);
    popover.append(popoverHeader, popoverText);
    panel.append(popover);
    let listening = false;

    function sync() {
      quote.classList.toggle("is-expanded", state.expanded);
      expand.textContent = state.expanded ? "收起" : "展开";
      expand.setAttribute("aria-expanded", String(state.expanded));
      const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
      expand.hidden = text.scrollHeight <= lineHeight * 2 + 1;
      setPeekOpen(state.peekOpen);
    }

    function setPeekOpen(open, focus = false) {
      state.peekOpen = Boolean(open);
      popover.hidden = !state.peekOpen;
      peekToggle.setAttribute("aria-expanded", String(state.peekOpen));
      if (state.peekOpen) {
        const header = panel.querySelector(".cgqa-panel-header");
        popover.style.setProperty("--cgqa-quote-popover-top", `${header.offsetTop + header.offsetHeight + 4}px`);
        if (!listening) {
          document.addEventListener("pointerdown", closeOnOutsidePointer, true);
          document.addEventListener("keydown", closeOnEscape, true);
          listening = true;
        }
        if (focus) {
          popoverText.focus({ preventScroll: true });
        }
      } else {
        stopListening();
      }
    }

    function stopListening() {
      if (listening) {
        document.removeEventListener("pointerdown", closeOnOutsidePointer, true);
        document.removeEventListener("keydown", closeOnEscape, true);
        listening = false;
      }
    }

    function closeOnOutsidePointer(event) {
      if (!popover.contains(event.target) && !peekToggle.contains(event.target)) {
        setPeekOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setPeekOpen(false);
        peekToggle.focus({ preventScroll: true });
      }
    }

    function toggleExpanded() {
      const scrollTop = messages.scrollTop;
      state.expanded = !state.expanded;
      sync();
      messages.scrollTop = scrollTop;
      options.onQuoteLayoutChange();
    }

    function togglePeek(event) {
      setPeekOpen(!state.peekOpen, event.detail === 0);
    }

    function closePeek(closeOptions = {}) {
      const wasOpen = state.peekOpen;
      setPeekOpen(false);
      if (wasOpen && closeOptions.restoreFocus !== false) {
        peekToggle.focus({ preventScroll: true });
      }
    }

    expand.addEventListener("click", toggleExpanded);
    peekToggle.addEventListener("click", togglePeek);
    close.addEventListener("click", closePeek);
    return {
      sync,
      close: closePeek,
      destroy() {
        stopListening();
        expand.removeEventListener("click", toggleExpanded);
        peekToggle.removeEventListener("click", togglePeek);
        close.removeEventListener("click", closePeek);
      }
    };
  }

  function getMessageScrollElement(root) {
    return root && root.querySelector(".cgqa-messages");
  }

  function captureMessagesScroll(messages) {
    if (!messages) {
      return null;
    }
    return {
      top: messages.scrollTop,
      nearBottom: isMessageScrollNearBottom(messages)
    };
  }

  function getMessageScrollSnapshot(messages) {
    return captureMessagesScroll(messages);
  }

  function applyMessageScrollState(messages, snapshot, options = {}) {
    if (!messages) {
      return;
    }

    const forceBottom = !options.sameThread || options.reason === "open" || options.reason === "send";
    if (forceBottom || options.shouldAutoScroll || snapshot && snapshot.nearBottom) {
      const freezeAfterSend = options.reason === "send";
      scrollMessagesToBottom(messages, { silent: freezeAfterSend });
      if (freezeAfterSend) {
        setMessageAutoScroll(options, false);
      }
      return;
    }

    if (snapshot) {
      messages.scrollTop = Math.min(snapshot.top, messages.scrollHeight);
    }
  }

  function isMessageScrollNearBottom(messages) {
    if (!messages) {
      return true;
    }
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight <= MESSAGE_SCROLL_BOTTOM_THRESHOLD;
  }

  function scrollMessagesToBottom(messages, options = {}) {
    if (!messages) {
      return;
    }
    if (options.silent) {
      messages.dataset.cgqaProgrammaticScroll = "true";
    }
    messages.scrollTop = messages.scrollHeight;
    if (options.silent) {
      clearProgrammaticScrollReset();
      programmaticScrollResetTimer = window.setTimeout(() => {
        programmaticScrollResetTimer = 0;
        if (messages && messages.dataset) {
          delete messages.dataset.cgqaProgrammaticScroll;
        }
      }, 120);
    }
  }

  function clearProgrammaticScrollReset() {
    if (programmaticScrollResetTimer) {
      clearTimeout(programmaticScrollResetTimer);
      programmaticScrollResetTimer = 0;
    }
  }

  function setMessageAutoScroll(options, enabled) {
    if (options && typeof options.onAutoScrollChange === "function") {
      options.onAutoScrollChange(Boolean(enabled));
    }
  }

  function isMessageScrollAtBottom(messages) {
    return isMessageScrollNearBottom(messages);
  }

  function findScrollableDescendant(target, boundary, deltaY) {
    let node = target && target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
    while (node && node !== boundary && boundary.contains(node)) {
      if (node.scrollHeight > node.clientHeight + 1) {
        const overflowY = getComputedStyle(node).overflowY;
        if (overflowY === "auto" || overflowY === "scroll") {
          if (deltaY < 0 && node.scrollTop > 0) {
            return node;
          }
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) {
            return node;
          }
        }
      }
      node = node.parentElement;
    }
    return null;
  }

  function bindMessageScroll(messages, options = {}, scrollStatus, isGenerating) {
    messages.addEventListener("scroll", () => {
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, isGenerating());
    }, { passive: true });
    messages.addEventListener("wheel", (event) => {
      if (event.ctrlKey || event.metaKey) {
        return;
      }
      const deltaY = getWheelDeltaY(event, messages);
      if (!deltaY) {
        return;
      }
      if (findScrollableDescendant(event.target, messages, deltaY)) {
        return;
      }
      const previousTop = messages.scrollTop;
      const maxTop = Math.max(0, messages.scrollHeight - messages.clientHeight);
      const nextTop = Math.min(Math.max(0, previousTop + deltaY), maxTop);
      event.preventDefault();
      event.stopPropagation();
      if (nextTop === previousTop) {
        return;
      }
      messages.scrollTop = nextTop;
      reportMessageScroll(messages, options);
      updateMessageScrollStatus(messages, scrollStatus, isGenerating());
    }, { passive: false });
  }

  function getWheelDeltaY(event, messages) {
    if (!event) {
      return 0;
    }
    if (event.deltaMode === 2) {
      return event.deltaY * messages.clientHeight;
    }
    if (event.deltaMode === 1) {
      return event.deltaY * 18;
    }
    return event.deltaY;
  }

  function reportMessageScroll(messages, options = {}) {
    if (typeof options.onMessageScroll === "function") {
      options.onMessageScroll(captureMessagesScroll(messages));
    }
  }

  function createMessageScrollStatusButton(generating, onClick) {
    const button = createElement("button", "cgqa-message-scroll-status");
    button.type = "button";
    button.addEventListener("click", onClick);
    renderMessageScrollStatusButton(button, generating);
    return button;
  }

  function updateMessageScrollStatus(messages, button, generating) {
    if (!button || !messages) {
      return;
    }
    button.hidden = !hasHiddenMessageContentBelow(messages);
    renderMessageScrollStatusButton(button, generating);
  }

  function hasHiddenMessageContentBelow(messages) {
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight > MESSAGE_SCROLL_BOTTOM_THRESHOLD;
  }

  function renderMessageScrollStatusButton(button, generating) {
    const state = generating ? "generating" : "ready";
    if (button.dataset.state !== state || !button.firstChild) {
      button.replaceChildren(generating ? createStatusDots() : createSvgIcon("arrowDown", "cgqa-svg-icon cgqa-message-scroll-icon"));
      button.dataset.state = state;
    }
    const label = generating ? "正在生成，点击滚动到底部" : "滚动到底部";
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  function createStatusDots() {
    const dots = createElement("span", "cgqa-scroll-status-dots");
    for (let index = 0; index < 3; index += 1) {
      dots.append(createElement("span", "cgqa-scroll-status-dot"));
    }
    return dots;
  }

  function hasStreamingStructureBoundary(text, previousText) {
    const nextText = String(text || "");
    const oldText = String(previousText || "");
    const addedText = nextText.startsWith(oldText) ? nextText.slice(oldText.length) : nextText;
    const sample = `${oldText.slice(-24)}${addedText}`;
    return /\n\s*\n/.test(sample)
      || /(^|\n)\s*```/.test(sample)
      || /(^|\n)\s{0,3}#{1,6}\s+\S/.test(sample)
      || /(^|\n)\s*([-*+]\s+|\d+[.)]\s+)/.test(sample)
      || /(^|\n)\s*>\s+\S/.test(sample)
      || /(^|\n)\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*($|\n)/.test(sample);
  }

  function getMessageBodyByIndex(messages, messageIndex) {
    if (!messages || !Number.isInteger(messageIndex)) {
      return null;
    }
    const item = messages.querySelector(`.cgqa-message[data-message-index='${messageIndex}']`);
    return item ? item.querySelector(".cgqa-message-body") : null;
  }

  function isPendingGeneratingText(text) {
    const trimmed = String(text || "").trim();
    return !trimmed || trimmed === "生成中...";
  }

  function createGeneratingIndicator() {
    const indicator = createElement("span", "cgqa-generating-indicator");
    indicator.setAttribute("role", "status");
    indicator.setAttribute("aria-label", "正在生成回复");
    const dot = createElement("span", "cgqa-generating-dot");
    dot.setAttribute("aria-hidden", "true");
    indicator.append(dot);
    return indicator;
  }

  function renderGeneratingWaitingState(body, time) {
    if (!body.querySelector(".cgqa-generating-indicator")) {
      body.classList.remove("is-html");
      body.classList.add("is-waiting");
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      body.insertBefore(createGeneratingIndicator(), time || null);
    }
  }

  function replaceMessageBodyText(body, text) {
    const time = body.querySelector(".cgqa-message-time");
    if (body.classList.contains("is-generating") && isPendingGeneratingText(text)) {
      renderGeneratingWaitingState(body, time);
      return;
    }
    body.classList.remove("is-waiting");
    let content = body.querySelector(".cgqa-message-stream-text");
    if (!content) {
      body.classList.remove("is-html");
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      content = createElement("span", "cgqa-message-stream-text");
      body.insertBefore(content, time || null);
    }
    if (content.firstChild && content.firstChild.nodeType === Node.TEXT_NODE) {
      content.firstChild.nodeValue = text;
      return;
    }
    content.textContent = text;
  }

  function replaceMessageBodyHtml(body, html, options = {}) {
    const time = body.querySelector(".cgqa-message-time");
    const nextHtml = options.sanitized ? String(html || "") : CGQASanitize.sanitizeMessageHtml(html);
    if (!nextHtml.trim() && body.classList.contains("is-generating")) {
      renderGeneratingWaitingState(body, time);
      return false;
    }
    body.classList.remove("is-waiting");
    let htmlBody = body.querySelector(".cgqa-message-html");
    if (!htmlBody) {
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      htmlBody = createElement("div", "cgqa-message-html");
      body.insertBefore(htmlBody, time || null);
    }
    if (htmlBody.__cgqaHtml === nextHtml) {
      body.classList.add("is-html");
      return true;
    }
    htmlBody.__cgqaHtml = nextHtml;
    const disclosureStates = readDisclosureStates(htmlBody);
    htmlBody.innerHTML = nextHtml;
    enhanceRenderedRichHtml(htmlBody, {
      resolvableCitations: Boolean(options.resolvableCitations),
      interactiveWidgets: Boolean(options.interactiveWidgets),
      interactiveWidgetControls: Boolean(options.interactiveWidgetControls)
    });
    restoreDisclosureStates(htmlBody, disclosureStates);
    body.classList.add("is-html");
    return true;
  }

  function readDisclosureStates(root) {
    return [...root.querySelectorAll("details")].map((node) => ({
      summary: node.querySelector(":scope > summary")?.textContent || "",
      open: node.open
    }));
  }

  function restoreDisclosureStates(root, states = []) {
    root.querySelectorAll("details").forEach((node, index) => {
      const previous = states[index];
      if (previous && previous.summary === (node.querySelector(":scope > summary")?.textContent || "")) {
        node.open = previous.open;
      }
    });
  }

  function replaceMessageBodyMarkdown(body, text, options = {}) {
    if (body.classList.contains("is-generating") && isPendingGeneratingText(text)) {
      replaceMessageBodyText(body, text);
      return false;
    }
    if (
      !globalThis.CGQASanitize
      || typeof CGQASanitize.renderStreamingMarkdown !== "function"
    ) {
      replaceMessageBodyText(body, text);
      return false;
    }

    body.classList.remove("is-waiting");
    const time = body.querySelector(".cgqa-message-time");
    let htmlBody = body.querySelector(".cgqa-message-html");
    if (!htmlBody) {
      Array.from(body.childNodes).forEach((node) => {
        if (node !== time) {
          node.remove();
        }
      });
      htmlBody = createElement("div", "cgqa-message-html");
      body.classList.add("is-html");
      body.insertBefore(htmlBody, time || null);
    }
    htmlBody.innerHTML = CGQASanitize.renderStreamingMarkdown(text);
    enhanceRenderedRichHtml(htmlBody, {
      resolvableCitations: Boolean(options.resolvableCitations),
      interactiveWidgets: Boolean(options.interactiveWidgets),
      interactiveWidgetControls: Boolean(options.interactiveWidgetControls)
    });
    return true;
  }

  function normalizeStreamingUpdate(update) {
    if (update && typeof update === "object") {
      return {
        text: String(update.text || ""),
        html: String(update.html || ""),
        markdown: Boolean(update.markdown),
        htmlSanitized: Boolean(update.htmlSanitized)
      };
    }
    return {
      text: String(update || ""),
      html: "",
      markdown: false,
      htmlSanitized: false
    };
  }

  function canSubmitInput(input, inputDisabled) {
    return Boolean(input && !inputDisabled && !input.disabled && input.value.trim());
  }

  function createReplyStyleControls(callbacks) {
    const current = normalizeReplyStyle(callbacks.getReplyStyle && callbacks.getReplyStyle());
    const wrap = createElement("div", "cgqa-reply-style");
    const editor = createReplyStyleInlineEditor(callbacks, wrap);
    const toggle = createElement("button", "cgqa-reply-style-toggle");
    toggle.type = "button";
    toggle.title = "回复风格";
    toggle.setAttribute("aria-haspopup", "menu");
    toggle.setAttribute("aria-expanded", "false");
    const toggleLabel = createElement("span", "cgqa-reply-style-label");
    toggle.append(toggleLabel, createSvgIcon("chevronUp", "cgqa-svg-icon cgqa-reply-style-icon"));

    const menu = createElement("div", "cgqa-reply-style-menu");
    menu.hidden = true;
    menu.setAttribute("role", "menu");

    let dismissListening = false;
    const onOutsidePointer = (event) => {
      if (!wrap.contains(event.target)) {
        closeMenu();
      }
    };
    const onDocumentEscape = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    };
    const stopDismissListeners = () => {
      if (!dismissListening) {
        return;
      }
      document.removeEventListener("pointerdown", onOutsidePointer, true);
      document.removeEventListener("keydown", onDocumentEscape, true);
      dismissListening = false;
    };
    const startDismissListeners = () => {
      if (dismissListening) {
        return;
      }
      document.addEventListener("pointerdown", onOutsidePointer, true);
      document.addEventListener("keydown", onDocumentEscape, true);
      dismissListening = true;
    };
    const openMenu = () => {
      setReplyStyleMenuOpen(wrap, true);
      startDismissListeners();
    };
    const closeMenu = (restoreFocus = false) => {
      setReplyStyleMenuOpen(wrap, false);
      stopDismissListeners();
      if (restoreFocus && toggle.isConnected) {
        toggle.focus();
      }
    };

    getReplyStyleOptions().forEach((option) => {
      const item = createElement("button", "cgqa-reply-style-option");
      item.type = "button";
      item.setAttribute("role", "menuitemradio");
      item.dataset.mode = option.mode;
      item.setAttribute("aria-checked", option.mode === current.mode ? "true" : "false");
      item.textContent = option.label;
      item.addEventListener("click", () => {
        const latest = normalizeReplyStyle(callbacks.getReplyStyle && callbacks.getReplyStyle());
        closeMenu();
        if (option.mode === "custom") {
          startReplyStyleEditing(editor, latest.customPrompt);
          return;
        }
        applyReplyStyleSelection(callbacks, wrap, {
          mode: option.mode,
          customPrompt: latest.customPrompt
        });
      });
      menu.append(item);
    });

    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      if (expanded) {
        closeMenu();
      } else {
        openMenu();
      }
    });
    wrap.append(toggle, menu);
    updateReplyStyleControl(wrap, current);
    return { control: wrap, editor, cleanup: stopDismissListeners };
  }

  function createReplyStyleInlineEditor(callbacks, wrap) {
    const editor = createElement("div", "cgqa-reply-style-editor");
    editor.hidden = true;
    const input = createElement("input", "cgqa-reply-style-editor-input");
    input.type = "text";
    input.placeholder = "输入你希望遵循的回复风格...";
    const save = createElement("button", "cgqa-reply-style-editor-save", "↵");
    save.type = "button";
    save.title = "保存回复风格";

    const finish = (saveValue) => finishReplyStyleEditing(callbacks, wrap, editor, saveValue);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !isImeComposing(event)) {
        event.preventDefault();
        finish(true);
      }
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    });
    input.addEventListener("blur", () => finish(true));
    save.addEventListener("mousedown", (event) => event.preventDefault());
    save.addEventListener("click", () => finish(true));
    editor.append(input, save);
    return editor;
  }

  function startReplyStyleEditing(editor, initialValue) {
    const actions = editor.closest(".cgqa-panel-actions");
    const input = editor.querySelector(".cgqa-reply-style-editor-input");
    if (!actions || !input) {
      return;
    }
    actions.classList.add("is-reply-style-editing");
    editor.hidden = false;
    editor.dataset.editing = "true";
    input.value = initialValue || "";
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }

  function finishReplyStyleEditing(callbacks, wrap, editor, saveValue) {
    if (editor.dataset.editing !== "true") {
      return;
    }

    editor.dataset.editing = "false";
    const actions = editor.closest(".cgqa-panel-actions");
    const input = editor.querySelector(".cgqa-reply-style-editor-input");
    const value = input ? input.value.trim() : "";
    if (actions) {
      actions.classList.remove("is-reply-style-editing");
    }
    editor.hidden = true;

    if (!saveValue) {
      updateReplyStyleControl(wrap, callbacks.getReplyStyle && callbacks.getReplyStyle());
      return;
    }

    applyReplyStyleSelection(callbacks, wrap, value ? {
      mode: "custom",
      customPrompt: value
    } : {
      mode: "default",
      customPrompt: ""
    });
  }

  function getReplyStyleOptions() {
    return [
      { mode: "default", label: "默认" },
      { mode: "longer", label: "长一点" },
      { mode: "shorter", label: "短一点" },
      { mode: "custom", label: "自定义" }
    ];
  }

  function normalizeReplyStyle(replyStyle) {
    const modes = new Set(getReplyStyleOptions().map((option) => option.mode));
    const customPrompt = String(replyStyle && replyStyle.customPrompt || "").trim();
    const selectedMode = modes.has(replyStyle && replyStyle.mode) ? replyStyle.mode : "default";
    const mode = selectedMode === "custom" && !customPrompt ? "default" : selectedMode;
    return {
      mode,
      customPrompt
    };
  }

  function getReplyStyleLabel(mode) {
    const option = getReplyStyleOptions().find((item) => item.mode === mode);
    return option ? option.label : "默认";
  }

  function setReplyStyleMenuOpen(wrap, open) {
    const toggle = wrap.querySelector(".cgqa-reply-style-toggle");
    const menu = wrap.querySelector(".cgqa-reply-style-menu");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    menu.hidden = !open;
  }

  function updateReplyStyleControl(wrap, replyStyle) {
    const style = normalizeReplyStyle(replyStyle);
    const label = wrap.querySelector(".cgqa-reply-style-label");
    const displayLabel = getReplyStyleDisplayLabel(style);
    label.textContent = displayLabel;
    label.title = displayLabel;
    wrap.querySelector(".cgqa-reply-style-toggle").title = displayLabel;
    wrap.querySelectorAll(".cgqa-reply-style-option").forEach((option) => {
      option.setAttribute("aria-checked", option.dataset.mode === style.mode ? "true" : "false");
    });
    wrap.classList.toggle("is-custom", style.mode === "custom");
  }

  function getReplyStyleDisplayLabel(style) {
    if (style.mode === "custom" && style.customPrompt) {
      return `自定义：${style.customPrompt}`;
    }
    return getReplyStyleLabel(style.mode);
  }

  function applyReplyStyleSelection(callbacks, wrap, replyStyle) {
    const next = normalizeReplyStyle(replyStyle);
    updateReplyStyleControl(wrap, next);
    Promise.resolve(callbacks.onReplyStyleChange && callbacks.onReplyStyleChange(next))
      .then((saved) => {
        if (saved) {
          updateReplyStyleControl(wrap, saved);
        }
      })
      .catch((error) => console.error("[CGQA] reply style update failed", error));
  }

  function updateSendState(input, send, inputDisabled) {
    if (!send) {
      return;
    }
    renderSendButtonState(send, inputDisabled);
    send.disabled = inputDisabled ? false : !canSubmitInput(input, inputDisabled);
  }

  function renderSendButtonState(send, generating) {
    const state = generating ? "generating" : "ready";
    if (send.dataset.state !== state || !send.firstChild) {
      send.replaceChildren(createSvgIcon(generating ? "square" : "arrowUp", "cgqa-svg-icon cgqa-send-icon"));
      send.dataset.state = state;
    }
    send.classList.toggle("is-generating", generating);
    send.title = generating ? "正在生成" : "发送";
    send.setAttribute("aria-label", send.title);
  }

  function autoResizeInput(input) {
    if (!input) {
      return;
    }
    input.style.height = "auto";
    const nextHeight = Math.min(input.scrollHeight, INPUT_MAX_HEIGHT);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > INPUT_MAX_HEIGHT ? "auto" : "hidden";
  }

  function bindPanelInteractions(panel, onResize) {
    const header = panel.querySelector(".cgqa-panel-header");
    header.classList.add("cgqa-panel-drag-handle");
    header.title = "拖动标题栏移动窗口";
    const handles = ["n", "e", "s", "w", "ne", "se", "sw", "nw"].map((direction) => {
      const handle = createElement("div", "cgqa-panel-resize-handle");
      handle.dataset.direction = direction;
      handle.title = "拖动调整窗口大小";
      handle.setAttribute("aria-hidden", "true");
      if (direction === "se") {
        handle.append(createSvgIcon("resize"));
      }
      panel.append(handle);
      return handle;
    });
    let gesture = null;

    function start(event) {
      if (event.button !== 0 || !event.isPrimary || gesture) {
        return;
      }
      const resizeHandle = event.target.closest(".cgqa-panel-resize-handle");
      if (!resizeHandle && (!header.contains(event.target) || isInteractiveDragTarget(event.target))) {
        return;
      }
      const rect = panel.getBoundingClientRect();
      const direction = resizeHandle ? resizeHandle.dataset.direction : "";
      gesture = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        rect,
        direction
      };
      panel.classList.add(direction ? "is-resizing" : "is-dragging");
      if (direction) {
        panel.style.setProperty("--cgqa-panel-resize-cursor", `${direction}-resize`);
      }
      panel.setPointerCapture(event.pointerId);
      event.preventDefault();
      event.stopPropagation();
    }

    function move(event) {
      if (!gesture || event.pointerId !== gesture.pointerId) {
        return;
      }
      const deltaX = event.clientX - gesture.startX;
      const deltaY = event.clientY - gesture.startY;
      if (gesture.direction) {
        const bounds = getResizedPanelBounds(gesture.rect, gesture.direction, deltaX, deltaY);
        applyPanelSize(panel, bounds);
        panelPosition = { x: bounds.x, y: bounds.y };
        applyPanelPosition(panel, panelPosition);
        onResize({ width: bounds.width, height: bounds.height });
      } else {
        const nextPosition = clampPanelPosition(panel, {
          x: gesture.rect.left + deltaX,
          y: gesture.rect.top + deltaY
        });
        panelPosition = nextPosition;
        applyPanelPosition(panel, nextPosition);
      }
      event.preventDefault();
    }

    function stop(event) {
      if (!gesture || (event && event.pointerId !== gesture.pointerId)) {
        return;
      }
      const pointerId = gesture.pointerId;
      gesture = null;
      panel.classList.remove("is-dragging", "is-resizing");
      panel.style.removeProperty("--cgqa-panel-resize-cursor");
      if (panel.hasPointerCapture(pointerId)) {
        panel.releasePointerCapture(pointerId);
      }
      savePanelPosition(panelPosition);
    }

    panel.addEventListener("pointerdown", start);
    panel.addEventListener("pointermove", move);
    panel.addEventListener("pointerup", stop);
    panel.addEventListener("pointercancel", stop);
    panel.addEventListener("lostpointercapture", stop);
    return {
      cancel: () => stop(),
      destroy() {
        stop();
        panel.removeEventListener("pointerdown", start);
        panel.removeEventListener("pointermove", move);
        panel.removeEventListener("pointerup", stop);
        panel.removeEventListener("pointercancel", stop);
        panel.removeEventListener("lostpointercapture", stop);
        handles.forEach((handle) => handle.remove());
      }
    };
  }

  function getPanelSizeLimits() {
    const maxWidth = Math.max(1, window.innerWidth - PANEL_MARGIN * 2);
    const maxHeight = Math.max(1, window.innerHeight - PANEL_MARGIN * 2);
    return {
      minWidth: Math.min(PANEL_MIN_WIDTH, maxWidth),
      minHeight: Math.min(PANEL_MIN_HEIGHT, maxHeight),
      maxWidth,
      maxHeight
    };
  }

  function getDefaultPanelSize() {
    return { width: PANEL_DEFAULT_WIDTH, height: PANEL_DEFAULT_HEIGHT };
  }

  function applyPanelSize(panel, size) {
    const limits = getPanelSizeLimits();
    panel.style.setProperty("width", `${Math.round(clamp(size.width, limits.minWidth, limits.maxWidth))}px`, "important");
    panel.style.setProperty("height", `${Math.round(clamp(size.height, limits.minHeight, limits.maxHeight))}px`, "important");
  }

  function getResizedPanelBounds(rect, direction, deltaX, deltaY) {
    const limits = getPanelSizeLimits();
    let { left, right, top, bottom } = rect;
    if (direction.includes("e")) {
      right = left + clamp(rect.width + deltaX, limits.minWidth, window.innerWidth - PANEL_MARGIN - left);
    }
    if (direction.includes("w")) {
      left = right - clamp(rect.width - deltaX, limits.minWidth, right - PANEL_MARGIN);
    }
    if (direction.includes("s")) {
      bottom = top + clamp(rect.height + deltaY, limits.minHeight, window.innerHeight - PANEL_MARGIN - top);
    }
    if (direction.includes("n")) {
      top = bottom - clamp(rect.height - deltaY, limits.minHeight, bottom - PANEL_MARGIN);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function isInteractiveDragTarget(target) {
    return Boolean(target && target.closest && target.closest("button, input, textarea, select, a, [contenteditable='true']"));
  }

  function syncPanelToViewport(panel, size = getPanelSize(panel)) {
    applyPanelSize(panel, size);
    const nextPosition = clampPanelPosition(panel, panelPosition || getDefaultPanelPosition(panel));
    panelPosition = nextPosition;
    applyPanelPosition(panel, nextPosition);
  }

  function getDefaultPanelPosition(panel) {
    const size = getPanelSize(panel);
    return {
      x: window.innerWidth - size.width - PANEL_DEFAULT_RIGHT,
      y: PANEL_DEFAULT_TOP
    };
  }

  function getPanelSize(panel) {
    const rect = panel.getBoundingClientRect();
    return {
      width: rect.width || Math.min(PANEL_DEFAULT_WIDTH, window.innerWidth - PANEL_MARGIN * 2),
      height: rect.height || Math.min(PANEL_DEFAULT_HEIGHT, window.innerHeight - PANEL_MARGIN * 2)
    };
  }

  function clampPanelPosition(panel, position) {
    const size = getPanelSize(panel);
    const maxX = Math.max(PANEL_MARGIN, window.innerWidth - size.width - PANEL_MARGIN);
    const maxY = Math.max(PANEL_MARGIN, window.innerHeight - size.height - PANEL_MARGIN);
    return {
      x: clamp(Number(position && position.x), PANEL_MARGIN, maxX),
      y: clamp(Number(position && position.y), PANEL_MARGIN, maxY)
    };
  }

  function clamp(value, min, max) {
    if (!Number.isFinite(value)) {
      return min;
    }
    return Math.min(Math.max(value, min), max);
  }

  function applyPanelPosition(panel, position) {
    panel.style.setProperty("left", `${Math.round(position.x)}px`, "important");
    panel.style.setProperty("top", `${Math.round(position.y)}px`, "important");
    panel.style.setProperty("right", "auto", "important");
  }

  function syncQuickAskDockToViewport(dock) {
    const nextPosition = settleQuickAskDockPosition(dock, quickAskDockPosition || getDefaultQuickAskDockPosition(dock));
    quickAskDockPosition = nextPosition;
    applyQuickAskDockPosition(dock, nextPosition);
  }

  function getDefaultQuickAskDockPosition(dock) {
    const size = getQuickAskDockSize(dock);
    return {
      x: window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH,
      y: Math.round((window.innerHeight - size.height) * QUICK_ASK_DOCK_DEFAULT_TOP_RATIO)
    };
  }

  function getQuickAskDockSize(dock) {
    const rect = dock.getBoundingClientRect();
    return {
      width: rect.width || 50,
      height: rect.height || 50
    };
  }

  function clampQuickAskDockPosition(dock, position) {
    const size = getQuickAskDockSize(dock);
    const minX = QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width;
    const maxX = Math.max(minX, window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH);
    const maxY = Math.max(QUICK_ASK_DOCK_MARGIN, window.innerHeight - size.height - QUICK_ASK_DOCK_MARGIN);
    return {
      x: clamp(Number(position && position.x), minX, maxX),
      y: clamp(Number(position && position.y), QUICK_ASK_DOCK_MARGIN, maxY)
    };
  }

  function settleQuickAskDockPosition(dock, position) {
    const clamped = clampQuickAskDockPosition(dock, position);
    const size = getQuickAskDockSize(dock);
    const leftX = QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width;
    const rightX = Math.max(leftX, window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH);
    const nearLeftEdge = clamped.x <= QUICK_ASK_DOCK_HIDE_THRESHOLD;
    const nearRightEdge = clamped.x + size.width >= window.innerWidth - QUICK_ASK_DOCK_HIDE_THRESHOLD;
    if (!nearLeftEdge && !nearRightEdge) {
      return {
        x: clamped.x,
        y: clamped.y
      };
    }
    return {
      x: nearLeftEdge ? leftX : rightX,
      y: clamped.y
    };
  }

  function applyQuickAskDockPosition(dock, position) {
    const size = getQuickAskDockSize(dock);
    const leftEdge = position.x <= QUICK_ASK_DOCK_VISIBLE_WIDTH - size.width + 1;
    const rightEdge = position.x >= window.innerWidth - QUICK_ASK_DOCK_VISIBLE_WIDTH - 1;
    dock.classList.toggle("is-left-edge", leftEdge);
    dock.classList.toggle("is-right-edge", rightEdge);
    dock.style.setProperty("left", `${Math.round(position.x)}px`);
    dock.style.setProperty("top", `${Math.round(position.y)}px`);
    dock.style.setProperty("right", "auto");
  }

  function readPanelPosition() {
    return readStoredPosition(PANEL_POSITION_KEY);
  }

  function readQuickAskDockPosition() {
    return readStoredPosition(QUICK_ASK_DOCK_POSITION_KEY);
  }

  function readStoredPosition(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return parsed;
      }
    } catch (_error) {
      // Ignore invalid saved positions.
    }
    return null;
  }

  function savePanelPosition(position) {
    saveStoredPosition(PANEL_POSITION_KEY, position);
  }

  function saveQuickAskDockPosition(position) {
    saveStoredPosition(QUICK_ASK_DOCK_POSITION_KEY, position);
  }

  function saveStoredPosition(key, position) {
    if (!position) {
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(position));
    } catch (_error) {
      // Position persistence is a convenience; dragging should still work.
    }
  }

  function hasGeneratingMessage(thread) {
    return Boolean(thread && Array.isArray(thread.messages) && thread.messages.some((message) => {
      return message.role === "assistant" && message.status === "generating";
    }));
  }

  function isQuickAskThread(thread) {
    return Boolean(thread && thread.threadType === "quick");
  }

  function getAssistantLabel(callbacks, thread) {
    const value = callbacks.getAssistantLabel && callbacks.getAssistantLabel();
    return String(value || thread && thread.sourceProviderLabel || "AI").trim() || "AI";
  }

  function renderMessage(message, assistantLabel, callbacks, threadId, messageIndex) {
    const item = createElement("article", `cgqa-message cgqa-message-${message.role}`);
    item.dataset.messageIndex = String(messageIndex);
    const content = createElement("div", "cgqa-message-content");
    const labelRow = createElement("div", "cgqa-message-label-row");
    const meta = createElement("div", "cgqa-message-meta", message.role === "user" ? "你" : assistantLabel);
    const body = createElement("div", "cgqa-message-body");
    const createdAt = getValidDate(message.createdAt);
    const time = createElement("time", "cgqa-message-time", formatMessageTime(createdAt));
    if (createdAt) {
      time.dateTime = createdAt.toISOString();
    }
    if (message.status === "generating") {
      body.classList.add("is-generating");
    }
    if (message.status === "failed") {
      body.classList.add("is-failed");
    }
    renderMessageBody(body, message, {
      resolvableCitations: Boolean(callbacks && typeof callbacks.onOpenCitation === "function"),
      interactiveWidgets: Boolean(callbacks && typeof callbacks.onOpenInteractiveWidget === "function"),
      interactiveWidgetControls: Boolean(
        callbacks
        && typeof callbacks.onInteractWidget === "function"
        && message
        && message.status !== "generating"
      )
    });
    labelRow.append(meta);
    content.append(labelRow, body);
    const hasActions = shouldShowAssistantActions(message, callbacks);
    if (hasActions || time.textContent) {
      const footer = createElement("div", "cgqa-message-footer");
      if (hasActions) {
        footer.append(renderAssistantActions(callbacks, threadId, messageIndex, message, body));
      }
      if (time.textContent) {
        footer.append(time);
      }
      content.append(footer);
    }
    item.append(content);
    return item;
  }

  function shouldShowAssistantActions(message, callbacks) {
    return shouldShowCopyButton(message) || shouldShowRefreshButton(message, callbacks) || shouldShowRegenerateButton(message, callbacks);
  }

  function shouldShowCopyButton(message) {
    return Boolean(
      message
      && message.role === "assistant"
      && message.status !== "generating"
      && message.status !== "failed"
      && String(message.content || "").trim()
    );
  }

  function shouldShowRefreshButton(message, callbacks) {
    return Boolean(
      message
      && message.role === "assistant"
      && message.status !== "generating"
      && typeof callbacks.onRefreshAssistantMessage === "function"
    );
  }

  function shouldShowRegenerateButton(message, callbacks) {
    return Boolean(
      message
      && message.role === "assistant"
      && message.status !== "generating"
      && typeof callbacks.onRegenerateAssistantMessage === "function"
    );
  }

  function getCopyableMessageText(message, messageBody) {
    const htmlBody = messageBody && messageBody.querySelector(".cgqa-message-html");
    if (htmlBody && htmlBody.isConnected) {
      const headers = [...htmlBody.querySelectorAll(".cgqa-code-header, .cgqa-rich-widget-header, .cgqa-widget-live-controls")];
      const citations = [...htmlBody.querySelectorAll(".cgqa-rich-citation")];
      const previousHidden = headers.map((header) => header.hidden);
      const previousDisplay = citations.map((pill) => pill.style.display);
      headers.forEach((header) => {
        header.hidden = true;
      });
      citations.forEach((pill) => {
        pill.style.display = "inline";
      });
      let rendered = "";
      try {
        rendered = String(htmlBody.innerText || "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      } finally {
        headers.forEach((header, index) => {
          header.hidden = previousHidden[index];
        });
        citations.forEach((pill, index) => {
          pill.style.display = previousDisplay[index];
        });
      }
      if (rendered) {
        return rendered;
      }
    }
    return String(message && message.content || "");
  }

  function renderAssistantActions(callbacks, threadId, messageIndex, message, messageBody) {
    const actions = createElement("div", "cgqa-message-actions");
    if (shouldShowCopyButton(message)) {
      const copyButton = createElement("button", "cgqa-message-action-button cgqa-message-copy");
      copyButton.type = "button";
      copyButton.title = "复制回复";
      copyButton.setAttribute("aria-label", "复制回复");
      copyButton.append(createSvgIcon("copy", "cgqa-svg-icon cgqa-message-action-icon"));
      let resetTimer = 0;
      copyButton.addEventListener("click", async () => {
        const ok = await copyTextToClipboard(getCopyableMessageText(message, messageBody));
        if (!ok) {
          showToast("复制失败，请手动选中复制。");
          return;
        }
        showToast("已复制回复。");
        copyButton.replaceChildren(createSvgIcon("check", "cgqa-svg-icon cgqa-message-action-icon"));
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          if (copyButton.isConnected) {
            copyButton.replaceChildren(createSvgIcon("copy", "cgqa-svg-icon cgqa-message-action-icon"));
          }
        }, 1500);
      });
      actions.append(copyButton);
    }
    if (shouldShowRefreshButton(message, callbacks)) {
      actions.append(renderAssistantActionButton({
        className: "cgqa-message-action-button cgqa-message-refresh",
        iconName: "refresh",
        label: "重新获取回复",
        onClick: () => callbacks.onRefreshAssistantMessage(threadId, messageIndex)
      }));
    }
    if (shouldShowRegenerateButton(message, callbacks)) {
      actions.append(renderAssistantActionButton({
        className: "cgqa-message-action-button cgqa-message-regenerate",
        iconName: "sparkles",
        label: "重新生成",
        onClick: () => callbacks.onRegenerateAssistantMessage(threadId, messageIndex)
      }));
    }
    return actions;
  }

  function renderAssistantActionButton(options) {
    const button = createElement("button", options.className);
    button.type = "button";
    button.title = options.label;
    button.setAttribute("aria-label", options.label);
    button.append(createSvgIcon(options.iconName, "cgqa-svg-icon cgqa-message-action-icon"));
    button.addEventListener("click", () => {
      button.disabled = true;
      button.classList.add("is-loading");
      Promise.resolve(options.onClick()).finally(() => {
        button.disabled = false;
        button.classList.remove("is-loading");
      });
    });
    return button;
  }

  function renderMessageBody(body, message, options = {}) {
    const html = getRenderableMessageHtml(message);
    if (html) {
      body.classList.remove("is-waiting");
      const htmlBody = createElement("div", "cgqa-message-html");
      htmlBody.innerHTML = html;
      enhanceRenderedRichHtml(htmlBody, {
        resolvableCitations: Boolean(options.resolvableCitations),
        interactiveWidgets: Boolean(options.interactiveWidgets),
        interactiveWidgetControls: Boolean(options.interactiveWidgetControls)
      });
      body.classList.add("is-html");
      body.append(htmlBody);
      return;
    }

    if (message && message.role === "assistant" && message.status === "generating"
      && isPendingGeneratingText(message.content)) {
      body.classList.add("is-waiting");
      body.append(createGeneratingIndicator());
      return;
    }

    body.classList.remove("is-waiting");
    body.append(document.createTextNode(message.content || ""));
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

  function getValidDate(timestamp) {
    if (!timestamp) {
      return null;
    }
    const date = new Date(timestamp);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatMessageTime(date) {
    if (!date) {
      return "";
    }
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function mountQuickAskDock(options = {}) {
    document.querySelectorAll(".cgqa-quick-ask-dock").forEach((node) => node.remove());

    const dock = createElement("div", "cgqa-quick-ask-dock");
    applyHostColorScheme(dock);
    const button = createElement("button", "cgqa-quick-ask-button");
    let suppressClickUntil = 0;
    button.type = "button";
    button.title = "当前会话提问（右键打开快捷设置）";
    button.setAttribute("aria-label", "当前会话提问");
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.append(
      createSvgIcon("list", "cgqa-svg-icon cgqa-quick-ask-panel-icon")
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() < suppressClickUntil) {
        return;
      }
      toggleDockMenu("threads", dock, button, options, event.detail === 0);
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      toggleDockMenu("settings", dock, button, options, true);
    });
    dock.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleDockMenu("settings", dock, button, options);
    });

    dock.append(button);
    appendOverlayRoot(dock);
    syncQuickAskDockToViewport(dock);
    const destroyDrag = bindQuickAskDockDrag(dock, button, {
      onDragStart: hideDockMenu,
      onDragged: () => {
        suppressClickUntil = Date.now() + 250;
      }
    });

    const handleResize = () => syncQuickAskDockToViewport(dock);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      destroyDrag();
      hideDockMenu();
      dock.remove();
    };
  }

  function toggleDockMenu(kind, dock, button, callbacks, focusFirst = false) {
    if (dockMenu && dockMenu.kind === kind) {
      hideDockMenu();
      return;
    }
    showDockMenu(kind, dock, button, callbacks, focusFirst);
  }

  function showDockMenu(kind, dock, button, callbacks, focusFirst) {
    hideDockMenu();

    const menu = createElement("div", `cgqa-dock-menu ${kind === "threads" ? "cgqa-thread-list-menu" : "cgqa-quick-settings-menu"}`);
    applyHostColorScheme(menu);
    applyHostColorScheme(dock);
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", kind === "threads" ? "当前会话提问" : "快捷设置");
    menu.tabIndex = -1;
    dockMenu = { kind, root: menu, dock, callbacks, snapshotKey: "", cleanup: null };
    if (kind === "threads") {
      refreshThreadList();
    } else {
      renderQuickSettingsMenu(menu, callbacks);
    }
    appendOverlayRoot(menu);
    positionDockMenu(menu, dock);
    button.setAttribute("aria-expanded", "true");

    const closeOnPointerDown = (event) => {
      if (
        menu.contains(event.target)
        || dock.contains(event.target)
      ) {
        return;
      }
      hideDockMenu();
    };
    const closeOnKeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        hideDockMenu();
        button.focus({ preventScroll: true });
      } else if (menu.contains(event.target)) {
        navigateDockMenu(menu, event);
      }
    };
    const closeOnResize = () => hideDockMenu();

    document.addEventListener("pointerdown", closeOnPointerDown, true);
    document.addEventListener("keydown", closeOnKeydown, true);
    window.addEventListener("resize", closeOnResize);
    dockMenu.cleanup = () => {
      document.removeEventListener("pointerdown", closeOnPointerDown, true);
      document.removeEventListener("keydown", closeOnKeydown, true);
      window.removeEventListener("resize", closeOnResize);
      button.setAttribute("aria-expanded", "false");
    };
    if (focusFirst) {
      (menu.querySelector("button") || menu).focus({ preventScroll: true });
    }
  }

  function hideDockMenu() {
    const current = dockMenu;
    dockMenu = null;
    if (current) {
      if (current.cleanup) {
        current.cleanup();
      }
      current.root.remove();
    }
  }

  function navigateDockMenu(menu, event) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    const buttons = [...menu.querySelectorAll("button:not(:disabled)")];
    if (!buttons.length) {
      return;
    }
    const currentIndex = buttons.indexOf(document.activeElement);
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (currentIndex + (event.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault();
    event.stopPropagation();
    buttons[nextIndex].focus();
  }

  function refreshThreadList() {
    const current = dockMenu;
    if (!current || current.kind !== "threads") {
      return;
    }
    const snapshot = current.callbacks.getThreadList ? current.callbacks.getThreadList() : { items: [] };
    const snapshotKey = JSON.stringify(snapshot);
    if (snapshotKey === current.snapshotKey) {
      return;
    }
    current.snapshotKey = snapshotKey;
    const list = current.root.querySelector(".cgqa-thread-list");
    const scrollTop = list ? list.scrollTop : 0;
    const focusedItem = current.root.contains(document.activeElement) ? document.activeElement.dataset.threadId : "";
    renderThreadListMenu(current.root, current.callbacks, snapshot);
    current.root.querySelector(".cgqa-thread-list").scrollTop = scrollTop;
    if (focusedItem) {
      const nextFocus = [...current.root.querySelectorAll(".cgqa-thread-list-item")]
        .find((item) => item.dataset.threadId === focusedItem);
      (nextFocus || current.root.querySelector("button") || current.root).focus({ preventScroll: true });
    }
    if (current.root.isConnected) {
      positionDockMenu(current.root, current.dock);
    }
  }

  function renderThreadListMenu(menu, callbacks, snapshot) {
    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    const header = createElement("header", "cgqa-thread-list-header");
    const title = createElement("div", "cgqa-thread-list-title");
    title.append(createSvgIcon("list"), createElement("span", "", "当前会话提问"));
    header.append(title, createElement("span", "cgqa-thread-list-count", snapshot.loading ? "加载中" : `${items.length} 个提问`));
    const list = createElement("div", "cgqa-thread-list");
    if (!items.length) {
      list.append(createElement("div", "cgqa-thread-list-empty", snapshot.loading
        ? "正在加载当前会话的提问…"
        : "当前会话还没有提问。划选回复文字即可提问，也可以在右键快捷设置中发起隐藏提问。"));
    }
    items.forEach((item) => {
      const button = createElement("button", "cgqa-thread-list-item");
      const label = `${item.threadType === "quick" ? "隐藏提问" : "提问"} ${item.displayIndex}`;
      const preview = String(item.threadType === "quick" ? item.questionPreview || "尚未输入问题" : item.quoteText || "无引用文本")
        .replace(/\s+/g, " ").trim();
      const active = snapshot.activeThreadId === item.threadId;
      button.type = "button";
      button.dataset.threadId = item.threadId;
      button.setAttribute("role", "menuitem");
      button.setAttribute("aria-label", `打开${label}：${preview}`);
      if (active) {
        button.setAttribute("aria-current", "true");
      }
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-generating", item.status === "generating");
      const meta = createElement("span", "cgqa-thread-list-meta");
      meta.append(createElement("span", "cgqa-thread-list-label", label), createElement("span", "cgqa-thread-list-status", getThreadStatusLabel(item)));
      button.append(meta, createElement("span", "cgqa-thread-list-preview", preview));
      button.title = `${label}：${preview}`;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        hideDockMenu();
        if (typeof callbacks.onOpenThread === "function") {
          callbacks.onOpenThread(item.threadId);
        }
      });
      list.append(button);
    });
    menu.replaceChildren(header, list);
  }

  function getThreadStatusLabel(item) {
    if (item.status === "generating") {
      return "生成中";
    }
    if (item.status === "draft") {
      return "草稿";
    }
    const count = Number(item.questionCount) || 0;
    return count > 0 ? `${count} 问` : "未提问";
  }

  function renderQuickSettingsMenu(menu, callbacks) {
    const settings = getQuickSettings(callbacks);
    menu.replaceChildren(
      createQuickSettingsHeader(),
      createQuickSettingsActionGroup(callbacks),
      createQuickSettingsPanelModeGroup(callbacks, settings),
      createQuickSettingsDisplayGroup(callbacks, settings),
      createQuickSettingsProviderGroup(callbacks, settings),
      createQuickSettingsCompatibilityGroup(callbacks, settings),
      createQuickSettingsThemeGroup(callbacks, settings)
    );
  }

  function createQuickSettingsHeader() {
    const header = createElement("header", "cgqa-quick-settings-header");
    header.append(
      createSvgIcon("settings", "cgqa-svg-icon cgqa-quick-settings-header-icon"),
      createElement("span", "cgqa-quick-settings-title", "快捷设置")
    );
    return header;
  }

  function createQuickSettingsActionGroup(callbacks) {
    const group = createElement("section", "cgqa-quick-settings-group");
    group.append(
      createQuickSettingsItem(callbacks, {
        icon: "sparkles",
        label: "隐藏提问",
        action: { type: "openQuickAsk" },
        closeAfterAction: true
      }),
      createQuickSettingsItem(callbacks, {
        icon: "externalLink",
        label: "打开提问管理",
        action: { type: "openManager" },
        closeAfterAction: true
      }),
      createQuickSettingsItem(callbacks, {
        icon: "refresh",
        label: "整理当前页面",
        action: { type: "repairPage" },
        closeAfterAction: true
      })
    );
    return group;
  }

  function createQuickSettingsPanelModeGroup(callbacks, settings) {
    const panelMode = settings.panelMode === "sidepanel" ? "sidepanel" : "floating";
    const group = createQuickSettingsGroup("面板模式");
    group.append(
      createQuickSettingsRadioItem(callbacks, {
        icon: "floatingWindow",
        label: "页内悬浮窗",
        selected: panelMode === "floating",
        action: { type: "setPanelMode", panelMode: "floating" }
      }),
      createQuickSettingsRadioItem(callbacks, {
        icon: "panelRight",
        label: "浏览器侧边栏",
        selected: panelMode === "sidepanel",
        action: { type: "setPanelMode", panelMode: "sidepanel" },
        closeAfterAction: true
      })
    );
    return group;
  }

  function createQuickSettingsRadioItem(callbacks, options) {
    const button = createElement("button", "cgqa-quick-settings-item");
    const selected = Boolean(options.selected);
    button.type = "button";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", selected ? "true" : "false");
    button.classList.toggle("is-active", selected);
    const status = createElement("span", "cgqa-quick-settings-item-status");
    if (selected) {
      status.textContent = "当前";
      status.classList.add("is-on");
    } else {
      status.setAttribute("aria-hidden", "true");
    }
    button.append(
      createSvgIcon(options.icon || "settings", "cgqa-svg-icon cgqa-quick-settings-item-icon"),
      createElement("span", "cgqa-quick-settings-item-label", options.label || ""),
      status
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runQuickSettingAction(callbacks, options.action, {
        closeAfterAction: Boolean(options.closeAfterAction)
      });
    });
    return button;
  }

  function createQuickSettingsDisplayGroup(callbacks, settings) {
    const showMainChat = Boolean(settings.showPluginMainChatMessages);
    const group = createQuickSettingsGroup("页面显示");
    group.append(createQuickSettingsItem(callbacks, {
      icon: "eye",
      label: "在主页面显示插件提问",
      checked: showMainChat,
      action: {
        type: "setShowPluginMainChat",
        show: !showMainChat
      }
    }));
    return group;
  }

  function createQuickSettingsProviderGroup(callbacks, settings) {
    const provider = settings.provider || {};
    const label = String(provider.label || "当前页面").trim() || "当前页面";
    const group = createQuickSettingsGroup("启用页面");
    group.append(createQuickSettingsItem(callbacks, {
      icon: "power",
      label,
      checked: provider.enabled !== false,
      action: {
        type: "setCurrentProviderEnabled",
        enabled: provider.enabled === false
      }
    }));
    return group;
  }

  function createQuickSettingsCompatibilityGroup(callbacks, settings) {
    const compatibility = settings.compatibility || {};
    const keepVisible = Boolean(compatibility.keepProviderUiVisibleDuringSend);
    const delayedHide = Boolean(compatibility.hideProviderUiAfterCaptureDelay);
    const group = createQuickSettingsGroup("兼容选项");
    group.append(
      createQuickSettingsItem(callbacks, {
        icon: "eye",
        label: "发送时保留原生界面",
        checked: keepVisible,
        action: {
          type: "setCompatibility",
          compatibility: {
            keepProviderUiVisibleDuringSend: !keepVisible,
            hideProviderUiAfterCaptureDelay: !keepVisible ? false : delayedHide
          }
        }
      }),
      createQuickSettingsItem(callbacks, {
        icon: "clock",
        label: "完成后延迟隐藏原生消息",
        checked: delayedHide,
        action: {
          type: "setCompatibility",
          compatibility: {
            keepProviderUiVisibleDuringSend: !delayedHide ? false : keepVisible,
            hideProviderUiAfterCaptureDelay: !delayedHide
          }
        }
      })
    );
    return group;
  }

  function createQuickSettingsThemeGroup(callbacks, settings) {
    const group = createQuickSettingsGroup("主题色");
    const themes = Array.isArray(settings.themes) ? settings.themes : [];
    const list = createElement("div", "cgqa-quick-settings-theme-list");
    themes.forEach((theme) => {
      list.append(createQuickSettingsThemeButton(callbacks, theme, settings.theme));
    });
    group.append(list);
    return group;
  }

  function createQuickSettingsGroup(title) {
    const group = createElement("section", "cgqa-quick-settings-group");
    group.append(createElement("div", "cgqa-quick-settings-group-title", title));
    return group;
  }

  function createQuickSettingsItem(callbacks, options) {
    const button = createElement("button", "cgqa-quick-settings-item");
    const checked = Boolean(options.checked);
    button.type = "button";
    button.setAttribute("role", options.checked === undefined ? "menuitem" : "menuitemcheckbox");
    if (options.checked !== undefined) {
      button.setAttribute("aria-checked", checked ? "true" : "false");
    }
    button.append(
      createSvgIcon(options.icon || "settings", "cgqa-svg-icon cgqa-quick-settings-item-icon"),
      createElement("span", "cgqa-quick-settings-item-label", options.label || ""),
      createQuickSettingsItemStatus(checked, options.checked !== undefined)
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runQuickSettingAction(callbacks, options.action, {
        closeAfterAction: Boolean(options.closeAfterAction)
      });
    });
    return button;
  }

  function createQuickSettingsItemStatus(checked, visible) {
    const status = createElement("span", "cgqa-quick-settings-item-status");
    if (!visible) {
      status.setAttribute("aria-hidden", "true");
      return status;
    }
    status.textContent = checked ? "开" : "关";
    status.classList.toggle("is-on", checked);
    return status;
  }

  function createQuickSettingsThemeButton(callbacks, theme, activeTheme) {
    const button = createElement("button", "cgqa-quick-settings-theme");
    const active = theme.id === activeTheme;
    const swatch = createElement("span", "cgqa-quick-settings-theme-swatch");
    button.type = "button";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", active ? "true" : "false");
    button.classList.toggle("is-active", active);
    button.title = theme.label || "";
    if (theme.color) {
      swatch.style.setProperty("--cgqa-theme-swatch", theme.color);
    }
    button.append(
      swatch,
      createElement("span", "cgqa-quick-settings-theme-label", theme.label || theme.id || "主题"),
      active ? createSvgIcon("check", "cgqa-svg-icon cgqa-quick-settings-theme-check") : createElement("span", "cgqa-quick-settings-theme-check")
    );
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      runQuickSettingAction(callbacks, {
        type: "setTheme",
        theme: theme.id
      });
    });
    return button;
  }

  async function runQuickSettingAction(callbacks, action, options = {}) {
    const current = dockMenu;
    if (!current || current.kind !== "settings" || current.root.classList.contains("is-busy")
      || !callbacks || typeof callbacks.onQuickSettingAction !== "function") {
      return;
    }
    current.root.classList.add("is-busy");
    try {
      await callbacks.onQuickSettingAction(action);
      if (dockMenu !== current) {
        return;
      }
      if (options.closeAfterAction) {
        hideDockMenu();
        return;
      }
      renderQuickSettingsMenu(current.root, callbacks);
      positionDockMenu(current.root, current.dock);
    } catch (error) {
      console.error("[CGQA] quick setting action failed", error);
      showToast("快捷设置操作失败，请重试。");
    } finally {
      current.root.classList.remove("is-busy");
    }
  }

  function getQuickSettings(callbacks) {
    if (!callbacks || typeof callbacks.getQuickSettings !== "function") {
      return {};
    }
    try {
      return callbacks.getQuickSettings() || {};
    } catch (error) {
      console.error("[CGQA] quick settings snapshot failed", error);
      return {};
    }
  }

  function positionDockMenu(menu, dock) {
    const margin = 10;
    const dockRect = dock.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const openToLeft = dockRect.left + dockRect.width / 2 > window.innerWidth / 2;
    const preferredLeft = openToLeft ? dockRect.left - menuRect.width - margin : dockRect.right + margin;
    const preferredTop = dockRect.top + dockRect.height / 2 - menuRect.height / 2;
    const left = clamp(preferredLeft, margin, Math.max(margin, window.innerWidth - menuRect.width - margin));
    const top = clamp(preferredTop, margin, Math.max(margin, window.innerHeight - menuRect.height - margin));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function bindQuickAskDockDrag(dock, handle, options = {}) {
    let cancelDrag = null;
    const start = (event) => {
      if (event.button !== 0 || !event.isPrimary || cancelDrag) {
        return;
      }

      const rect = dock.getBoundingClientRect();
      quickAskDockPosition = clampQuickAskDockPosition(dock, {
        x: rect.left,
        y: rect.top
      });
      applyQuickAskDockPosition(dock, quickAskDockPosition);
      const pointerId = event.pointerId;
      const offsetX = event.clientX - quickAskDockPosition.x;
      const offsetY = event.clientY - quickAskDockPosition.y;
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;

      dock.classList.add("is-dragging");
      handle.setPointerCapture(pointerId);

      const move = (moveEvent) => {
        if (moveEvent.pointerId !== pointerId) {
          return;
        }
        if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 3) {
          moved = true;
          if (typeof options.onDragStart === "function") {
            options.onDragStart();
          }
        }
        const nextPosition = clampQuickAskDockPosition(dock, {
          x: moveEvent.clientX - offsetX,
          y: moveEvent.clientY - offsetY
        });
        quickAskDockPosition = nextPosition;
        applyQuickAskDockPosition(dock, nextPosition);
        moveEvent.preventDefault();
      };

      const stop = (stopEvent) => {
        if (stopEvent && stopEvent.pointerId !== pointerId) {
          return;
        }
        cancelDrag = null;
        dock.classList.remove("is-dragging");
        if (moved) {
          quickAskDockPosition = settleQuickAskDockPosition(dock, quickAskDockPosition);
          applyQuickAskDockPosition(dock, quickAskDockPosition);
          saveQuickAskDockPosition(quickAskDockPosition);
          if (typeof options.onDragged === "function") {
            options.onDragged();
          }
        }
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", stop);
        handle.removeEventListener("pointercancel", stop);
        handle.removeEventListener("lostpointercapture", stop);
        if (handle.hasPointerCapture(pointerId)) {
          handle.releasePointerCapture(pointerId);
        }
      };

      cancelDrag = () => stop();
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", stop);
      handle.addEventListener("pointercancel", stop);
      handle.addEventListener("lostpointercapture", stop);
    };
    handle.addEventListener("pointerdown", start);
    return () => {
      if (cancelDrag) {
        cancelDrag();
      }
      handle.removeEventListener("pointerdown", start);
    };
  }

  function showSelectionMenu(rect, onAnnotate, options = {}) {
    hideSelectionMenu();
    const button = createSelectionButton(onAnnotate);
    const context = {
      rect,
      onFallback: () => showFloatingSelectionButton(rect, button),
      showToast
    };

    if (typeof options.attachSelectionAction === "function") {
      const cleanup = options.attachSelectionAction(button, context);
      selectionCleanup = typeof cleanup === "function" ? cleanup : null;
      return;
    }

    showFloatingSelectionButton(rect, button);
  }

  function createSelectionButton(onAnnotate) {
    const button = createElement("button", ATTACHED_SELECTION_BUTTON_CLASS);
    applyHostColorScheme(button);
    button.type = "button";
    const label = createElement("span", "cgqa-selection-label", "提问");
    button.append(createSvgIcon("message", "cgqa-svg-icon cgqa-selection-icon"), label);
    const submit = (event) => {
      if (event.type === "pointerdown" && event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (button.dataset.submitted === "true") {
        return;
      }
      button.dataset.submitted = "true";
      onAnnotate();
    };
    button.addEventListener("pointerdown", submit);
    button.addEventListener("click", submit);
    return button;
  }

  function showFloatingSelectionButton(rect, button) {
    const menu = createElement("div", "cgqa-selection-menu cgqa-floating-selection-menu");
    applyHostColorScheme(menu);
    button.classList.add("cgqa-selection-floating-button");
    menu.append(button);
    appendOverlayRoot(menu);

    const position = getFloatingSelectionMenuPosition(rect, menu);
    menu.style.top = `${position.top}px`;
    menu.style.left = `${position.left}px`;
    return menu;
  }

  function getFloatingSelectionMenuPosition(rect, menu) {
    const viewportMargin = 8;
    const sourceRect = rect && Number.isFinite(rect.left) ? rect : {
      left: window.innerWidth / 2,
      right: window.innerWidth / 2,
      top: window.innerHeight / 2,
      bottom: window.innerHeight / 2
    };
    const top = window.scrollY + sourceRect.top - menu.offsetHeight - 8;
    const fallbackTop = window.scrollY + sourceRect.bottom + 8;
    const maxTop = window.scrollY + window.innerHeight - menu.offsetHeight - viewportMargin;
    const maxLeft = window.scrollX + window.innerWidth - menu.offsetWidth - viewportMargin;
    return {
      top: Math.max(viewportMargin, Math.min(top > window.scrollY ? top : fallbackTop, maxTop)),
      left: Math.max(viewportMargin, Math.min(window.scrollX + sourceRect.left, maxLeft))
    };
  }

  function hideSelectionMenu() {
    if (selectionCleanup) {
      selectionCleanup();
      selectionCleanup = null;
    }
    document.querySelectorAll(`.${ATTACHED_SELECTION_BUTTON_CLASS}`).forEach((node) => node.remove());
    document.querySelectorAll(".cgqa-selection-menu").forEach((node) => node.remove());
  }

  function showThreadChoiceMenu(rect, threads, onChoose) {
    hideSelectionMenu();
    const list = Array.isArray(threads) ? threads.filter(Boolean) : [];
    if (list.length === 0) {
      return;
    }
    if (list.length === 1) {
      onChoose(list[0].threadId);
      return;
    }
    const menu = createElement("div", "cgqa-selection-menu cgqa-thread-choice-menu");
    applyHostColorScheme(menu);
    list.forEach((thread) => {
      const button = createElement("button", "", `提问 ${thread.displayIndex}: ${(thread.quoteText || "").slice(0, 28)}`);
      button.type = "button";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        hideSelectionMenu();
        onChoose(thread.threadId);
      });
      menu.append(button);
    });
    appendOverlayRoot(menu);

    const top = Math.min(window.scrollY + rect.bottom + 8, window.scrollY + window.innerHeight - menu.offsetHeight - 12);
    const left = Math.min(window.scrollX + rect.left, window.scrollX + window.innerWidth - menu.offsetWidth - 12);
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${Math.max(8, left)}px`;

    const onOutsidePointer = (event) => {
      if (!menu.contains(event.target)) {
        hideSelectionMenu();
      }
    };
    const onEscape = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        hideSelectionMenu();
      }
    };
    document.addEventListener("pointerdown", onOutsidePointer, true);
    document.addEventListener("keydown", onEscape, true);
    selectionCleanup = () => {
      document.removeEventListener("pointerdown", onOutsidePointer, true);
      document.removeEventListener("keydown", onEscape, true);
    };
  }

  function showToast(message) {
    let toast = document.querySelector(".cgqa-toast");
    if (!toast) {
      toast = createElement("div", "cgqa-toast");
      appendOverlayRoot(toast);
    }
    applyHostColorScheme(toast);
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  function hideToast() {
    clearTimeout(showToast.timer);
    showToast.timer = 0;
    document.querySelectorAll(".cgqa-toast").forEach((node) => node.remove());
  }

  globalThis.CGQASidebar = {
    buildSidebar,
    mountQuickAskDock,
    refreshThreadList,
    hideDockMenu,
    showSelectionMenu,
    showThreadChoiceMenu,
    hideSelectionMenu,
    showToast,
    hideToast
  };
})();
