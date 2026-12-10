// Development-only browser checks for non-intrusive CSS Custom Highlight API
// quote highlights, floating chips, hit-testing, 5-theme light/dark contrast,
// DeepSeek read-only formula highlights, lifecycle cleanup and DOM fallback.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");
const project = path.resolve(__dirname, "..");

function modernMessage(role, id, body) {
  const content = role === "user"
    ? `<div data-user-message-bubble>${body}</div>`
    : `<div data-chatgpt-selection-message-id='${id}'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-rZKhxa'><div class='DilResponseRoot-HfQrEh'>${body}</div></div></div></div>`;
  return `<div data-chatgpt-search-message-ids='${id}'><div class='block-BQZwFn'>${content}</div></div>`;
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {})
  });
  try {
    await checkThreeProvidersZeroDomIntrusion(browser);
    await checkThemesLightDarkAndOverlaps(browser);
    await checkRuntimeClickDragOverlapScrollAndTeardown(browser);
    await checkFallbackWhenCustomHighlightUnavailable(browser);
  } finally {
    await browser.close();
  }
}

async function loadDriverPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.setContent("<!doctype html><meta charset='UTF-8'><main id='fixture' style='max-width:720px;margin:40px auto;'></main>");
  for (const file of ["src/theme.css", "src/styles.css"]) {
    await page.addStyleTag({ path: path.join(project, file) });
  }
  await page.evaluate(() => {
    globalThis.CGQAProviderInputBlocker = { create: () => ({ setBlocked() {} }) };
  });
  for (const file of [
    "src/theme.js",
    "src/sanitize.js",
    "src/quote-highlights.js",
    "src/sidebar.js",
    "src/providers/chatgpt-dom.js",
    "src/providers/gemini-dom.js",
    "src/providers/deepseek-dom.js"
  ]) {
    await page.addScriptTag({ path: path.join(project, file) });
  }
  return { page, errors };
}

async function checkThreeProvidersZeroDomIntrusion(browser) {
  const { page, errors } = await loadDriverPage(browser);
  try {
    // 1. ChatGPT DIL prose + inline code: zero splitText, zero inserted <span>
    const chatgptResult = await page.evaluate((markup) => {
      const fixture = document.querySelector("#fixture");
      fixture.innerHTML = markup;
      const p = document.querySelector("#cg-prose");
      const code = document.querySelector("#cg-code");
      const beforeHtml = p.innerHTML;
      const beforeChildCount = p.childNodes.length;
      const firstTextNode = p.firstChild;
      const codeTextNode = code.firstChild;

      const range = document.createRange();
      range.setStart(firstTextNode, 0);
      range.setEnd(codeTextNode, codeTextNode.nodeValue.length);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const selected = CGQAChatGPTDom.validateSelection(selection);
      const thread = {
        threadId: "cg-1", quoteId: "q-1", displayIndex: 1,
        sourceTurnId: CGQAChatGPTDom.getTurnId(selected.turn),
        sourceMessageId: selected.sourceMessageId,
        quoteText: selected.exactText,
        messages: [],
        anchor: {
          threadId: "cg-1", quoteId: "q-1", markdownIndex: selected.markdownIndex,
          startOffset: selected.startOffset, endOffset: selected.endOffset,
          exactText: selected.exactText, prefixText: selected.prefixText, suffixText: selected.suffixText
        }
      };

      const draftOk = CGQAChatGPTDom.renderDraftThreadMark(thread, selected.markdown, selected.range);
      const draftStats = CGQAQuoteHighlights.getStats();
      const domUnchangedAfterDraft = p.innerHTML === beforeHtml
        && p.childNodes.length === beforeChildCount
        && p.firstChild === firstTextNode
        && code.firstChild === codeTextNode
        && document.querySelectorAll(".cgqa-quote-mark").length === 0;

      thread.messages.push({ role: "user", content: "Explain this" });
      const promoted = CGQAChatGPTDom.promoteThreadMark(thread);
      const promotedChipText = document.querySelector(".cgqa-highlight-chip")?.textContent;
      const promotedStats = CGQAQuoteHighlights.getStats();

      CGQAChatGPTDom.setActiveMark("cg-1");
      const activeStats = CGQAQuoteHighlights.getStats();

      CGQAChatGPTDom.clearRenderedMarks();
      const clearedStats = CGQAQuoteHighlights.getStats();
      const restored = CGQAChatGPTDom.renderThreadMark(thread);
      const restoredDomUnchanged = p.innerHTML === beforeHtml && document.querySelectorAll(".cgqa-quote-mark").length === 0;
      const restoredStats = CGQAQuoteHighlights.getStats();

      CGQAChatGPTDom.removeThreadMark("cg-1");
      const removedStats = CGQAQuoteHighlights.getStats();
      const layerRemaining = document.querySelectorAll(".cgqa-highlight-chip-layer").length;

      return {
        ok: selected.ok, draftOk, domUnchangedAfterDraft, draftStats,
        promoted, promotedChipText, promotedStats, activeStats,
        clearedStats, restored, restoredDomUnchanged, restoredStats,
        removedStats, layerRemaining
      };
    }, modernMessage("assistant", "m-1", "<p id='cg-prose'>Alpha <code id='cg-code'>mypipe</code> omega.</p>"));

    assert.equal(chatgptResult.ok, true);
    assert.equal(chatgptResult.draftOk, true);
    assert.equal(chatgptResult.domUnchangedAfterDraft, true, "ChatGPT DIL prose/inline-code DOM must remain 100% untouched");
    assert.equal(chatgptResult.draftStats.rangeCounts["cgqa-quote-draft"], 2);
    assert.equal(chatgptResult.draftStats.chipCount, 1);
    assert.equal(chatgptResult.promoted, true);
    assert.equal(chatgptResult.promotedChipText, "提问 1 · 1");
    assert.equal(chatgptResult.promotedStats.rangeCounts["cgqa-quote"], 2);
    assert.equal(chatgptResult.promotedStats.rangeCounts["cgqa-quote-draft"], 0);
    assert.equal(chatgptResult.activeStats.rangeCounts["cgqa-quote-active"], 2);
    assert.equal(chatgptResult.clearedStats.threadCount, 0);
    assert.equal(chatgptResult.clearedStats.rangeCounts["cgqa-quote-active"], 0);
    assert.equal(chatgptResult.restored, true);
    assert.equal(chatgptResult.restoredDomUnchanged, true);
    assert.equal(chatgptResult.restoredStats.threadCount, 1);
    assert.equal(chatgptResult.removedStats.threadCount, 0);
    assert.equal(chatgptResult.layerRemaining, 0, "chip layer must be removed when no highlights remain");

    // 2. Gemini prose + inline code + formula surface: zero DOM intrusion
    const geminiResult = await page.evaluate(() => {
      const fixture = document.querySelector("#fixture");
      fixture.innerHTML = `<div class='conversation-container' id='g-turn-1'>
        <user-query><div>Q</div></user-query>
        <model-response><message-content><div class='markdown'>
          <p id='g-p'>Gemini <code>inline()</code> prose.</p>
          <div class='math-block' data-math='E=mc^2'><span class='katex'><span class='katex-mathml'><math><annotation encoding='application/x-tex'>E=mc^2</annotation></math></span><span class='katex-html' aria-hidden='true'><span id='g-formula'>E=mc2</span></span></span></div>
        </div></message-content></model-response>
      </div>`;
      const p = document.querySelector("#g-p");
      const beforeP = p.innerHTML;
      const r1 = document.createRange();
      r1.selectNodeContents(p);
      getSelection().removeAllRanges();
      getSelection().addRange(r1);
      const sel1 = CGQAGeminiDom.validateSelection(getSelection());
      const t1 = {
        threadId: "gm-1", quoteId: "gq-1", displayIndex: 1, sourceTurnId: "g-turn-1", sourceMessageId: "g-turn-1",
        quoteText: sel1.exactText, messages: [{ role: "user", content: "q" }],
        anchor: { threadId: "gm-1", quoteId: "gq-1", startOffset: sel1.startOffset, endOffset: sel1.endOffset, exactText: sel1.exactText, prefixText: sel1.prefixText, suffixText: sel1.suffixText }
      };
      const m1 = CGQAGeminiDom.renderDraftThreadMark(t1, sel1.markdown, sel1.range);

      const fNode = document.querySelector("#g-formula");
      const mathBlock = document.querySelector(".math-block");
      const beforeMathClass = mathBlock.className;
      const r2 = document.createRange();
      r2.selectNodeContents(fNode);
      getSelection().removeAllRanges();
      getSelection().addRange(r2);
      const sel2 = CGQAGeminiDom.validateSelection(getSelection());
      const t2 = {
        threadId: "gm-2", quoteId: "gq-2", displayIndex: 2, sourceTurnId: "g-turn-1", sourceMessageId: "g-turn-1",
        quoteText: sel2.exactText, messages: [{ role: "user", content: "q2" }],
        anchor: { threadId: "gm-2", quoteId: "gq-2", startOffset: sel2.startOffset, endOffset: sel2.endOffset, exactText: sel2.exactText, prefixText: sel2.prefixText, suffixText: sel2.suffixText }
      };
      const m2 = CGQAGeminiDom.renderDraftThreadMark(t2, sel2.markdown, sel2.range);
      const stats = CGQAQuoteHighlights.getStats();
      const domUntouched = p.innerHTML === beforeP && mathBlock.className === beforeMathClass && document.querySelectorAll(".cgqa-quote-mark").length === 0;
      CGQAGeminiDom.clearRenderedMarks();
      return { ok1: sel1.ok, ok2: sel2.ok, m1, m2, stats, domUntouched };
    });
    assert.equal(geminiResult.ok1, true);
    assert.equal(geminiResult.ok2, true);
    assert.equal(geminiResult.m1, true);
    assert.equal(geminiResult.m2, true);
    assert.equal(geminiResult.domUntouched, true, "Gemini prose and formula DOM must stay untouched");
    assert.equal(geminiResult.stats.threadCount, 2);

    // 3. DeepSeek prose + complete formula read-only CSS.highlights (zero mutation on fragile .katex)
    const deepseekResult = await page.evaluate(() => {
      const fixture = document.querySelector("#fixture");
      fixture.innerHTML = `<div class='ds-virtual-list--printable'>
        <div data-virtual-list-item-key='ds-turn-1'>
          <div class='ds-assistant-message-main-content'>
            <p id='ds-p'>DeepSeek plain explanation text.</p>
            <div class='katex-display'><span class='katex'><span class='katex-mathml'><math><annotation encoding='application/x-tex'>a^2+b^2=c^2</annotation></math></span><span class='katex-html' aria-hidden='true'><span id='ds-f'>a2+b2=c2</span></span></span></div>
            <pre><code id='ds-code'>const x = 42;</code></pre>
          </div>
        </div>
      </div>`;
      const katexDisplay = document.querySelector(".katex-display");
      const beforeFormulaHtml = katexDisplay.outerHTML;
      const fRange = document.createRange();
      fRange.selectNodeContents(document.querySelector("#ds-f"));
      getSelection().removeAllRanges();
      getSelection().addRange(fRange);
      const selF = CGQADeepSeekDom.validateSelection(getSelection());
      const fThread = {
        threadId: "ds-f-1", quoteId: "ds-fq-1", displayIndex: 1,
        sourceTurnId: "ds-turn-1", sourceMessageId: "ds-turn-1",
        quoteText: selF.exactText, messages: [{ role: "user", content: "Explain theorem" }],
        anchor: {
          threadId: "ds-f-1", quoteId: "ds-fq-1",
          startOffset: selF.startOffset, endOffset: selF.endOffset,
          exactText: selF.exactText, prefixText: selF.prefixText, suffixText: selF.suffixText
        }
      };
      const fMarked = CGQADeepSeekDom.renderDraftThreadMark(fThread, selF.markdown, selF.range);
      const fRect = document.querySelector("#ds-f").getBoundingClientRect();
      const fHit = CGQAQuoteHighlights.hitTest(fRect.left + fRect.width / 2, fRect.top + fRect.height / 2, document.querySelector("#ds-f"));
      const formulaDomUnchanged = katexDisplay.outerHTML === beforeFormulaHtml;
      const statsDraft = CGQAQuoteHighlights.getStats();

      // Clear and restore formula via anchor
      CGQADeepSeekDom.clearRenderedMarks();
      const fRestored = CGQADeepSeekDom.renderThreadMark(fThread);
      const statsRestored = CGQAQuoteHighlights.getStats();

      // Code block still uses block reference bar
      const cRange = document.createRange();
      cRange.selectNodeContents(document.querySelector("#ds-code"));
      getSelection().removeAllRanges();
      getSelection().addRange(cRange);
      const selC = CGQADeepSeekDom.validateSelection(getSelection());
      const cThread = { threadId: "ds-c-1", quoteId: "ds-cq-1", displayIndex: 2, messages: [] };
      const cMarked = CGQADeepSeekDom.renderDraftThreadMark(cThread, selC.markdown, selC.range);
      const blockBars = document.querySelectorAll(".cgqa-block-reference-bar").length;

      CGQADeepSeekDom.clearRenderedMarks();
      return {
        selFOk: selF.ok, fMarked, fHitIds: fHit.threadIds, formulaDomUnchanged,
        statsDraft, fRestored, statsRestored, cMarked, blockBars
      };
    });
    assert.equal(deepseekResult.selFOk, true);
    assert.equal(deepseekResult.fMarked, true);
    assert.equal(deepseekResult.formulaDomUnchanged, true, "DeepSeek formula DOM must remain 100% read-only");
    assert.deepEqual(deepseekResult.fHitIds, ["ds-f-1"]);
    assert.equal(deepseekResult.statsDraft.threadCount, 1);
    assert.equal(deepseekResult.statsDraft.chipCount, 1);
    assert.equal(deepseekResult.fRestored, true);
    assert.equal(deepseekResult.statsRestored.threadCount, 1);
    assert.equal(deepseekResult.cMarked, true);
    assert.equal(deepseekResult.blockBars, 1, "code blocks keep conservative block reference bar");

    assert.deepEqual(errors, []);
    console.log("PASS zero DOM intrusion across ChatGPT DIL, Gemini, and DeepSeek (including read-only DeepSeek formula CSS.highlights & preserved code block bars)");
  } finally {
    await page.close();
  }
}

async function checkThemesLightDarkAndOverlaps(browser) {
  const { page, errors } = await loadDriverPage(browser);
  try {
    const result = await page.evaluate((markup) => {
      document.querySelector("#fixture").innerHTML = markup;
      const p = document.querySelector("#p");
      const textNode = p.firstChild;
      const r1 = document.createRange();
      r1.setStart(textNode, 0);
      r1.setEnd(textNode, 18);
      const r2 = document.createRange();
      r2.setStart(textNode, 6);
      r2.setEnd(textNode, 24);

      const t1 = { threadId: "ov-1", quoteId: "ovq-1", displayIndex: 1, messages: [{ role: "user", content: "q1" }] };
      const t2 = { threadId: "ov-2", quoteId: "ovq-2", displayIndex: 2, messages: [{ role: "user", content: "q2" }] };
      CGQAQuoteHighlights.registerThread(t1, { ranges: [r1], container: p.parentElement, draft: false });
      CGQAQuoteHighlights.registerThread(t2, { ranges: [r2], container: p.parentElement, draft: false });

      const overlapSize = CSS.highlights.get("cgqa-quote-overlap")?.size || 0;
      const overlapRange = overlapSize ? [...CSS.highlights.get("cgqa-quote-overlap")][0] : null;
      const overlapText = overlapRange ? overlapRange.toString() : "";

      const themes = ["green", "pink", "blue", "gold", "slate"];
      const lightColors = {};
      const darkColors = {};
      const bodyDarkColors = {};

      document.documentElement.classList.add("light");
      CGQATheme.syncDocumentColorScheme();
      for (const theme of themes) {
        CGQATheme.applyTheme(theme);
        lightColors[theme] = {
          quoteBg: getComputedStyle(p, "::highlight(cgqa-quote)").backgroundColor,
          activeBg: getComputedStyle(p, "::highlight(cgqa-quote-active)").backgroundColor,
          overlapBg: getComputedStyle(p, "::highlight(cgqa-quote-overlap)").backgroundColor,
          text: getComputedStyle(p, "::highlight(cgqa-quote)").color
        };
      }

      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark");
      CGQATheme.syncDocumentColorScheme();
      for (const theme of themes) {
        CGQATheme.applyTheme(theme);
        darkColors[theme] = {
          quoteBg: getComputedStyle(p, "::highlight(cgqa-quote)").backgroundColor,
          activeBg: getComputedStyle(p, "::highlight(cgqa-quote-active)").backgroundColor,
          overlapBg: getComputedStyle(p, "::highlight(cgqa-quote-overlap)").backgroundColor,
          text: getComputedStyle(p, "::highlight(cgqa-quote)").color
        };
      }

      document.documentElement.classList.remove("dark");
      document.body.classList.add("dark");
      CGQATheme.syncDocumentColorScheme();
      CGQATheme.applyTheme("blue");
      bodyDarkColors.blue = {
        quoteBg: getComputedStyle(p, "::highlight(cgqa-quote)").backgroundColor,
        text: getComputedStyle(p, "::highlight(cgqa-quote)").color
      };

      CGQAQuoteHighlights.clear();
      CGQATheme.clearDocumentColorScheme();
      return { overlapSize, overlapText, lightColors, darkColors, bodyDarkColors, hostAttrAfterClear: document.documentElement.dataset.cgqaHostScheme || "" };
    }, modernMessage("assistant", "m-ov", "<p id='p'>Alpha Beta Gamma Delta Epsilon</p>"));

    assert.equal(result.overlapSize, 1, "overlapping highlight region must register in cgqa-quote-overlap");
    assert.equal(result.overlapText, "Beta Gamma D");

    const lightUnique = new Set(Object.values(result.lightColors).map((c) => c.quoteBg));
    const darkUnique = new Set(Object.values(result.darkColors).map((c) => c.quoteBg));
    assert.equal(lightUnique.size, 5, "all 5 themes must produce distinct light highlight backgrounds");
    assert.equal(darkUnique.size, 5, "all 5 themes must produce distinct dark highlight backgrounds");
    for (const theme of ["green", "pink", "blue", "gold", "slate"]) {
      assert.notEqual(result.lightColors[theme].quoteBg, result.darkColors[theme].quoteBg, `${theme}: light and dark highlight backgrounds must adapt`);
      assert.equal(result.darkColors[theme].text, "rgb(248, 250, 252)", `${theme}: dark mode highlight text must stay high contrast`);
    }
    assert.equal(result.bodyDarkColors.blue.quoteBg, result.darkColors.blue.quoteBg, "body.dark syncs host scheme for ::highlight");
    assert.equal(result.hostAttrAfterClear, "");
    assert.deepEqual(errors, []);
    console.log("PASS 5-theme light/dark ::highlight contrast and exact overlap highlight layer");
  } finally {
    await page.close();
  }
}

async function checkRuntimeClickDragOverlapScrollAndTeardown(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.route("**/*", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset='UTF-8'>
      <main id='chat' class='thread-scroll-container' style='overflow-y:auto;height:280px;width:980px;margin:20px auto;'>
        <div style='max-width:600px;margin:0 auto;'>
          ${modernMessage("assistant", "m-rt", "<p id='p1'>Alpha Beta Gamma Delta Epsilon Zeta.</p><p id='p2'>Second line <button id='inline-btn' type='button'>InlineBtn</button>.</p><div style='height:900px'>Spacer</div>")}
        </div>
      </main>`
  }));
  await page.goto("https://chatgpt.com/c/cgqa-hl-runtime");
  for (const file of ["src/theme.css", "src/styles.css"]) {
    await page.addStyleTag({ path: path.join(project, file) });
  }
  await page.evaluate(() => {
    const values = {};
    const changeListeners = new Set();
    const messageListeners = new Set();
    const connectListeners = new Set();
    globalThis.chrome = {
      runtime: {
        id: "cgqa-hl-test",
        onMessage: { addListener(fn) { messageListeners.add(fn); }, removeListener(fn) { messageListeners.delete(fn); } },
        onConnect: { addListener(fn) { connectListeners.add(fn); }, removeListener(fn) { connectListeners.delete(fn); } },
        sendMessage(_msg, cb) { if (cb) cb({ ok: true }); }
      },
      storage: {
        onChanged: { addListener(fn) { changeListeners.add(fn); }, removeListener(fn) { changeListeners.delete(fn); } },
        local: {
          get(keys, cb) {
            const res = keys === null ? values : Object.fromEntries(keys.map((k) => [k, values[k]]));
            queueMicrotask(() => cb(structuredClone(res)));
          },
          set(update, cb) { Object.assign(values, structuredClone(update)); queueMicrotask(cb); },
          remove(keys, cb) { for (const k of Array.isArray(keys) ? keys : [keys]) delete values[k]; queueMicrotask(cb); }
        }
      }
    };
  });
  for (const file of [
    "src/theme.js", "src/storage.js", "src/sanitize.js", "src/provider-input-blocker.js",
    "src/scroll-lock.js", "src/quote-highlights.js", "src/providers/chatgpt-dom.js",
    "src/providers/chatgpt.js", "src/provider.js", "src/sidebar.js", "src/content.js"
  ]) {
    await page.addScriptTag({ path: path.join(project, file) });
  }
  await page.locator(".cgqa-quick-ask-dock").waitFor();

  try {
    // Seed 2 overlapping persisted threads via storage & re-init/restore
    await page.evaluate(async () => {
      const p1 = document.querySelector("#p1");
      const makeThread = async (id, idx, start, end) => {
        const range = document.createRange();
        range.setStart(p1.firstChild, start);
        range.setEnd(p1.firstChild, end);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        const sel = CGQAChatGPTDom.validateSelection(getSelection());
        const thread = {
          threadId: id, quoteId: `q-${id}`, displayIndex: idx,
          sourceProviderId: "chatgpt", sourceProviderLabel: "ChatGPT",
          sourceConversationId: "cgqa-hl-runtime",
          sourceTurnId: CGQAChatGPTDom.getTurnId(sel.turn), sourceMessageId: sel.sourceMessageId,
          quoteText: sel.exactText,
          anchor: {
            threadId: id, quoteId: `q-${id}`, sourceProviderId: "chatgpt", sourceConversationId: "cgqa-hl-runtime",
            sourceTurnId: CGQAChatGPTDom.getTurnId(sel.turn), sourceMessageId: sel.sourceMessageId,
            startOffset: sel.startOffset, endOffset: sel.endOffset, markdownIndex: sel.markdownIndex,
            exactText: sel.exactText, prefixText: sel.prefixText, suffixText: sel.suffixText
          },
          messages: [{ role: "user", content: `Question ${idx}`, status: "completed", createdAt: Date.now() }],
          mainChatItems: [], createdAt: Date.now(), updatedAt: Date.now()
        };
        await CGQAStorage.saveThread(thread);
      };
      await makeThread("t-1", 1, 0, 16);   // "Alpha Beta Gamma"
      await makeThread("t-2", 2, 6, 22);   // "Beta Gamma Delta"
      getSelection().removeAllRanges();
      CGQAApp.destroy();
    });
    await page.addScriptTag({ path: path.join(project, "src/content.js") });
    await page.waitForFunction(() => CGQAQuoteHighlights.getStats().threadCount === 2);

    // Measure exact coordinates of non-overlapping "Alpha" (t-1 only) and overlapping "Beta" (t-1 + t-2)
    const coords = await page.evaluate(() => {
      const textNode = document.querySelector("#p1").firstChild;
      const pt = (s, e) => {
        const r = document.createRange();
        r.setStart(textNode, s); r.setEnd(textNode, e);
        const rect = r.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, left: rect.left, right: rect.right };
      };
      return { alpha: pt(0, 5), beta: pt(6, 10) };
    });

    // 1. Drag-selecting inside "Alpha" MUST NOT open thread!
    await page.mouse.move(coords.alpha.left + 1, coords.alpha.y);
    await page.mouse.down();
    await page.mouse.move(coords.alpha.right - 1, coords.alpha.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    assert.equal(await page.locator(".cgqa-root").count(), 0, "drag-selecting inside highlight must not open thread");
    await page.evaluate(() => {
      getSelection().removeAllRanges();
      CGQASidebar.hideSelectionMenu();
    });

    // 2. Multi-click (detail > 1) and click while text selection is active MUST NOT open thread!
    await page.evaluate(({ x, y }) => {
      const p1 = document.querySelector("#p1");
      p1.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 2 }));
    }, coords.alpha);
    await page.waitForTimeout(40);
    assert.equal(await page.locator(".cgqa-root").count(), 0, "multi-click (detail > 1) inside highlight must not open thread");

    // Clicking an inline button inside/over a highlight area must not open thread
    await page.evaluate(() => {
      const btn = document.querySelector("#inline-btn");
      btn.click();
    });
    assert.equal(await page.locator(".cgqa-root").count(), 0, "clicking interactive button must not open thread");

    // 3. Single click inside "Alpha" opens t-1!
    await page.mouse.click(coords.alpha.x, coords.alpha.y);
    await page.locator(".cgqa-root").waitFor();
    assert.equal(await page.locator(".cgqa-panel-title").textContent(), "提问 1");
    assert.equal(await page.evaluate(() => CSS.highlights.get("cgqa-quote-active")?.size), 1);

    // Close panel
    await page.locator(".cgqa-panel-header > .cgqa-icon-button").click();
    assert.equal(await page.locator(".cgqa-root").count(), 0);
    assert.equal(await page.evaluate(() => CSS.highlights.get("cgqa-quote-active")?.size || 0), 0);

    // 4. Single click inside overlapping "Beta" opens thread choice menu with both threads!
    await page.mouse.click(coords.beta.x, coords.beta.y);
    await page.locator(".cgqa-thread-choice-menu").waitFor();
    assert.equal(await page.locator(".cgqa-thread-choice-menu button").count(), 2);
    await page.locator(".cgqa-thread-choice-menu button").filter({ hasText: "提问 2" }).click();
    await page.locator(".cgqa-root").waitFor();
    assert.equal(await page.locator(".cgqa-panel-title").textContent(), "提问 2");
    await page.locator(".cgqa-panel-header > .cgqa-icon-button").click();

    // 5. Scroll out of scroll container hides chips cleanly; scroll back restores them!
    const beforeHidden = await page.evaluate(() => [...document.querySelectorAll(".cgqa-highlight-chip")].map((c) => c.hidden));
    assert.deepEqual(beforeHidden, [false, false]);
    await page.evaluate(() => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 500;
      chat.dispatchEvent(new Event("scroll"));
    });
    await page.waitForTimeout(60);
    const afterScrollOut = await page.evaluate(() => [...document.querySelectorAll(".cgqa-highlight-chip")].map((c) => c.hidden));
    assert.deepEqual(afterScrollOut, [true, true], "chips must hide when highlights scroll outside container");
    await page.evaluate(() => {
      const chat = document.querySelector("#chat");
      chat.scrollTop = 0;
      chat.dispatchEvent(new Event("scroll"));
    });
    await page.waitForTimeout(60);
    const afterScrollBack = await page.evaluate(() => [...document.querySelectorAll(".cgqa-highlight-chip")].map((c) => c.hidden));
    assert.deepEqual(afterScrollBack, [false, false]);

    // 6. Destroy cleans up ALL CSS.highlights & floating chips!
    await page.evaluate(() => CGQAApp.destroy());
    const afterDestroy = await page.evaluate(() => ({
      stats: CGQAQuoteHighlights.getStats(),
      chips: document.querySelectorAll(".cgqa-highlight-chip-layer, .cgqa-quote-chip").length
    }));
    assert.equal(afterDestroy.stats.threadCount, 0);
    assert.equal(afterDestroy.stats.rangeCounts["cgqa-quote"], 0);
    assert.equal(afterDestroy.stats.rangeCounts["cgqa-quote-overlap"], 0);
    assert.equal(afterDestroy.chips, 0);
    assert.deepEqual(errors, []);
    console.log("PASS runtime CSS.highlights: click hit-testing, drag/double-click anti-accidental-open, overlap choice menu, scroll clipping and destroy cleanup");
  } finally {
    await page.close();
  }
}

async function checkFallbackWhenCustomHighlightUnavailable(browser) {
  const { page, errors } = await loadDriverPage(browser);
  try {
    const result = await page.evaluate((markup) => {
      // Simulate browser without CSS Custom Highlight API
      Object.defineProperty(CSS, "highlights", { value: undefined, configurable: true });
      const supported = CGQAQuoteHighlights.isSupported();
      document.querySelector("#fixture").innerHTML = markup;
      const p = document.querySelector("#fb-p");
      const r = document.createRange();
      r.selectNodeContents(p);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      const sel = CGQAChatGPTDom.validateSelection(getSelection());
      const thread = {
        threadId: "fb-1", quoteId: "fbq-1", displayIndex: 1, messages: [],
        anchor: { threadId: "fb-1", quoteId: "fbq-1", startOffset: sel.startOffset, endOffset: sel.endOffset, exactText: sel.exactText, prefixText: sel.prefixText, suffixText: sel.suffixText }
      };
      const marked = CGQAChatGPTDom.renderDraftThreadMark(thread, sel.markdown, sel.range);
      const domMarks = document.querySelectorAll(".cgqa-quote-mark").length;
      const domChips = document.querySelectorAll(".cgqa-quote-chip:not(.cgqa-highlight-chip)").length;
      CGQAChatGPTDom.clearRenderedMarks();
      const afterClear = document.querySelectorAll(".cgqa-quote-mark, .cgqa-quote-chip").length;

      // DeepSeek formula fallback stays safe no-op without mutating .katex
      document.querySelector("#fixture").innerHTML = `<div class='ds-virtual-list--printable'><div data-virtual-list-item-key='ds-fb'><div class='ds-assistant-message-main-content'><div class='katex-display'><span class='katex'><span class='katex-mathml'><math><annotation encoding='application/x-tex'>x^2</annotation></math></span><span class='katex-html' aria-hidden='true'><span id='ds-fb-f'>x2</span></span></span></div></div></div></div>`;
      const katexHtmlBefore = document.querySelector(".katex-display").outerHTML;
      const fr = document.createRange();
      fr.selectNodeContents(document.querySelector("#ds-fb-f"));
      getSelection().removeAllRanges();
      getSelection().addRange(fr);
      const dsSel = CGQADeepSeekDom.validateSelection(getSelection());
      const dsMarked = CGQADeepSeekDom.renderDraftThreadMark({ threadId: "ds-fb-t", quoteId: "ds-fb-q", displayIndex: 1, messages: [] }, dsSel.markdown, dsSel.range);
      const dsKatexUntouched = document.querySelector(".katex-display").outerHTML === katexHtmlBefore;
      return { supported, marked, domMarks, domChips, afterClear, dsMarked, dsKatexUntouched };
    }, modernMessage("assistant", "m-fb", "<p id='fb-p'>Fallback plain paragraph.</p>"));

    assert.equal(result.supported, false);
    assert.equal(result.marked, true);
    assert.equal(result.domMarks, 1, "fallback must render legacy .cgqa-quote-mark span");
    assert.equal(result.domChips, 1, "fallback must render legacy inline sibling .cgqa-quote-chip");
    assert.equal(result.afterClear, 0);
    assert.equal(result.dsMarked, true);
    assert.equal(result.dsKatexUntouched, true, "DeepSeek fallback formula stays conservative without mutating .katex");
    assert.deepEqual(errors, []);
    console.log("PASS graceful fallback to legacy DOM marks when CSS.highlights is unavailable");
  } finally {
    await page.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
