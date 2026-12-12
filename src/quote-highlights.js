(function () {
  "use strict";

  const LAYER_CLASS = "cgqa-highlight-chip-layer";
  const CHIP_CLASS = "cgqa-quote-chip cgqa-highlight-chip";
  const HL_QUOTE = "cgqa-quote";
  const HL_OVERLAP = "cgqa-quote-overlap";
  const HL_DRAFT = "cgqa-quote-draft";
  const HL_ACTIVE = "cgqa-quote-active";
  const ALL_HIGHLIGHT_NAMES = [HL_QUOTE, HL_OVERLAP, HL_DRAFT, HL_ACTIVE];
  const HIT_TOLERANCE_PX = 1.5;

  const entries = new Map();
  let activeThreadId = "";
  let chipLayer = null;
  let listenersBound = false;
  let layoutFrame = 0;
  let batchDepth = 0;
  let highlightsDirty = false;

  function isSupported() {
    return typeof CSS !== "undefined"
      && Boolean(CSS.highlights)
      && typeof Highlight === "function"
      && typeof CSS.highlights.set === "function"
      && typeof CSS.highlights.delete === "function";
  }

  function getChipText(thread) {
    const count = (thread && Array.isArray(thread.messages) ? thread.messages : [])
      .filter((message) => message && message.role === "user").length;
    const displayIndex = thread && thread.displayIndex ? thread.displayIndex : "";
    return count > 0 ? `提问 ${displayIndex} · ${count}` : `提问 ${displayIndex}`;
  }

  function applyChipDataset(chip, thread, draft) {
    chip.dataset.quoteId = thread.quoteId || "";
    chip.dataset.threadId = thread.threadId || "";
    chip.dataset.displayIndex = String(thread.displayIndex || "");
    if (draft) {
      chip.dataset.draft = "true";
    } else {
      delete chip.dataset.draft;
    }
  }

  function ensureChipLayer() {
    if (chipLayer && chipLayer.isConnected) {
      return chipLayer;
    }
    const existing = document.querySelector(`.${LAYER_CLASS}`);
    if (existing) {
      existing.remove();
    }
    chipLayer = document.createElement("div");
    chipLayer.className = LAYER_CLASS;
    chipLayer.setAttribute("aria-hidden", "false");
    syncLayerColorScheme();
    (document.body || document.documentElement).appendChild(chipLayer);
    return chipLayer;
  }

  function syncLayerColorScheme() {
    if (!chipLayer) {
      return;
    }
    if (globalThis.CGQATheme) {
      if (typeof CGQATheme.syncDocumentColorScheme === "function") {
        CGQATheme.syncDocumentColorScheme();
      }
      if (typeof CGQATheme.applyHostColorScheme === "function") {
        CGQATheme.applyHostColorScheme(chipLayer);
      }
    }
  }

  function removeChipLayer() {
    if (chipLayer) {
      chipLayer.remove();
      chipLayer = null;
    }
    document.querySelectorAll(`.${LAYER_CLASS}`).forEach((node) => node.remove());
  }

  function bindLayoutListeners() {
    if (listenersBound) {
      return;
    }
    document.addEventListener("scroll", scheduleLayout, { capture: true, passive: true });
    window.addEventListener("resize", scheduleLayout, { passive: true });
    listenersBound = true;
  }

  function unbindLayoutListeners() {
    if (!listenersBound) {
      return;
    }
    document.removeEventListener("scroll", scheduleLayout, true);
    window.removeEventListener("resize", scheduleLayout);
    listenersBound = false;
  }

  function cancelScheduledLayout() {
    if (layoutFrame) {
      cancelAnimationFrame(layoutFrame);
      layoutFrame = 0;
    }
  }

  function scheduleLayout() {
    if (entries.size === 0 || layoutFrame) {
      return;
    }
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      syncLayout();
    });
  }

  function isValidRange(range) {
    if (!range || !range.startContainer || !range.endContainer) {
      return false;
    }
    if (!range.startContainer.isConnected || !range.endContainer.isConnected) {
      return false;
    }
    try {
      if (range.startContainer.nodeType === Node.TEXT_NODE
        && range.startOffset > range.startContainer.nodeValue.length) {
        return false;
      }
      if (range.endContainer.nodeType === Node.TEXT_NODE
        && range.endOffset > range.endContainer.nodeValue.length) {
        return false;
      }
      return !range.collapsed;
    } catch (_error) {
      return false;
    }
  }

  function isEntryConnected(entry) {
    if (!entry) {
      return false;
    }
    if (entry.container && !entry.container.isConnected) {
      return false;
    }
    // A host rerender can replace just one text slice of a multi-node quote.
    return entry.ranges.every(isValidRange) && entry.hitElements.every((el) => el && el.isConnected);
  }

  function pruneDisconnectedEntries() {
    let changed = false;
    for (const [threadId, entry] of entries.entries()) {
      if (!isEntryConnected(entry)) {
        if (entry.chip) {
          entry.chip.remove();
        }
        entries.delete(threadId);
        changed = true;
      }
    }
    if (changed) {
      if (entries.size === 0) {
        teardownIdleResources();
      } else {
        syncCssHighlights();
      }
    }
    return changed;
  }

  function teardownIdleResources() {
    cancelScheduledLayout();
    unbindLayoutListeners();
    removeChipLayer();
    clearCssHighlightsRegistry();
  }

  function clearCssHighlightsRegistry() {
    if (!isSupported()) {
      return;
    }
    ALL_HIGHLIGHT_NAMES.forEach((name) => {
      try {
        CSS.highlights.delete(name);
      } catch (_error) {
        // Ignore registry cleanup errors during teardown.
      }
    });
  }

  function setRegistryHighlight(name, ranges, priority) {
    if (!isSupported()) {
      return;
    }
    if (!ranges || ranges.length === 0) {
      CSS.highlights.delete(name);
      return;
    }
    const highlight = new Highlight(...ranges);
    highlight.priority = priority;
    CSS.highlights.set(name, highlight);
  }

  function collectOverlapRanges() {
    const slicesByNode = new Map();
    for (const entry of entries.values()) {
      if (entry.threadId === activeThreadId) {
        continue;
      }
      for (const range of entry.ranges) {
        if (
          !isValidRange(range)
          || range.startContainer !== range.endContainer
          || range.startContainer.nodeType !== Node.TEXT_NODE
        ) {
          continue;
        }
        const node = range.startContainer;
        let list = slicesByNode.get(node);
        if (!list) {
          list = [];
          slicesByNode.set(node, list);
        }
        list.push({
          threadId: entry.threadId,
          start: range.startOffset,
          end: range.endOffset
        });
      }
    }

    const overlapRanges = [];
    for (const [node, slices] of slicesByNode.entries()) {
      const distinctThreads = new Set(slices.map((slice) => slice.threadId));
      if (distinctThreads.size < 2) {
        continue;
      }
      const pointSet = new Set();
      slices.forEach((slice) => {
        pointSet.add(slice.start);
        pointSet.add(slice.end);
      });
      const points = Array.from(pointSet).sort((a, b) => a - b);
      for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index];
        const end = points[index + 1];
        if (end <= start) {
          continue;
        }
        const covering = new Set();
        for (const slice of slices) {
          if (slice.start <= start && slice.end >= end) {
            covering.add(slice.threadId);
            if (covering.size >= 2) {
              break;
            }
          }
        }
        if (covering.size >= 2) {
          const overlapRange = document.createRange();
          overlapRange.setStart(node, start);
          overlapRange.setEnd(node, end);
          overlapRanges.push(overlapRange);
        }
      }
    }
    return overlapRanges;
  }

  // Only the synchronous restoration pass is batched. A live selection still
  // paints immediately, even on a page where another restore is scheduled.
  function batchUpdates(callback) {
    batchDepth += 1;
    try {
      return callback();
    } finally {
      batchDepth -= 1;
      if (!batchDepth && highlightsDirty) {
        highlightsDirty = false;
        syncCssHighlights();
      }
    }
  }

  // The three drivers use the same legacy marks and block chips. Only index
  // these on the first custom-highlight miss in a restoration pass.
  function getDomQuoteParts(threadId, context) {
    if (!context.quoteParts) {
      context.quoteParts = new Map();
      const selector = ".cgqa-quote-mark, .cgqa-quote-chip:not(.cgqa-highlight-chip), .cgqa-block-reference-chip";
      for (const part of document.querySelectorAll(selector)) {
        const id = part.dataset.threadId;
        if (!id) continue;
        if (!context.quoteParts.has(id)) context.quoteParts.set(id, []);
        context.quoteParts.get(id).push(part);
      }
    }
    return context.quoteParts.get(threadId) || [];
  }

  // The driver owns the insertion anchor, which may be an outer mark or
  // inline code. A surface mark intentionally has no inline chip.
  function syncThreadMark(thread, options, insertChip) {
    if (updateThread(thread, options)) return true;
    const context = options.restoreContext;
    const parts = context
      ? getDomQuoteParts(thread.threadId, context)
      : document.querySelectorAll(`:is(.cgqa-quote-mark, .cgqa-quote-chip:not(.cgqa-highlight-chip), .cgqa-block-reference-chip)[data-thread-id='${CSS.escape(thread.threadId)}']`);
    if (!parts.length) return false;
    let lastMark = null;
    let chip = null;
    const text = getChipText(thread);
    const index = String(thread.displayIndex || "");
    for (const part of parts) {
      if (options.persisted && part.dataset.draft) delete part.dataset.draft;
      if (part.dataset.displayIndex !== index) part.dataset.displayIndex = index;
      if (part.classList.contains("cgqa-quote-mark")) {
        lastMark = part;
      } else {
        chip = part;
        if (part.textContent !== text) part.textContent = text;
      }
    }
    if (lastMark && !chip && !lastMark.classList.contains("cgqa-quote-mark-surface")) {
      insertChip(lastMark, thread, { draft: Boolean(lastMark.dataset.draft) });
    }
    if (!lastMark && chip && !chip.classList.contains("cgqa-block-reference-chip")) {
      chip.remove();
      return false;
    }
    return true;
  }

  function syncCssHighlights() {
    if (batchDepth) {
      highlightsDirty = true;
      return;
    }
    if (!isSupported()) {
      return;
    }
    if (entries.size === 0) {
      clearCssHighlightsRegistry();
      return;
    }
    const quoteRanges = [];
    const draftRanges = [];
    const activeRanges = [];

    for (const entry of entries.values()) {
      const validRanges = entry.ranges.filter(isValidRange);
      if (validRanges.length === 0) {
        continue;
      }
      if (entry.threadId === activeThreadId) {
        activeRanges.push(...validRanges);
      } else if (entry.draft) {
        draftRanges.push(...validRanges);
      } else {
        quoteRanges.push(...validRanges);
      }
    }

    const overlapRanges = collectOverlapRanges();
    setRegistryHighlight(HL_QUOTE, quoteRanges, 1);
    setRegistryHighlight(HL_OVERLAP, overlapRanges, 2);
    setRegistryHighlight(HL_DRAFT, draftRanges, 3);
    setRegistryHighlight(HL_ACTIVE, activeRanges, 4);
  }

  function createChipButton(thread, options = {}) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = CHIP_CLASS;
    applyChipDataset(chip, thread, Boolean(options.draft));
    chip.textContent = getChipText(thread);
    chip.classList.toggle("is-active", thread.threadId === activeThreadId);
    chip.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof options.onOpenThread === "function") {
        options.onOpenThread(thread.threadId);
        return;
      }
      if (globalThis.CGQAApp && typeof globalThis.CGQAApp.openThread === "function") {
        globalThis.CGQAApp.openThread(thread.threadId);
      }
    });
    return chip;
  }

  function registerThread(thread, options = {}) {
    if (!isSupported() || !thread || !thread.threadId) {
      return false;
    }
    const ranges = (Array.isArray(options.ranges) ? options.ranges : []).filter(isValidRange);
    const hitElements = (Array.isArray(options.hitElements) ? options.hitElements : []).filter((el) => el && el.isConnected);
    if (ranges.length === 0 && hitElements.length === 0) {
      return false;
    }

    const existing = entries.get(thread.threadId);
    if (existing && existing.chip) {
      existing.chip.remove();
    }

    const layer = ensureChipLayer();
    const chip = createChipButton(thread, options);
    chip.hidden = true;
    layer.appendChild(chip);

    entries.set(thread.threadId, {
      threadId: thread.threadId,
      quoteId: thread.quoteId || "",
      displayIndex: Number(thread.displayIndex) || 0,
      thread,
      ranges,
      container: options.container || null,
      hitElements,
      draft: Boolean(options.draft),
      chip
    });

    bindLayoutListeners();
    syncCssHighlights();
    if (batchDepth) {
      scheduleLayout();
    } else {
      syncLayout();
    }
    return true;
  }

  function hasThread(threadId) {
    if (!threadId) {
      return false;
    }
    const entry = entries.get(threadId);
    if (!entry) {
      return false;
    }
    if (!isEntryConnected(entry)) {
      removeThread(threadId);
      return false;
    }
    return true;
  }

  function promoteThread(thread) {
    return updateThread(thread, { persisted: true });
  }

  function updateThread(thread, options = {}) {
    if (!thread || !hasThread(thread.threadId)) {
      return false;
    }
    const entry = entries.get(thread.threadId);
    const chip = entry.chip;
    const draft = entry.draft && !options.persisted;
    const text = getChipText(thread);
    const displayIndex = Number(thread.displayIndex) || 0;
    const quoteId = thread.quoteId || "";
    entry.thread = thread;
    let changed = false;
    if (!chip.isConnected || chip.parentElement !== chipLayer) {
      ensureChipLayer().appendChild(chip);
      changed = true;
    }
    if (draft !== entry.draft || entry.quoteId !== quoteId || entry.displayIndex !== displayIndex) {
      entry.quoteId = quoteId;
      entry.displayIndex = displayIndex;
      applyChipDataset(chip, thread, draft);
      changed = true;
    }
    if (chip.textContent !== text) {
      chip.textContent = text;
      changed = true;
    }
    if (draft !== entry.draft) {
      entry.draft = draft;
      syncCssHighlights();
    }
    if (changed) {
      scheduleLayout();
    }
    return true;
  }

  function setActiveThread(threadId) {
    const next = String(threadId || "");
    if (activeThreadId === next) {
      return;
    }
    activeThreadId = next;
    pruneDisconnectedEntries();
    for (const entry of entries.values()) {
      entry.chip.classList.toggle("is-active", entry.threadId === activeThreadId);
    }
    syncCssHighlights();
    scheduleLayout();
  }

  function removeThread(threadId) {
    if (!threadId) {
      return false;
    }
    const entry = entries.get(threadId);
    if (!entry) {
      return false;
    }
    if (entry.chip) {
      entry.chip.remove();
    }
    entries.delete(threadId);
    if (activeThreadId === threadId) {
      activeThreadId = "";
    }
    if (entries.size === 0) {
      teardownIdleResources();
    } else {
      syncCssHighlights();
      scheduleLayout();
    }
    return true;
  }

  function clear() {
    for (const entry of entries.values()) {
      if (entry.chip) {
        entry.chip.remove();
      }
    }
    entries.clear();
    activeThreadId = "";
    teardownIdleResources();
  }

  function getEntryClientRects(entry) {
    const rects = [];
    for (const range of entry.ranges) {
      if (!isValidRange(range)) {
        continue;
      }
      try {
        const rangeRects = Array.from(range.getClientRects());
        rangeRects.forEach((rect) => {
          if (rect && rect.width > 0.5 && rect.height > 0.5) {
            rects.push(rect);
          }
        });
      } catch (_error) {
        // Ignore range measurement failures on mutating nodes.
      }
    }
    if (rects.length === 0 && Array.isArray(entry.hitElements)) {
      entry.hitElements.forEach((element) => {
        if (!element || !element.isConnected) {
          return;
        }
        const rect = element.getBoundingClientRect();
        if (rect && rect.width > 0.5 && rect.height > 0.5) {
          rects.push(rect);
        }
      });
    }
    return rects;
  }

  function getScrollClipRect(container, cache) {
    const ancestors = [];
    let node = container && container.nodeType === Node.ELEMENT_NODE ? container.parentElement : null;
    while (node && node !== document.body && node !== document.documentElement && !cache.has(node)) {
      ancestors.push(node);
      node = node.parentElement;
    }
    let clip = cache.get(node) || { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    while (ancestors.length) {
      node = ancestors.pop();
      const style = getComputedStyle(node);
      const overflowY = style.overflowY || "";
      const overflowX = style.overflowX || "";
      const clipsY = /auto|scroll/.test(overflowY)
        || (/hidden|clip/.test(overflowY) && node.clientHeight <= 1);
      const clipsX = /auto|scroll/.test(overflowX) && node.scrollWidth > node.clientWidth + 1;
      if (clipsY || clipsX) {
        const rect = node.getBoundingClientRect();
        if (rect.width >= 0 && rect.height >= 0) {
          clip = { ...clip };
          if (clipsX && rect.width > 0) {
            clip.left = Math.max(clip.left, rect.left);
            clip.right = Math.min(clip.right, rect.right);
          }
          if (clipsY) {
            clip.top = Math.max(clip.top, rect.top);
            clip.bottom = Math.min(clip.bottom, rect.bottom);
          }
        }
      }
      cache.set(node, clip);
    }
    return clip;
  }

  function clamp(value, min, max) {
    if (max < min) {
      return min;
    }
    return Math.min(Math.max(value, min), max);
  }

  function syncLayout() {
    cancelScheduledLayout();
    pruneDisconnectedEntries();
    if (entries.size === 0) {
      return;
    }
    ensureChipLayer();
    syncLayerColorScheme();

    const clips = new Map();
    const containers = new Map();
    const visible = [];
    const hidden = [];
    for (const entry of entries.values()) {
      const chip = entry.chip;
      if (!chip) {
        continue;
      }
      if (entry.container && entry.container.closest(".cgqa-main-turn-hidden, [data-cgqa-hidden-turn='true'], [hidden]")) {
        hidden.push(chip);
        continue;
      }
      const rects = getEntryClientRects(entry);
      if (rects.length === 0) {
        hidden.push(chip);
        continue;
      }
      const clip = getScrollClipRect(entry.container, clips);
      if (clip.right <= clip.left || clip.bottom <= clip.top) {
        hidden.push(chip);
        continue;
      }
      const minTop = rects.reduce((min, rect) => Math.min(min, rect.top), Infinity);
      const maxBottom = rects.reduce((max, rect) => Math.max(max, rect.bottom), -Infinity);
      const minLeft = rects.reduce((min, rect) => Math.min(min, rect.left), Infinity);
      const maxRight = rects.reduce((max, rect) => Math.max(max, rect.right), -Infinity);
      if (maxBottom <= clip.top + 2 || minTop >= clip.bottom - 2 || maxRight <= clip.left + 2 || minLeft >= clip.right - 2) {
        hidden.push(chip);
        continue;
      }
      if (entry.container && !containers.has(entry.container)) {
        containers.set(entry.container, entry.container.getBoundingClientRect());
      }
      visible.push({ entry, chip, rects, clip });
    }

    // Apply all visibility changes together, so measuring one newly visible
    // chip never flushes layout for each of the other chips independently.
    for (const chip of hidden) {
      if (!chip.isConnected) chipLayer.appendChild(chip);
      if (!chip.hidden) chip.hidden = true;
    }
    for (const { chip } of visible) {
      if (!chip.isConnected) chipLayer.appendChild(chip);
      if (chip.hidden) chip.hidden = false;
    }
    const pending = [];
    for (const { entry, chip, rects, clip } of visible) {
      const chipRect = chip.getBoundingClientRect();
      const width = chipRect.width || 66;
      const height = chipRect.height || 24;
      const firstRect = rects[0];
      const lastRect = rects[rects.length - 1];
      const containerRect = containers.get(entry.container);
      const gutterSpace = containerRect ? clip.right - containerRect.right : 0;

      let left;
      let top;
      let placement = "floating";
      if (containerRect && gutterSpace >= width + 14) {
        left = containerRect.right + 10;
        top = firstRect.top + (firstRect.height - height) / 2;
        placement = "gutter";
      } else if (lastRect.right + 6 + width <= clip.right - 6 && (!containerRect || lastRect.right >= containerRect.right - 56)) {
        left = lastRect.right + 6;
        top = lastRect.top + (lastRect.height - height) / 2;
      } else {
        left = clamp(lastRect.right - width, clip.left + 6, clip.right - width - 6);
        top = firstRect.top - height - 4;
        if (top < clip.top + 4) {
          top = Math.min(lastRect.bottom + 4, clip.bottom - height - 4);
        }
      }

      left = clamp(left, clip.left + 4, clip.right - width - 4);
      top = clamp(top, clip.top + 4, clip.bottom - height - 4);
      pending.push({
        entry,
        chip,
        left,
        top,
        width,
        height,
        clip,
        placement
      });
    }

    pending.sort((first, second) => {
      if (Math.abs(first.top - second.top) > 1) {
        return first.top - second.top;
      }
      return (first.entry.displayIndex || 0) - (second.entry.displayIndex || 0);
    });

    const placed = [];
    for (const item of pending) {
      let { left, top } = item;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const collision = placed.find((box) => {
          return left < box.right + 4
            && left + item.width > box.left - 4
            && top < box.bottom + 4
            && top + item.height > box.top - 4;
        });
        if (!collision) {
          break;
        }
        const nextTop = collision.bottom + 4;
        if (nextTop + item.height <= item.clip.bottom - 4) {
          top = nextTop;
        } else {
          left = Math.max(item.clip.left + 4, collision.left - item.width - 6);
          break;
        }
      }
      const x = `${Math.round(left)}px`;
      const y = `${Math.round(top)}px`;
      if (item.chip.dataset.placement !== item.placement) item.chip.dataset.placement = item.placement;
      if (item.chip.style.left !== x) item.chip.style.left = x;
      if (item.chip.style.top !== y) item.chip.style.top = y;
      placed.push({
        left,
        top,
        right: left + item.width,
        bottom: top + item.height
      });
    }
  }

  function isTargetCompatible(target, entry) {
    if (!target || !entry.container) {
      return true;
    }
    const element = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
    if (!element || element.nodeType !== Node.ELEMENT_NODE) {
      return true;
    }
    if (entry.container.contains(element) || element.contains(entry.container)) {
      return true;
    }
    return Array.isArray(entry.hitElements) && entry.hitElements.some((surface) => {
      return surface && (surface.contains(element) || element.contains(surface));
    });
  }

  function hitTest(clientX, clientY, target = null) {
    pruneDisconnectedEntries();
    if (entries.size === 0 || !Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return { threadIds: [], rect: null };
    }

    const matches = [];
    for (const entry of entries.values()) {
      if (!isTargetCompatible(target, entry)) {
        continue;
      }
      const rects = getEntryClientRects(entry);
      let matchedRect = null;
      let totalArea = 0;
      for (const rect of rects) {
        totalArea += rect.width * rect.height;
        if (
          !matchedRect
          && clientX >= rect.left - HIT_TOLERANCE_PX
          && clientX <= rect.right + HIT_TOLERANCE_PX
          && clientY >= rect.top - HIT_TOLERANCE_PX
          && clientY <= rect.bottom + HIT_TOLERANCE_PX
        ) {
          matchedRect = rect;
        }
      }
      if (!matchedRect && Array.isArray(entry.hitElements)) {
        for (const element of entry.hitElements) {
          if (!element || !element.isConnected) {
            continue;
          }
          const rect = element.getBoundingClientRect();
          if (
            rect.width > 0.5
            && rect.height > 0.5
            && clientX >= rect.left - HIT_TOLERANCE_PX
            && clientX <= rect.right + HIT_TOLERANCE_PX
            && clientY >= rect.top - HIT_TOLERANCE_PX
            && clientY <= rect.bottom + HIT_TOLERANCE_PX
          ) {
            matchedRect = rect;
            totalArea = totalArea || rect.width * rect.height;
            break;
          }
        }
      }
      if (matchedRect) {
        matches.push({
          threadId: entry.threadId,
          area: totalArea || matchedRect.width * matchedRect.height,
          displayIndex: entry.displayIndex || 0,
          rect: matchedRect
        });
      }
    }

    if (matches.length === 0) {
      return { threadIds: [], rect: null };
    }

    matches.sort((first, second) => {
      if (Math.abs(first.area - second.area) > 20) {
        return first.area - second.area;
      }
      return second.displayIndex - first.displayIndex;
    });

    return {
      threadIds: matches.map((item) => item.threadId),
      rect: matches[0].rect
    };
  }

  function createRangesFromSlices(slices) {
    const ranges = [];
    if (!Array.isArray(slices)) {
      return ranges;
    }
    for (const slice of slices) {
      if (!slice || !slice.node || !slice.node.isConnected) {
        continue;
      }
      if (slice.end <= slice.start) {
        continue;
      }
      try {
        const range = document.createRange();
        range.setStart(slice.node, slice.start);
        range.setEnd(slice.node, slice.end);
        ranges.push(range);
      } catch (_error) {
        // Ignore malformed slices.
      }
    }
    return ranges;
  }

  function createRangesForSurface(surface) {
    if (!surface || !surface.isConnected) {
      return [];
    }
    const visualRoot = surface.querySelector(".katex-html") || surface;
    const walker = document.createTreeWalker(visualRoot, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || /^\s+$/.test(node.nodeValue)) {
          return NodeFilter.FILTER_REJECT;
        }
        const parent = node.parentElement;
        if (!parent || parent.closest(".katex-mathml, annotation, script, style")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const ranges = [];
    let node = walker.nextNode();
    while (node) {
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, node.nodeValue.length);
      ranges.push(range);
      node = walker.nextNode();
    }
    if (ranges.length === 0) {
      try {
        const fallback = document.createRange();
        fallback.selectNodeContents(visualRoot);
        if (!fallback.collapsed) {
          ranges.push(fallback);
        }
      } catch (_error) {
        // Ignore fallback error.
      }
    }
    return ranges;
  }

  function getStats() {
    const counts = {};
    ALL_HIGHLIGHT_NAMES.forEach((name) => {
      const hl = isSupported() ? CSS.highlights.get(name) : null;
      counts[name] = hl ? hl.size : 0;
    });
    return {
      supported: isSupported(),
      activeThreadId,
      threadCount: entries.size,
      chipCount: chipLayer ? chipLayer.querySelectorAll(".cgqa-highlight-chip").length : 0,
      rangeCounts: counts
    };
  }

  globalThis.CGQAQuoteHighlights = {
    isSupported,
    batchUpdates,
    syncThreadMark,
    registerThread,
    hasThread,
    promoteThread,
    updateThread,
    setActiveThread,
    removeThread,
    clear,
    hitTest,
    scheduleLayout,
    syncLayout,
    createRangesFromSlices,
    createRangesForSurface,
    getStats
  };
})();
