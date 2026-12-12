// Development-only browser checks. No dependency is added to the extension.
// Use an existing Playwright installation via CGQA_PLAYWRIGHT_MODULE and an
// optional Chromium executable via CGQA_BROWSER_PATH, or Playwright defaults.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");
const project = path.resolve(__dirname, "..");

// The user's renderer ancestry has no legacy role/test-id attributes. The
// message attributes here come from a separate current-DOM probe; do not wrap
// this fixture in old assistant/article markers, which would mask the failure.
function modernMessage(role, id, body, streaming = false) {
  const content = role === "user" ? `<div data-user-message-bubble>${body}</div>`
    : `<div ${streaming ? "" : `data-chatgpt-selection-message-id='${id}'`}><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-rZKhxa'><div class='my-4'><div class='relative PortalBoundary-TFj9W2'><div class='DilRenderer-tB76Jj DilResponseRoot-HfQrEh Reveal-k2IWvM'>${body}</div></div></div></div></div></div>`;
  return `<div data-chatgpt-search-message-ids='${id}'><div class='block-BQZwFn'>${content}</div></div>`;
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {})
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent("<!doctype html><meta charset='UTF-8'><main id='fixture'></main>");
    for (const file of ["src/theme.css", "src/styles.css"]) {
      await page.addStyleTag({ path: path.join(project, file) });
    }
    await page.evaluate(() => {
      globalThis.CGQAProviderInputBlocker = { create: () => ({ setBlocked() {} }) };
    });
    for (const file of ["src/sanitize.js", "src/quote-highlights.js", "src/sidebar.js", "src/providers/chatgpt-dom.js", "src/providers/gemini-dom.js", "src/providers/deepseek-dom.js"]) {
      await page.addScriptTag({ path: path.join(project, file) });
    }
    // Exercise the DOM fallback with the same shared mark helpers as the extension.
    await page.evaluate(() => { CGQAQuoteHighlights.isSupported = () => false; });
    async function fixture(html) {
      await page.evaluate((html) => {
        CGQASidebar.hideSelectionMenu();
        document.querySelector("#fixture").innerHTML = html;
        getSelection().removeAllRanges();
      }, html);
    }
    async function select(selector = "#chosen", endSelector = selector, driver = "CGQAChatGPTDom") {
      return page.evaluate(({ selector, endSelector, driver }) => {
        const start = document.querySelector(selector);
        const end = document.querySelector(endSelector);
        const range = document.createRange();
        range.setStart(start, 0);
        range.setEnd(end, end.childNodes.length);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        const result = globalThis[driver].validateSelection(selection);
        window.testSelection = result;
        return { ok: result.ok, reason: result.reason, code: result.code, messageId: result.sourceMessageId };
      }, { selector, endSelector, driver });
    }
    const body = "<p id='chosen'>Alpha <code>inline code</code> text.</p><p id='second'>Second paragraph.</p>";
    const old = `<section data-turn='assistant' data-testid='conversation-turn-1'><div data-message-author-role='assistant' data-message-id='message-1'><div class='markdown prose'>${body}</div></div></section>`;
    const variants = [
      ["original", old],
      ["article", old.replaceAll("section", "article")],
      ["changed body class", old.replace("markdown prose", "changed-body-class")],
      ["missing author wrapper", old.replace("data-message-author-role='assistant'", "")],
      ["both changed", old.replaceAll("section", "article").replace("markdown prose", "changed-body-class").replace("data-message-author-role='assistant'", "")],
      ["visual assistant role only", `<article data-testid='conversation-turn-1'><div class='agent-turn' data-message-id='message-1'><div class='markdown prose'>${body}</div></div></article>`],
      ["accessible speaker role only", `<article data-testid='conversation-turn-1'><h6 class='sr-only'>ChatGPT said:</h6><div data-message-id='message-1'><div class='markdown prose'>${body}</div></div></article>`],
      ["Chinese accessible speaker role", `<article data-testid='conversation-turn-1'><h6 class='sr-only'>ChatGPT 说：</h6><div data-message-id='message-1'><div class='changed-body-class'>${body}</div></div></article>`],
      ["mixed roles in a shared visual group", `<div class='group/turn-messages'><article data-turn='user'><p>User message</p></article>${old}</div>`],
      ["modern message without any legacy identity", modernMessage("assistant", "message-1", body)],
      ["modern streaming message before selection ID arrives", modernMessage("assistant", "message-1", body, true)],
      ["modern semantic body without renderer classes", `<div data-chatgpt-search-message-ids='message-1'><div data-markdown-text-style='assistant-message'>${body}</div></div>`],
      ["modern selection ID wins over multi-ID search metadata", modernMessage("assistant", "message-1", body).replace("data-chatgpt-search-message-ids='message-1'", "data-chatgpt-search-message-ids='older-fragment message-1'")],
      ["modern DIL fragments share one Markdown body", modernMessage("assistant", "message-1", `<div class='DilResponseRoot-fragmentA'><p id='chosen'>Alpha <code>inline code</code> text.</p></div><div class='DilResponseRoot-fragmentB'><p id='second'>Second paragraph.</p></div>`) ],
      ["reported DIL renderer structure", `<article data-turn='assistant' data-testid='conversation-turn-1'><div data-message-id='message-1'><div class='MarkdownRoot-rZKhxa'><div class='my-4'><div class='relative PortalBoundary-TFj9W2'><div class='DilRenderer-tB76Jj DilResponseRoot-HfQrEh Reveal-k2IWvM'>${body}</div></div></div></div></div></article>`],
      ["DIL fragments with different generated suffixes", `<article data-turn='assistant' data-testid='conversation-turn-1'><div data-message-id='message-1'><div class='MarkdownRoot-newHash'><div class='my-4'><div class='DilResponseRoot-fragmentA'><p id='chosen'>Alpha <code>inline code</code> text.</p></div></div><div class='my-4'><div class='DilResponseRoot-fragmentB'><p id='second'>Second paragraph.</p></div></div></div></div></article>`],
      ["role-only paragraph body", `<article data-turn='assistant' data-turn-id='turn-1'>${body}</article>`],
      ["mixed legacy and modern turns", `${old}<article data-turn='assistant' data-turn-id='turn-2'><div class='changed-body-class'><p>Modern second answer.</p></div></article>`]
    ];
    for (const [name, html] of variants) {
      await fixture(html);
      const result = await select("#chosen", "#second");
      assert.equal(result.ok, true, `${name}: ${result.reason}`);
      const records = await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().map((record) => ({
        text: record.text, html: record.html, messageId: record.messageId
      })));
      assert.equal(records.length, name === "mixed legacy and modern turns" ? 2 : 1, name);
      assert.ok(records[0].text.includes("Alpha") && records[0].text.includes("Second paragraph"), name);
      assert.ok(records[0].html.includes("<p") && records[0].html.includes("<code>"), name);
      if (name !== "role-only paragraph body") {
        assert.equal(result.messageId, "message-1", name);
        assert.equal(records[0].messageId, "message-1", name);
      }
    }
    console.log("PASS old/new/mixed role and body structures, multi-paragraph selection, safe HTML and stable message IDs");

    const cardAnswer = `<h2>Overall architecture</h2><div data-d-component='box'><div data-d-component='title'>Route A: vision language action</div><div data-d-component='text'>RT-1 → RT-2 → OpenVLA</div><div data-d-component='row'><span>Route B:</span><span>ACT → Diffusion Policy</span></div></div><h2>Comparison table</h2><table><tbody><tr><th>Model</th><th>Innovation</th></tr><tr><td>Octo</td><td>Cross-platform policy</td></tr></tbody></table><p id='tail'>Final conclusion.</p>`;
    for (const [name, html] of [
      ["nested Markdown introduction plus unwrapped card/table", `<div data-chatgpt-search-message-ids='long-answer'><div data-chatgpt-selection-message-id='long-answer'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-intro'><p>Opening explanation.</p></div>${cardAnswer}</div></div></div>`],
      ["body marker covers only the introduction", `<div data-chatgpt-search-message-ids='long-answer'><div data-chatgpt-selection-message-id='long-answer'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-intro'><p>Opening explanation.</p></div></div><div>${cardAnswer}</div></div><div role='toolbar'><button>Copy answer</button></div></div>`],
      ["Markdown fragments in separate wrappers", `<article data-turn='assistant' data-turn-id='long-answer'><div><div class='markdown'><p>Opening explanation.</p></div></div><div><div class='markdown'>${cardAnswer}</div></div></article>`],
      ["only the final thought section, including all its fragments", `<article data-turn='assistant' data-turn-id='long-answer'><div class='markdown'><p>Discarded preliminary explanation.</p></div><button>Thought for 8 seconds</button><div><div class='markdown'><p>Opening explanation.</p></div></div><div><div class='markdown'>${cardAnswer}</div></div></article>`]
    ]) {
      await fixture(html);
      for (const mode of ["stream", "final"]) {
        const record = await page.evaluate((mode) => CGQAChatGPTDom.getAssistantMessageRecords(null, { mode })[0], mode);
        for (const text of ["Opening explanation", "Overall architecture", "RT-1", "ACT", "Comparison table", "Cross-platform policy", "Final conclusion"]) {
          assert.ok(record?.text.includes(text), `${name} (${mode}) must include ${text}`);
        }
        assert.ok(record.html.includes("<table") && record.html.includes("<h2"), name);
        assert.equal(record.text.includes("Copy answer"), false);
        assert.equal(record.html.includes("Copy answer"), false);
        assert.equal(record.text.includes("Discarded preliminary"), false);
      }
    }
    console.log("PASS complete answers across Markdown, structured cards and tables; only explicit thought boundaries split capture");

    await fixture(`<article data-turn='assistant' data-turn-id='turn-1'><h6 class='sr-only'>ChatGPT says:</h6><details><summary>Thoughts</summary><p id='thought'>Private reasoning</p></details><p role='status' id='status'>Thinking</p><p>Thinking</p><div class='changed-body-class'>${body}</div><div role='toolbar'><button id='copy'>Copy</button></div></article>`);
    assert.equal((await select()).ok, true);
    const text = await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords()[0].text);
    for (const unwanted of ["ChatGPT says", "Private reasoning", "Thinking", "Copy"]) {
      assert.equal(text.includes(unwanted), false, unwanted);
    }
    for (const selector of ["#thought", "#status", "#copy"]) {
      assert.equal((await select(selector)).ok, false, selector);
    }
    await fixture(`<article data-turn='user' data-testid='conversation-turn-user'><div class='markdown'><p id='chosen'>User question</p></div></article>`);
    assert.equal((await select()).code, "not-assistant");
    await fixture("<article data-testid='conversation-turn-user'><div class='user-turn'><div class='markdown'><p id='chosen'>User message</p></div></div></article>");
    assert.equal((await select()).code, "not-assistant");
    await fixture("<article data-testid='conversation-turn-user'><h6 class='sr-only'>你说：</h6><div class='markdown'><p id='chosen'>User message</p></div></article>");
    assert.equal((await select()).code, "not-assistant");
    await fixture(modernMessage("user", "user-message", `<div class='MarkdownRoot-rZKhxa'><p id='chosen'>User message</p></div>`));
    assert.equal((await select()).code, "not-assistant");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAllTurnRecords()[0].text), "User message", "user bubble text is required to match hidden prompts and capture the following answer");
    await fixture("<div class='MarkdownRoot-rZKhxa'><div class='DilResponseRoot-HfQrEh'><p id='chosen'>Unknown author</p></div></div>");
    assert.equal((await select()).code, "unrecognized-turn", "renderer styling must not imply assistant identity");
    await fixture("<article data-testid='conversation-turn-unknown'><div class='markdown'><p id='chosen'>ChatGPT said:</p></div></article>");
    const noRole = await select();
    assert.equal(noRole.code, "unrecognized-turn", "body text must not be treated as a speaker label");
    assert.equal(noRole.reason.includes("跨回复"), false);
    await fixture("<article data-turn='assistant'><div id='chosen'>Plain assistant text container</div></article>");
    assert.equal((await select()).ok, true, "known assistant identity permits plain text containers");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords()[0].text), "Plain assistant text container");
    await fixture(`${old}<article data-turn='assistant' data-turn-id='turn-2'><p id='other'>Other answer</p></article>`);
    assert.equal((await select("#chosen", "#other")).code, "cross-turn", "cross-reply selection");
    await fixture(`<div class='agent-turn group/turn-messages'>${old}<article data-turn='assistant' data-turn-id='turn-2'><p id='other'>Other answer</p></article></div>`);
    assert.equal((await select("#chosen", "#other")).code, "cross-turn", "shared visual layout must not merge two assistant replies");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().length), 2);
    await fixture(`<div hidden>${modernMessage("assistant", "message-1", "<p>Stale answer</p>")}</div><article data-turn='assistant'>${modernMessage("assistant", "message-1", body)}</article>`);
    assert.equal((await select()).ok, true);
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().length), 1, "retained workspace and hybrid wrappers must not duplicate a reply");
    await fixture(`<div class='flex flex-col'>${modernMessage("assistant", "message-1", body)}${modernMessage("assistant", "message-2", "<p id='other'>Other answer</p>")}</div>`);
    assert.equal((await select("#chosen", "#other")).code, "cross-turn", "modern adjacent assistant messages stay distinct");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().length), 2);
    await fixture(`<section data-turn='assistant'><div data-message-author-role='assistant'><div class='markdown'><p id='chosen'>First segment.</p></div><button>Thoughts</button><div class='markdown'><p id='second'>Final segment.</p></div></div></section>`);
    assert.equal((await select("#chosen", "#second")).ok, false, "cross-thought segments");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords()[0].text), "Final segment.");
    await fixture("<article data-turn='assistant'><p role='status'>Thinking</p><p>Thought for 5 seconds</p><p>已思考5秒</p><p id='chosen'>First visible paragraph.</p><p>Second visible paragraph.</p><button>Copy</button></article>");
    assert.equal((await select()).ok, true);
    for (const mode of ["stream", "final"]) {
      const record = await page.evaluate((mode) => CGQAChatGPTDom.getAssistantMessageRecords(null, { mode })[0], mode);
      assert.ok(record.text.includes("First visible paragraph") && record.text.includes("Second visible paragraph"), mode);
      assert.equal(record.text.includes("Thinking"), false, mode);
      assert.equal(record.text.includes("Thought for"), false, mode);
      assert.equal(record.text.includes("已思考"), false, mode);
    }
    console.log("PASS controls/status/thoughts/user messages excluded; cross-reply and cross-segment boundaries remain conservative");

    for (const html of [old, variants[4][1], variants[5][1], variants[6][1], modernMessage("assistant", "message-1", body), `<article data-turn='assistant' data-turn-id='turn-1'><div class='changed-body-class'>${body}</div><button>Copy</button></article>`]) {
      await fixture(html);
      assert.equal((await select("#chosen code")).ok, true);
      const lifecycle = await page.evaluate(() => {
        const driver = CGQAChatGPTDom;
        const selected = testSelection;
        const thread = {
          threadId: "test-thread", quoteId: "test-quote", displayIndex: 1,
          sourceTurnId: driver.getTurnId(selected.turn), sourceMessageId: selected.sourceMessageId,
          quoteText: selected.selectedText, messages: [],
          anchor: {
            threadId: "test-thread", quoteId: "test-quote", markdownIndex: selected.markdownIndex,
            exactText: selected.exactText, prefixText: selected.prefixText, suffixText: selected.suffixText,
            startOffset: selected.startOffset, endOffset: selected.endOffset
          }
        };
        const draft = driver.renderDraftThreadMark(thread, selected.markdown, selected.range);
        const mark = document.querySelector(".cgqa-quote-mark");
        const chip = document.querySelector(".cgqa-quote-chip");
        const siblingChip = Boolean(mark && chip && !chip.closest(".cgqa-quote-mark")
          && (mark.nextElementSibling === chip || mark.closest("code")?.nextElementSibling === chip));
        thread.messages.push({ role: "user", content: "Question" });
        const promoted = driver.promoteThreadMark(thread);
        const captured = driver.getAssistantMessageRecords()[0].text;
        const streamHtml = driver.getAssistantMessageRecords(null, { mode: "stream" })[0].html;
        driver.clearRenderedMarks();
        const restored = driver.renderThreadMark(thread);
        driver.renderThreadMark(thread);
        const count = document.querySelectorAll(".cgqa-quote-chip").length;
        const signature = driver.getAssistantMessageRecords(null, { signature: thread.sourceMessageId ? `message:${thread.sourceMessageId}` : `turn:${thread.sourceTurnId}` }).length;
        driver.removeThreadMark(thread.threadId);
        return { draft, siblingChip, promoted, restored, count, captured, streamHtml, signature, remaining: document.querySelectorAll(".cgqa-quote-mark, .cgqa-quote-chip").length };
      });
      assert.equal(lifecycle.draft, true);
      assert.equal(lifecycle.siblingChip, true);
      assert.equal(lifecycle.promoted, true);
      assert.equal(lifecycle.restored, true);
      assert.equal(lifecycle.count, 1);
      assert.equal(lifecycle.signature, 1);
      assert.equal(lifecycle.remaining, 0);
      assert.equal(lifecycle.captured.includes("提问"), false);
      assert.equal(lifecycle.streamHtml.includes("cgqa-quote-chip"), false, "stream snapshots must exclude injected chips too");
    }
    console.log("PASS immediate draft marks, sibling chips, promotion, restore without duplicates, signature capture and deletion");

    for (const content of [
      "<pre><code id='chosen'>const value = 1;</code></pre>",
      "<table><tbody><tr><td id='chosen'>Table value</td></tr></tbody></table>",
      "<div data-testid='document-content'><p id='chosen'>Document card answer</p></div>",
      "<ul><li id='chosen'>List item answer</li></ul>"
    ]) {
      await fixture(`<article data-turn='assistant' data-turn-id='block-turn'><div class='changed-body-class'>${content}</div><button>Copy</button></article>`);
      assert.equal((await select()).ok, true, content);
      const result = await page.evaluate(() => {
        const selected = testSelection;
        const thread = { threadId: "block-thread", quoteId: "block-quote", displayIndex: 1, messages: [] };
        const marked = CGQAChatGPTDom.renderDraftThreadMark(thread, selected.markdown, selected.range);
        return {
          marked,
          html: CGQAChatGPTDom.getAssistantMessageRecords()[0].html,
          text: CGQAChatGPTDom.getAssistantMessageRecords()[0].text,
          bars: document.querySelectorAll(".cgqa-block-reference-bar").length,
          wrongBar: Boolean(document.querySelector(".cgqa-block-reference-bar + .changed-body-class"))
        };
      });
      assert.equal(result.marked, true, content);
      assert.equal(result.text.includes("提问"), false);
      if (content.startsWith("<pre") || content.startsWith("<table")) {
        assert.equal(result.bars, 1);
        assert.equal(result.wrongBar, false, "block bar must refer to the block, not a whole response wrapper");
        assert.ok(result.html.includes(content.startsWith("<pre") ? "<pre" : "<table"));
      }
    }
    console.log("PASS code/table block references, list selection, document cards and preserved semantic HTML");

    await fixture("<article data-turn='assistant' data-turn-id='math-turn'><div class='changed-body-class'><p>Formula <span class='katex'><span class='katex-mathml'><math><annotation encoding='application/x-tex'>x^2</annotation></math></span><span class='katex-html' aria-hidden='true'><span id='chosen'>x2</span></span></span></p></div></article>");
    assert.equal((await select()).ok, true, "visible KaTeX HTML uses aria-hidden for accessibility, not UI hiding");
    const formula = await page.evaluate(() => ({
      complex: testSelection.complex,
      marked: CGQAChatGPTDom.renderDraftThreadMark({ threadId: "math-thread", quoteId: "math-quote", displayIndex: 1, messages: [] }, testSelection.markdown, testSelection.range),
      text: CGQAChatGPTDom.getAssistantMessageRecords()[0].text
    }));
    assert.equal(formula.complex, true);
    assert.equal(formula.marked, true);
    assert.ok(formula.text.includes("x^2"));
    console.log("PASS KaTeX selection/marking and normalized formula text");

    async function selectionAction(toolbar, changeAfterAttach) {
      await fixture(old + toolbar);
      await select();
      await page.evaluate(() => CGQASidebar.showSelectionMenu(testSelection.range.getBoundingClientRect(), () => {}, {
        attachSelectionAction: CGQAChatGPTDom.attachSelectionAction
      }));
      if (changeAfterAttach) {
        await page.evaluate(changeAfterAttach);
      }
      await page.waitForTimeout(1050);
      return page.evaluate(() => {
        const action = document.querySelector(".cgqa-selection-attached-button");
        const rect = action?.getBoundingClientRect();
        const hit = rect && document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          floating: document.querySelectorAll(".cgqa-floating-selection-menu .cgqa-selection-attached-button").length,
          attached: document.querySelectorAll("#toolbar > .cgqa-selection-attached-button").length,
          prepared: document.querySelector("#toolbar")?.classList.contains("cgqa-selection-button-group") || false,
          visible: Boolean(rect && rect.width > 0 && rect.height > 0 && hit && action.contains(hit))
        };
      });
    }
    const toolbar = (style = "") => `<div id='toolbar' style='position:fixed;top:160px;left:100px;${style}'><button>Ask ChatGPT</button></div>`;
    assert.equal((await selectionAction(toolbar())).attached, 1);
    for (const html of ["", toolbar("opacity:0"), toolbar("visibility:hidden"), toolbar("left:-3000px"), toolbar("pointer-events:none"), `<div style='position:fixed;top:0;left:0;width:0;height:0;overflow:hidden'>${toolbar().replace("position:fixed", "position:relative")}</div>`]) {
      const action = await selectionAction(html);
      assert.equal(action.floating, 1, html);
      assert.equal(action.visible, true, html);
    }
    const faded = await selectionAction(toolbar(), () => document.querySelector("#toolbar").style.opacity = "0");
    assert.equal(faded.floating, 1);
    assert.equal(faded.visible, true);
    assert.equal(faded.prepared, false);
    await fixture(old);
    await select();
    await page.evaluate(() => {
      CGQASidebar.showSelectionMenu(testSelection.range.getBoundingClientRect(), () => {}, { attachSelectionAction: CGQAChatGPTDom.attachSelectionAction });
      CGQASidebar.hideSelectionMenu();
    });
    await page.waitForTimeout(1000);
    assert.equal(await page.locator(".cgqa-selection-attached-button, .cgqa-selection-menu").count(), 0);
    console.log("PASS native toolbar attachment, hidden/offscreen/clipped/disabled-pointer fallback, disappearing toolbar and cleanup");

    await fixture("<div class='conversation-container' id='gemini-turn'><user-query><div>User question</div></user-query><model-response><message-content><div class='markdown'><p id='chosen'>Gemini unchanged answer</p></div></message-content></model-response></div>");
    assert.equal((await select("#chosen", "#chosen", "CGQAGeminiDom")).ok, true);
    const gemini = await page.evaluate(() => CGQAGeminiDom.getAssistantMessageRecords().map((record) => record.text));
    assert.equal(gemini.length, 1);
    assert.ok(gemini[0].includes("Gemini unchanged answer"));
    for (const [driver, markup] of [
      ["CGQAGeminiDom", (id) => `<div class="conversation-container" id="${id}"><model-response><message-content><div class="markdown"><p>${id}</p></div></message-content></model-response></div>`],
      ["CGQADeepSeekDom", (id) => `<div class="ds-virtual-list--printable"><div data-virtual-list-item-key="${id}"><div class="ds-assistant-message-main-content"><p>${id}</p></div></div></div>`]
    ]) {
      await fixture(markup("first") + markup("second"));
      const reads = await page.evaluate((driver) => {
        const dom = globalThis[driver];
        const target = dom.getAllTurnRecords().find((record) => record.messageId === "second");
        const read = (options) => dom.getAssistantMessageRecords(null, options).map((record) => record.text);
        const bySignature = read({ signature: "message:second" });
        const byTurn = read({ signature: "message:second", turn: target.turn });
        const wrongId = read({ signature: "message:first", turn: target.turn });
        target.turn.remove();
        const detached = read({ signature: "message:second", turn: target.turn });
        return { bySignature, byTurn, wrongId, detached };
      }, driver);
      assert.deepEqual(reads, { bySignature: ["second"], byTurn: ["second"], wrongId: [], detached: [] }, driver);
    }
    assert.deepEqual(errors, []);
    console.log("PASS Gemini selection/extraction smoke check and clean browser console");
    await checkExtensionInvalidation(browser);
    await verifyDeferredSubmission(browser);
    await checkLegacyTextReplyRefresh(browser);
    await checkTargetedAssistantReads(browser);
    await checkRetainedCaptureScope(browser);
    await checkHiddenTurnRefreshPersistence(browser);
    await checkHiddenTurnDurability(browser);
    await checkRuntimeFlow(browser, cardAnswer);
    await checkImageGenerationFlow(browser);
    await checkNativeImageCapture(browser);
    await checkNativeImageRecovery(browser);
    await checkPendingLifecycle(browser);
  } finally {
    await browser.close();
  }
}

async function createRuntimeFixture(browser, richContent = "<p>Late answer region.</p>") {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  await page.route("**/*", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset='UTF-8'>
      <div id='retained-workspace' style='display:none'>
        <div class='thread-scroll-container' style='overflow-y:auto;height:300px'>${modernMessage("assistant", "initial-message", "<p>Stale answer from an inactive conversation.</p>")}</div>
        <form><textarea name='prompt-textarea'>Stale draft</textarea><button type='submit' aria-label='Send'>Send</button><button aria-label='Stop generating'>Stop</button></form>
      </div>
      <div id='active-workspace'>
        <main id='chat' class='thread-scroll-container' style='overflow-y:auto;max-height:650px'>
          <div class='transcriptContent-l_FOQD'>${modernMessage("user", "initial-user", "<p>Earlier user question</p>")}${modernMessage("assistant", "initial-message", "<p id='chosen'>Alpha quoted content for the follow-up.</p>")}</div>
        </main>
        <div data-map-composer-conversation='cgqa-regression'><form data-chatgpt-composer data-composer-placement='thread'>
          <div data-composer-surface-variant='default'><div contenteditable='true' role='textbox' class='ProseMirror' data-composer-markdown aria-label='Ask ChatGPT'></div><button type='submit' aria-label='Send'>Send</button></div>
        </form></div>
      </div>`
  }));
  await page.goto("https://chatgpt.com/c/cgqa-regression");
  for (const file of ["src/theme.css", "src/styles.css"]) {
    await page.addStyleTag({ path: path.join(project, file) });
  }
  await page.evaluate(({ userMarkup, answerMarkup, richContent }) => {
    const realNow = Date.now.bind(Date);
    window.fixtureTimeOffset = 0;
    Date.now = () => realNow() + window.fixtureTimeOffset;
    const NativeObserver = MutationObserver;
    window.fixtureObservers = new Set();
    window.MutationObserver = class extends NativeObserver {
      observe(...args) { window.fixtureObservers.add(this); return super.observe(...args); }
      disconnect() { window.fixtureObservers.delete(this); return super.disconnect(); }
    };
    const nativeSetInterval = window.setInterval.bind(window);
    const nativeClearInterval = window.clearInterval.bind(window);
    window.fixtureIntervals = new Set();
    window.setInterval = (...args) => { const id = nativeSetInterval(...args); window.fixtureIntervals.add(id); return id; };
    window.clearInterval = (id) => { window.fixtureIntervals.delete(id); nativeClearInterval(id); };
    const nativeSetTimeout = window.setTimeout.bind(window);
    const nativeClearTimeout = window.clearTimeout.bind(window);
    window.fixtureTimeouts = new Set();
    window.setTimeout = (callback, delay, ...args) => {
      const id = nativeSetTimeout(() => {
        window.fixtureTimeouts.delete(id);
        callback.apply(window, args);
      }, delay);
      window.fixtureTimeouts.add(id);
      return id;
    };
    window.clearTimeout = (id) => { window.fixtureTimeouts.delete(id); nativeClearTimeout(id); };
    const values = {};
    window.fixtureOriginalHistory = { pushState: history.pushState, replaceState: history.replaceState };
    const changeListeners = window.fixtureStorageListeners = new Set();
    const messageListeners = window.fixtureRuntimeListeners = new Set();
    const connectListeners = window.fixtureConnectListeners = new Set();
    globalThis.chrome = {
      runtime: {
        id: "cgqa-regression-extension",
        onMessage: { addListener(fn) { messageListeners.add(fn); }, removeListener(fn) { messageListeners.delete(fn); } },
        onConnect: { addListener(fn) { connectListeners.add(fn); }, removeListener(fn) { connectListeners.delete(fn); } }
      },
      storage: {
        onChanged: { addListener(fn) { changeListeners.add(fn); }, removeListener(fn) { changeListeners.delete(fn); } },
        local: {
          get(keys, callback) {
            const result = keys === null ? values : Object.fromEntries(keys.map((key) => [key, values[key]]));
            queueMicrotask(() => callback(structuredClone(result)));
          },
          set(update, callback) { Object.assign(values, structuredClone(update)); queueMicrotask(callback); },
          remove(keys, callback) { for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key]; queueMicrotask(callback); }
        }
      }
    };
    document.querySelector("form[data-chatgpt-composer]").addEventListener("submit", (event) => {
      event.preventDefault();
      if (window.fixtureSubmissionMode === "missing") return;
      window.fixtureSendCount = (window.fixtureSendCount || 0) + 1;
      const suffix = window.fixtureSendCount === 1 ? "" : `-${window.fixtureSendCount}`;
      const answerId = `answer-message${suffix}`;
      const editor = document.querySelector("[data-composer-markdown]");
      const template = document.createElement("template");
      template.innerHTML = userMarkup.replaceAll("sent-message", `sent-message${suffix}`) + answerMarkup.replaceAll("answer-message", answerId);
      const [user, answer] = template.content.children;
      if (window.fixtureSubmissionMode === "waiting") answer.querySelector("[data-markdown-text-style]").textContent = "";
      window.fixtureAnswer = answer;
      window.fixturePrompt = user;
      user.querySelector("[data-user-message-bubble]").textContent = editor.innerText;
      editor.textContent = "";
      const stop = document.createElement("button");
      stop.type = "button";
      stop.setAttribute("aria-label", window.fixtureStopLabel || "Stop generating");
      stop.textContent = "Stop";
      window.fixtureStop = stop;
      stop.addEventListener("click", () => stop.remove());
      document.querySelector("form[data-chatgpt-composer]").append(stop);
      document.querySelector("#chat .transcriptContent-l_FOQD").append(user, answer);
      window.finishFixtureReply = () => {
        answer.querySelector("[data-markdown-text-style]").innerHTML = "<p>Finished answer for the quoted content.</p><p>Second answer paragraph.</p>";
        const appendix = document.createElement("div");
        appendix.innerHTML = richContent;
        answer.querySelector("[data-markdown-text-style]").parentElement.append(appendix);
        answer.querySelector("[data-markdown-text-style]").parentElement.setAttribute("data-chatgpt-selection-message-id", answerId);
        stop.remove();
      };
    });
  }, { userMarkup: modernMessage("user", "sent-message", ""), answerMarkup: "<div data-chatgpt-search-message-ids='answer-message'><div><div data-markdown-text-style='assistant-message'><p>Partial answer.</p></div></div></div>", richContent });
  for (const file of ["src/theme.js", "src/storage.js", "src/sanitize.js", "src/provider-input-blocker.js", "src/scroll-lock.js", "src/quote-highlights.js", "src/providers/chatgpt-dom.js", "src/providers/chatgpt.js", "src/provider.js", "src/sidebar.js", "src/content.js"]) {
    await page.addScriptTag({ path: path.join(project, file) });
  }
  await page.locator(".cgqa-quick-ask-dock").waitFor();
  assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), false, "hidden retained stop button must not report active generation");
  assert.equal(await page.evaluate(() => CGQAChatGPTDom.getScrollContainer() === document.querySelector("#chat")), true);
  assert.equal(await page.locator("#active-workspace [data-turn], #active-workspace [data-message-author-role], #active-workspace [data-testid]").count(), 0, "runtime fixture must not accidentally retain legacy identity or composer test IDs");
  async function openDraft() {
    await page.evaluate(() => {
      const node = document.querySelector("#chosen");
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      node.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    await page.locator(".cgqa-floating-selection-menu .cgqa-selection-attached-button").click();
    await page.locator(".cgqa-root").waitFor();
    assert.equal(await page.locator(".cgqa-quote-mark").count(), 0, "CSS.highlights mode must not insert DOM mark wrappers into host prose");
    assert.equal(await page.evaluate(() => CGQAQuoteHighlights.getStats().threadCount), 1);
    assert.equal(await page.locator(".cgqa-quote-chip").count(), 1);
    assert.equal(await page.locator("#active-workspace form.cgqa-composer-hidden").count(), 0, "main chat composer must remain visible when panel is open");
    assert.equal(await page.locator("#retained-workspace .cgqa-composer-hidden").count(), 0);
  }
  return { page, errors, openDraft };
}

async function verifyDeferredSubmission(browser) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser);
  try {
    await openDraft();
    await page.evaluate(() => {
      const local = chrome.storage.local;
      const { get, set } = local;
      window.settingReads = 0;
      local.get = (keys, callback) => {
        if (keys?.includes("cgqa:settings:v1")) window.settingReads++;
        get(keys, callback);
      };
      local.set = (data, callback) => {
        if (!Object.keys(data).some((key) => key.startsWith("cgqa:v3:"))) return set(data, callback);
        local.set = set;
        window.resumeInitialSave = () => set(data, callback);
      };
    });
    await page.locator(".cgqa-input").fill("Cancel before native submission");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(window.resumeInitialSave));
    assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "show pending state before storage completes");
    await page.locator(".cgqa-send-button.is-generating").click();
    await page.evaluate(() => resumeInitialSave());
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    await page.waitForTimeout(1100);
    const result = await page.evaluate(async () => {
      const [thread] = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" });
      return { status: thread.messages.at(-1).status, sends: window.fixtureSendCount || 0,
        reads: settingReads, observers: fixtureObservers.size, intervals: fixtureIntervals.size };
    });
    assert.deepEqual(result, { status: "interrupted", sends: 0, reads: 0, observers: 0, intervals: 0 });
    assert.deepEqual(errors, []);
    console.log("PASS deferred save: immediate feedback, no settings reads on unchanged route, cancel before submission");
  } finally {
    await page.evaluate(() => CGQAApp.destroy());
    await page.close();
  }
}

async function checkExtensionInvalidation(browser) {
  for (const scenario of ["invalidated-call", "missing-storage"]) {
    const { page, errors, openDraft } = await createRuntimeFixture(browser);
    page.on("console", (message) => {
      if (message.type() === "warning" && message.text().includes("[CGQA]")) errors.push(message.text());
    });
    try {
      await openDraft();
      await page.locator(".cgqa-input").fill("Persisted before extension reload");
      await page.locator(".cgqa-send-button").click();
      await page.waitForFunction(() => fixtureObservers.size > 0 && fixtureIntervals.size > 0);
      await page.evaluate(() => {
        window.fixtureOldRuntime = CGQAContentRuntime;
        window.fixtureSavedStorage = chrome.storage;
        window.fixtureStorageRead = chrome.storage.local.get;
        chrome.storage.local.get = (keys, callback) => {
          if (!keys?.includes("cgqa:settings:v1")) return fixtureStorageRead(keys, callback);
          chrome.storage.local.get = fixtureStorageRead;
          window.fixtureFinishOldRead = () => callback({ "cgqa:settings:v1": { providers: { chatgpt: false } } });
        };
        window.dispatchEvent(new Event("focus"));
      });
      await page.waitForFunction(() => Boolean(window.fixtureFinishOldRead));
      await page.evaluate((scenario) => {
        if (scenario === "missing-storage") {
          delete chrome.storage;
        } else {
          chrome.storage.local.get = () => { throw new Error("Extension context invalidated."); };
        }
        window.dispatchEvent(new Event("focus"));
      }, scenario);
      await page.locator(".cgqa-quick-ask-dock").waitFor({ state: "detached", timeout: 5000 });
      await page.waitForFunction(() => fixtureTimeouts.size === 0, undefined, { timeout: 2000 });
      assert.equal(await page.locator(".cgqa-root, .cgqa-quote-mark, .cgqa-quote-chip, .cgqa-highlight-chip-layer, .cgqa-composer-hidden, .cgqa-main-turn-hidden, .cgqa-native-control-hidden").count(), 0);
      assert.deepEqual(await page.evaluate(() => ({
        observers: fixtureObservers.size,
        intervals: fixtureIntervals.size,
        timers: fixtureTimeouts.size,
        storageListeners: fixtureStorageListeners.size,
        messageListeners: fixtureRuntimeListeners.size,
        connectListeners: fixtureConnectListeners.size,
        highlightThreads: CGQAQuoteHighlights.getStats().threadCount,
        cssHighlightsSize: CSS.highlights.size,
        restoredHistory: history.pushState === fixtureOriginalHistory.pushState
          && history.replaceState === fixtureOriginalHistory.replaceState
      })), { observers: 0, intervals: 0, timers: 0, storageListeners: 0, messageListeners: 0, connectListeners: 0, highlightThreads: 0, cssHighlightsSize: 0, restoredHistory: true });
      assert.deepEqual(errors, []);

      await page.evaluate(() => {
        chrome.storage = fixtureSavedStorage;
        chrome.storage.local.get = fixtureStorageRead;
      });
      await page.addScriptTag({ path: path.join(project, "src/content.js") });
      await page.locator(".cgqa-quick-ask-dock").waitFor({ timeout: 5000 });
      assert.ok(await page.evaluate(() => CGQAContentRuntime !== fixtureOldRuntime));
      await page.evaluate(() => fixtureFinishOldRead());
      assert.equal(await page.evaluate(() => globalThis.CGQAProvider?.id), "chatgpt", "old settings results must not change the replacement runtime");
      await page.locator(".cgqa-quote-chip").waitFor({ timeout: 5000 });
      await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
      assert.match(await page.locator(".cgqa-message-user .cgqa-message-body").textContent({ timeout: 5000 }), /Persisted before extension reload/);
      assert.deepEqual(errors, []);
      console.log(`PASS extension context invalidation: ${scenario}, silent teardown and fresh runtime reinjection`);
    } finally {
      await page.close();
    }
  }
}

async function checkTargetedAssistantReads(browser) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser);
  try {
    await openDraft();
    const history = Array.from({ length: 48 }, (_, i) =>
      modernMessage("user", `user-${i}`, "<p>Earlier user</p>") + modernMessage("assistant", `reply-${i}`, "<p>Earlier reply</p>")
    ).join("");
    await page.evaluate((history) => {
      document.querySelector("#chat .transcriptContent-l_FOQD").insertAdjacentHTML("afterbegin", history);
      window.fixtureSubmissionMode = "waiting";
      const counts = window.readCounts = { local: 0, historical: 0, final: 0, hydration: 0 };
      const turns = CGQAProvider.getAllTurnRecords;
      CGQAProvider.getAllTurnRecords = (context) => {
        if (context) counts.local++;
        return turns(context);
      };
      const read = CGQAProvider.getAssistantMessageRecords;
      CGQAProvider.getAssistantMessageRecords = (context, options) => {
        const records = read(context, options);
        if (!options?.onlyInteractiveWidgetTurns) {
          counts.historical += records.filter((record) => record.messageId !== "answer-message").length;
          if (options?.mode === "final") counts.final += records.length;
        }
        return records;
      };
      const hydrate = CGQAProvider.hydrateInteractiveWidgets;
      CGQAProvider.hydrateInteractiveWidgets = (turn, ready, options) => {
        if (options?.force) counts.hydration++;
        return hydrate(turn, ready, options);
      };
    }, history);
    await page.locator(".cgqa-input").fill("Target one reply");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => window.fixtureAnswer?.isConnected);
    const controlChecks = await page.evaluate(() => {
      const ordinary = document.createElement("button");
      ordinary.textContent = "Copy";
      fixtureStop.after(ordinary);
      const originalStyle = window.getComputedStyle;
      const observer = new MutationObserver(() => {});
      let styleReads = 0;
      try {
        window.getComputedStyle = (node, ...args) => {
          if (node === ordinary) styleReads++;
          return originalStyle(node, ...args);
        };
        CGQAProvider.setNativeGenerationControlsHidden(true);
        observer.observe(fixtureStop, { attributes: true });
        CGQAProvider.setNativeGenerationControlsHidden(true);
        return { styleReads, writes: observer.takeRecords().length, hidden: fixtureStop.dataset.cgqaNativeControlHidden };
      } finally {
        window.getComputedStyle = originalStyle;
        observer.disconnect();
        ordinary.remove();
      }
    });
    assert.deepEqual(controlChecks, {styleReads: 0, writes: 0, hidden: "true"},
      "native stop control sync skips unrelated styles and avoids unchanged class writes");
    for (let i = 0; i < 6; i++) {
      const before = await page.evaluate(() => {
        fixtureAnswer.querySelector("[data-markdown-text-style]").replaceChildren(document.createTextNode("Thinking"));
        return readCounts.local;
      });
      await page.waitForFunction((before) => readCounts.local > before, before);
    }
    assert.equal(await page.evaluate(() => readCounts.historical), 0, "no history extraction while waiting past four local misses");
    await page.evaluate(() => { fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "First streamed fragment"; });
    const body = page.locator(".cgqa-message[data-message-index='1']");
    await body.getByText("First streamed fragment").waitFor();
    const localReads = await page.evaluate(() => {
      fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "Updated streamed fragment";
      return readCounts.local;
    });
    await body.getByText("Updated streamed fragment").waitFor();
    assert.equal(await page.evaluate(() => readCounts.local), localReads, "a verified live reply bypasses repeated turn scans");
    await page.evaluate(() => {
      const replacement = fixtureAnswer.cloneNode(true);
      replacement.querySelector("[data-markdown-text-style]").textContent = "Reply after remount";
      fixtureAnswer.replaceWith(replacement);
      window.fixtureAnswer = replacement;
      fixtureStop.remove();
    });
    await body.getByText("Reply after remount").waitFor();
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    await page.evaluate(() => {
      fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "One refreshed reply";
      document.querySelector("#chat [data-chatgpt-search-message-ids='reply-0']").setAttribute("data-learning-block", "true");
      readCounts.final = readCounts.hydration = 0;
    });
    await page.locator(".cgqa-message-refresh").click();
    await body.getByText("One refreshed reply").waitFor();
    const counts = await page.evaluate(() => readCounts);
    assert.equal(counts.final, 1, "a refresh with a confirmed source builds one final record");
    assert.equal(counts.historical, 0, "stream, final and refresh must not rebuild historical answers");
    assert.equal(counts.hydration, 0, "an unrelated widget must not delay refreshing plain text");
    assert.deepEqual(errors, []);
    console.log("PASS targeted assistant reads in 100 turns: waiting, bound stream, remount and refresh");
  } finally {
    await page.evaluate(() => CGQAApp.destroy());
    await page.close();
  }
}

async function checkRetainedCaptureScope(browser) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser);
  try {
    await openDraft();
    await page.evaluate(() => { window.fixtureSubmissionMode = "waiting"; });
    await page.locator(".cgqa-input").fill("Check retained workspace");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => window.fixtureAnswer?.isConnected);
    await page.evaluate((extraMarkup) => {
      window.fixtureThreadId = document.querySelector(".cgqa-quote-chip").dataset.threadId;
      const read = CGQAProvider.getAssistantMessageRecords;
      window.sawSecondCandidate = false;
      CGQAProvider.getAssistantMessageRecords = (context, options) => {
        const records = read(context, options);
        if (records.some((record) => record.messageId === "other-reply")) window.sawSecondCandidate = true;
        return records;
      };
      fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "First possible reply";
      fixtureAnswer.insertAdjacentHTML("afterend", extraMarkup);
    }, modernMessage("assistant", "other-reply", "<p>Another possible reply</p>"));
    await page.waitForFunction(() => window.sawSecondCandidate, null, {timeout: 5000});
    assert.equal(await page.evaluate(() => CGQAApp.getThread(fixtureThreadId).mainChatItems[0].assistantSignature),
      undefined, "ambiguous live answers must not bind to the first candidate");
    await page.evaluate(() => {
      const previous = document.querySelector("#chat");
      previous.hidden = true;
      const current = document.createElement("main");
      current.className = "thread-scroll-container";
      previous.after(current);
      current.append(fixturePrompt, fixtureAnswer);
      fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "Answer outside retained workspace";
    });
    const reply = page.locator(".cgqa-message[data-message-index='1']");
    await reply.getByText("Answer outside retained workspace").waitFor({timeout: 8000});
    await page.evaluate(() => {
      fixturePrompt.remove();
      fixtureAnswer.querySelector("[data-markdown-text-style]").textContent = "Final answer after workspace switch";
      fixtureStop.remove();
    });
    await reply.getByText("Final answer after workspace switch").waitFor({timeout: 5000});
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"), null, {timeout: 8000});
    const saved = await page.evaluate(async () =>
      (await CGQAStorage.listThreads({providerId: "chatgpt", conversationId: "cgqa-regression"}))[0]);
    assert.equal(saved.messages[1].status, "completed");
    assert.equal(saved.mainChatItems[0].assistantSignature, "message:answer-message");
    assert.deepEqual(errors, []);
    console.log("PASS ambiguous live answers and recovery outside a connected inactive workspace");
  } finally {
    await page.evaluate(() => CGQAApp.destroy());
    await page.close();
  }
}

async function checkLegacyTextReplyRefresh(browser) {
  const lead = "The reported benchmark remained preliminary when the follow-up question was answered.";
  const conclusion = "The release date and reproduction details had yet to be independently verified.";
  const sourceUrl = "https://example.org/fixture-research";
  const reference = `<span data-testid='webpage-citation-pill'><a href='${sourceUrl}'><span>MultiAI</span><span>+3</span></a></span>`;
  const nativeBody = `<p>${lead} ${reference}</p><p>${conclusion}</p>`;
  const oldContent = `${lead}\n\n${conclusion}`;
  const scenarios = [
    { name: "missing signature", recover: true },
    { name: "unbracketed legacy leaked citation", oldContent: `${lead} [MultiAI]MultiAI+3\n\n${conclusion}`, recover: true },
    { name: "obsolete signature", signature: "message:virtualized-reply", recover: true },
    { name: "late message id", signature: "turn:stable-turn", oldContent: "Earlier content", recover: true },
    { name: "duplicate answer", duplicate: true },
    { name: "unrelated answer", unrelated: true }
  ];

  for (const scenario of scenarios) {
    const scenarioOldContent = scenario.oldContent || oldContent;
    const { page, errors, openDraft } = await createRuntimeFixture(browser);
    async function readSavedThread() {
      return page.evaluate(async () => (await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" }))[0]);
    }

    try {
      await openDraft();
      const currentBody = scenario.unrelated
        ? `<p>${lead}</p><p>A later turn confirmed a different result and discussed a new release.</p>`
        : nativeBody;
      const nativeMarkup = modernMessage("assistant", "native-research-answer", currentBody)
        .replace("<div ", "<div data-turn-id='stable-turn' ")
        + (scenario.duplicate ? modernMessage("assistant", "duplicate-research-answer", nativeBody) : "");
      await page.evaluate(async ({ oldContent, signature, nativeMarkup }) => {
        const thread = CGQAApp.getThread(document.querySelector(".cgqa-quote-chip").dataset.threadId);
        const createdAt = Date.now();
        thread.messages = [
          { role: "user", content: "What did the research say?", status: "completed", createdAt },
          { role: "assistant", content: oldContent, status: "completed", contentFormat: "text", createdAt }
        ];
        thread.mainChatItems = [{ promptToken: "CGQA_PROMPT:virtualized", assistantMessageIndex: 1, createdAt }];
        if (signature) thread.mainChatItems[0].assistantSignature = signature;
        await CGQAStorage.saveThread(thread);
        CGQAApp.destroy();
        document.querySelector("#chat .transcriptContent-l_FOQD").insertAdjacentHTML("beforeend", nativeMarkup);
      }, { oldContent: scenarioOldContent, signature: scenario.signature, nativeMarkup });

      await page.addScriptTag({ path: path.join(project, "src/content.js") });
      await page.locator(".cgqa-quote-chip").waitFor();
      await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
      await page.locator(".cgqa-message-refresh").click();

      if (scenario.recover) {
        const citation = page.getByRole("link", { name: "MultiAI +3" });
        await citation.waitFor({ timeout: 5000 });
        assert.equal(await citation.getAttribute("href"), sourceUrl);
        assert.equal(await citation.getAttribute("target"), "_blank");
        const saved = await readSavedThread();
        assert.equal(saved.mainChatItems[0].assistantSignature, "message:native-research-answer");
        assert.ok(saved.messages[1].html.includes(sourceUrl), "refresh saves the recaptured link");
        if (!scenario.signature && !scenario.oldContent) {
          await page.context().route(sourceUrl, (route) => route.fulfill({ body: "Fixture research source" }));
          const [sourcePage] = await Promise.all([page.waitForEvent("popup"), citation.click()]);
          assert.equal(await sourcePage.locator("body").textContent(), "Fixture research source");
          await sourcePage.close();
        }
      } else {
        await page.locator(".cgqa-toast").waitFor({ timeout: 5000 });
        const saved = await readSavedThread();
        assert.equal(saved.messages[1].content, scenarioOldContent, "unproven source must leave the saved text alone");
        assert.equal(saved.mainChatItems[0].assistantSignature, undefined);
        assert.equal(await page.locator(".cgqa-message-html .cgqa-rich-citation").count(), 0);
      }
      assert.deepEqual(errors, []);
    } finally {
      await page.evaluate(() => CGQAApp?.destroy());
      await page.close();
    }
  }
  console.log("PASS legacy text refresh with virtualized prompt, clickable news citations and conservative source matching");
}

async function checkHiddenTurnRefreshPersistence(browser) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser);
  const readSavedThread = () => page.evaluate(async () => (await CGQAStorage.listThreads({
    providerId: "chatgpt", conversationId: "cgqa-regression"
  }))[0]);
  try {
    await openDraft();
    await page.locator(".cgqa-input").fill("First hidden question");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(window.fixtureAnswer?.isConnected));
    await page.evaluate(() => finishFixtureReply());
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));

    // Closing the panel must keep both prompt and reply CSS-hidden in DOM rather than removing them.
    await page.locator(".cgqa-panel-header > .cgqa-icon-button").click();
    const afterClose = await page.evaluate(() => {
      const prompt = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='sent-message']");
      const answer = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='answer-message']");
      return {
        promptConnected: Boolean(prompt?.isConnected),
        promptHidden: Boolean(prompt?.classList.contains("cgqa-main-turn-hidden")),
        answerConnected: Boolean(answer?.isConnected),
        answerHidden: Boolean(answer?.classList.contains("cgqa-main-turn-hidden"))
      };
    });
    assert.deepEqual(afterClose, {
      promptConnected: true, promptHidden: true, answerConnected: true, answerHidden: true
    }, "closing panel keeps hidden main-chat turns mounted in DOM");

    // Simulate a legacy saved record (only promptToken, no signatures) + extension reload while panel is closed.
    await page.evaluate(async () => {
      const thread = (await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" }))[0];
      delete thread.mainChatItems[0].assistantSignature;
      delete thread.mainChatItems[0].nativePromptSignature;
      thread.messages[1].content = "Outdated short summary captured by older extension.";
      thread.messages[1].html = "<p>Outdated short summary captured by older extension.</p>";
      await CGQAStorage.saveThread(thread);
      CGQAApp.destroy();
      delete globalThis.CGQAContentRuntime;
      delete globalThis.CGQAApp;
      const body = document.querySelector("#active-workspace [data-chatgpt-selection-message-id='answer-message'] [data-markdown-text-style]");
      const upgraded = document.createElement("p");
      upgraded.innerHTML = "Upgraded parser output with <span data-testid='webpage-citation-pill'><a href='https://example.org/upgraded'><span>UpdatedSource</span></a></span>.";
      body.append(upgraded);
    });

    await page.addScriptTag({ path: path.join(project, "src/content.js") });
    await page.waitForFunction(() => document.querySelectorAll(".cgqa-quote-chip").length === 1);
    await page.waitForTimeout(350);

    const afterRestart = await page.evaluate(() => {
      const prompt = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='sent-message']");
      const answer = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='answer-message']");
      return {
        promptConnected: Boolean(prompt?.isConnected),
        promptHidden: Boolean(prompt?.classList.contains("cgqa-main-turn-hidden")),
        answerConnected: Boolean(answer?.isConnected),
        answerHidden: Boolean(answer?.classList.contains("cgqa-main-turn-hidden"))
      };
    });
    assert.deepEqual(afterRestart, {
      promptConnected: true, promptHidden: true, answerConnected: true, answerHidden: true
    }, "runtime startup with closed panel hides historical turns without removing them");

    await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
    await page.locator(".cgqa-message[data-message-index='1'] .cgqa-message-refresh").click();
    await page.waitForFunction(() => document.querySelector(".cgqa-toast")?.textContent === "已重新获取回复。");
    const refreshed = await readSavedThread();
    assert.ok(refreshed.messages[1].content.includes("Upgraded parser output"), "refresh re-extracts fuller content even when old prose differs");
    assert.ok(refreshed.messages[1].html.includes("https://example.org/upgraded"));
    assert.equal(refreshed.mainChatItems[0].nativePromptSignature, "message:sent-message");
    assert.equal(refreshed.mainChatItems[0].assistantSignature, "message:answer-message");

    await page.locator(".cgqa-message[data-message-index='1'] .cgqa-message-refresh").click();
    await page.waitForFunction(() => document.querySelector(".cgqa-toast")?.textContent === "当前回复已是最新。");

    // Sending a second follow-up must also leave the earlier follow-up mounted & refreshable.
    await page.locator(".cgqa-input").fill("Second hidden question");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(document.querySelector("#active-workspace [data-chatgpt-search-message-ids='answer-message-2']")));
    await page.evaluate(() => finishFixtureReply());
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));

    await page.evaluate(() => {
      const body = document.querySelector("#active-workspace [data-chatgpt-selection-message-id='answer-message'] [data-markdown-text-style]");
      const extra = document.createElement("p");
      extra.textContent = "Earlier turn still refreshable after follow-up.";
      body.append(extra);
    });
    await page.locator(".cgqa-message[data-message-index='1'] .cgqa-message-refresh").click();
    await page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='1']").textContent.includes("Earlier turn still refreshable"));
    const afterSecondFollowup = await page.evaluate(() => {
      const firstPrompt = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='sent-message']");
      const firstAnswer = document.querySelector("#active-workspace [data-chatgpt-search-message-ids='answer-message']");
      return {
        promptHidden: Boolean(firstPrompt?.classList.contains("cgqa-main-turn-hidden")),
        answerHidden: Boolean(firstAnswer?.classList.contains("cgqa-main-turn-hidden"))
      };
    });
    assert.deepEqual(afterSecondFollowup, { promptHidden: true, answerHidden: true });
    assert.deepEqual(errors, []);
    console.log("PASS hidden-turn refresh persistence: panel close, runtime restart with legacy token-only record, multi-turn earlier refresh and non-destructive hiding");
  } finally {
    await page.evaluate(() => CGQAApp?.destroy());
    await page.close();
  }
}

async function checkHiddenTurnDurability(browser) {
  const { page, errors } = await createRuntimeFixture(browser);
  try {
    // 1. Storage has 0 threads (e.g. deleted thread after refresh / cleared storage):
    //    real codex-web prompt envelope + paired assistant turn with sibling thought ("思考了 33s")
    //    and sibling action bar must still be hidden, while a normal user message merely mentioning
    //    "CGQA_PROMPT:example" stays visible.
    await page.evaluate(() => {
      const container = document.querySelector("#active-workspace .transcriptContent-l_FOQD");
      container.insertAdjacentHTML("beforeend", `
        <div class="BQZwFn7g" style="display:contents">
          <div id="deleted-user-turn" class="group/user-message flex flex-col items-end gap-2" data-chatgpt-search-message-ids="deleted-u1" data-accepted-prompt-id="deleted-u1">
            <div class="w-full" data-content-search-unit-key="deleted-u1:0:user">
              <div class="group/user-message flex w-full flex-col gap-1 items-end">
                <div data-user-message-bubble="true" data-user-message-has-prompt="true" class="bg-user-message">
                  <div class="line-clamp-1"><div class="text-size-chat whitespace-pre-wrap">围绕 提问 1 的批注提问\n\n这是插件生成的临时批注追问，用于围绕当前引用片段继续提问。\n\n&lt;quote&gt;\nCarbon High\n&lt;/quote&gt;\n\n&lt;user_question&gt;\n归并排序是什么\n&lt;/user_question&gt;\n\n&lt;tracking_token&gt;\nCGQA_PROMPT:prompt_deleted_001\n&lt;/tracking_token&gt;</div></div>
                </div>
                <div data-markdown-copy="contents" class="flex flex-row-reverse items-center gap-1"><button aria-label="复制">复制</button></div>
              </div>
            </div>
          </div>
        </div>
        <div data-spacing="activity" id="deleted-assistant-group">
          <div id="deleted-thought-row"><button type="button" aria-expanded="false">思考了 33s <svg></svg></button></div>
          <div id="deleted-assistant-turn" data-chatgpt-search-message-ids="deleted-a1">
            <div data-chatgpt-selection-message-id="deleted-a1">
              <div data-markdown-text-style="assistant-message"><p>归并排序是一种分治排序算法。</p></div>
            </div>
          </div>
          <div id="deleted-action-row" data-markdown-copy="contents" class="flex items-center gap-1">
            <button type="button" aria-label="复制"><svg></svg></button>
            <button type="button" aria-label="满意"><svg></svg></button>
            <button type="button" aria-label="不满意"><svg></svg></button>
          </div>
        </div>
        <div id="flat-timestamp-divider" class="text-center text-xs">昨天 23:09</div>
        <div id="flat-thought-sibling"><button type="button">思考了 33s ›</button></div>
        <div class="BQZwFn7g" style="display:contents">
          <div id="flat-user-turn" data-chatgpt-search-message-ids="flat-u4">
            <div data-user-message-bubble="true">围绕 提问 2 的批注提问\n\n这是插件生成的临时批注追问。\n\n&lt;tracking_token&gt;\nCGQA_PROMPT:prompt_flat_004\n&lt;/tracking_token&gt;</div>
          </div>
        </div>
        <div id="flat-thought-before-assistant"><button type="button">思考了 12s &gt;</button></div>
        <div class="BQZwFn7g" style="display:contents">
          <div id="flat-assistant-turn" data-chatgpt-search-message-ids="flat-a4">
            <div data-chatgpt-selection-message-id="flat-a4">
              <div data-markdown-text-style="assistant-message"><p>平铺结构回复。</p></div>
            </div>
          </div>
        </div>
        <div id="flat-icon-action-bar" class="flex items-center gap-1">
          <button type="button" aria-label="复制"><svg></svg></button>
          <button type="button" aria-label="良好的回复"><svg></svg></button>
          <button type="button" aria-label="不佳的回复"><svg></svg></button>
          <button type="button" aria-label="朗读"><svg></svg></button>
          <button type="button" aria-label="更多操作"><svg></svg></button>
        </div>
        <div class="contents">
          <div id="codex-virtual-track" class="relative shrink-0">
            <div id="codex-gap-container" class="flex flex-col" style="display:flex;flex-direction:column;margin-top:160px;">
              <div id="normal-exchange-flex-wrapper" style="margin-top:0px;">
                <div id="normal-exchange-turn-key" data-turn-key="normal-turn-2">
                  <div data-content-search-turn-key="normal-turn-2" id="normal-exchange-outer">
                    <div id="normal-exchange-timestamp" data-markdown-copy="exclude" class="flex justify-center py-4"><span class="font-medium">星期四</span> 23:15</div>
                    <div class="relative flex flex-col gap-1.5">
                      <div data-talvt-turn-state="complete" class="group flex flex-col">
                        <div data-spacing="activity">
                          <div id="normal-mention-user" data-chatgpt-search-message-ids="normal-u2">
                            <div data-user-message-bubble="true">请问日志里的 CGQA_PROMPT:example 是什么格式？</div>
                          </div>
                          <div id="normal-mention-assistant" data-chatgpt-search-message-ids="normal-a2">
                            <div data-chatgpt-selection-message-id="normal-a2">
                              <div data-markdown-text-style="assistant-message"><p>这是一个普通的示例回答。</p></div>
                            </div>
                          </div>
                        </div>
                        <span class="pointer-events-none block h-0"></span>
                        <div id="normal-exchange-turn-actions" data-markdown-copy="exclude" class="nqqZbm7s mt-1.5 flex turn-action-controls">
                          <button type="button" aria-label="复制"><svg></svg></button>
                          <button type="button" aria-label="反馈"><svg></svg></button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div id="codex-exchange-flex-wrapper" style="height:1.33333px;margin-top:12px;contain:size;overflow-y:clip;">
                <div id="codex-exchange-turn-key" data-turn-key="codex-turn-8" style="min-height:40px;padding-bottom:16px;">
                  <div data-content-search-turn-key="codex-turn-8" id="codex-exchange-outer">
                    <div id="codex-exchange-timestamp" data-markdown-copy="exclude" class="flex justify-center py-4"><span class="font-medium">星期四</span> 23:09</div>
                    <div class="relative flex flex-col gap-1.5">
                      <div data-talvt-turn-state="complete" class="group flex flex-col">
                        <div data-spacing="activity" id="codex-exchange-activity">
                          <div class="BQZwFn7g" style="display:contents">
                            <div id="codex-exchange-user" data-chatgpt-search-message-ids="codex-u8">
                              <div data-user-message-bubble="true">围绕 提问 1 的批注提问\n\n这是插件生成的临时批注追问。\n\n&lt;tracking_token&gt;\nCGQA_PROMPT:prompt_codex_008\n&lt;/tracking_token&gt;</div>
                            </div>
                          </div>
                          <div id="codex-exchange-thought" class="BQZwFn7g"><button type="button">思考了 33s <svg></svg></button></div>
                          <div class="BQZwFn7g" style="display:contents">
                            <div id="codex-exchange-assistant" data-chatgpt-assistant-response="" data-chatgpt-search-message-ids="codex-a8">
                              <div data-chatgpt-selection-message-id="codex-a8">
                                <div data-markdown-text-style="assistant-message"><p>codex-web 问答组隐藏回复。</p></div>
                              </div>
                            </div>
                          </div>
                        </div>
                        <span class="pointer-events-none block h-0"></span>
                        <div id="codex-exchange-turn-actions" data-markdown-copy="exclude" class="nqqZbm7s mt-1.5 flex turn-action-controls">
                          <button type="button" aria-label="复制"><svg></svg></button>
                          <button type="button" aria-label="反馈"><svg></svg></button>
                          <button type="button" aria-label="朗读"><svg></svg></button>
                          <button type="button" aria-label="分享"><svg></svg></button>
                          <button type="button" aria-label="更多操作"><svg></svg></button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div id="codex-exchange-flex-wrapper-2" style="height:1.33333px;margin-top:12px;contain:size;overflow-y:clip;">
                <div data-turn-key="codex-turn-9">
                  <div data-content-search-turn-key="codex-turn-9">
                    <div class="relative flex flex-col gap-1.5">
                      <div data-talvt-turn-state="complete" class="group flex flex-col">
                        <div data-spacing="activity">
                          <div class="BQZwFn7g" style="display:contents">
                            <div id="codex-exchange-user-2" data-chatgpt-search-message-ids="codex-u9">
                              <div data-user-message-bubble="true">围绕 提问 1 的批注提问\n\n这是插件生成的临时批注追问。\n\n&lt;tracking_token&gt;\nCGQA_PROMPT:prompt_codex_009\n&lt;/tracking_token&gt;</div>
                            </div>
                          </div>
                          <div class="BQZwFn7g" style="display:contents">
                            <div id="codex-exchange-assistant-2" data-chatgpt-assistant-response="" data-chatgpt-search-message-ids="codex-a9">
                              <div data-chatgpt-selection-message-id="codex-a9">
                                <div data-markdown-text-style="assistant-message"><p>codex-web 第二条隐藏回复。</p></div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `);
      // Simulate ChatGPT talvt virtualizer computing track height = marginTop + visibleHeight + 2 * (1.33333 + 12)
      const normalH = document.querySelector("#normal-exchange-flex-wrapper").getBoundingClientRect().height;
      const track = document.querySelector("#codex-virtual-track");
      track.style.height = `${(160 + normalH + 2 * (1.33333 + 12)).toFixed(2)}px`;
    });

    // Wait for the scheduled restore pass to catch the newly added turns even with 0 stored threads.
    await page.waitForFunction(() => document.querySelector("#deleted-user-turn")?.getAttribute("data-cgqa-hidden-turn") === "true");

    const afterInitialHide = await page.evaluate(() => {
      const displayOf = (sel) => getComputedStyle(document.querySelector(sel)).display;
      return {
        deletedUserDisplay: displayOf("#deleted-user-turn"),
        deletedUserAttr: document.querySelector("#deleted-user-turn").getAttribute("data-cgqa-hidden-turn"),
        deletedAssistantDisplay: displayOf("#deleted-assistant-turn"),
        deletedThoughtDisplay: displayOf("#deleted-thought-row"),
        deletedActionDisplay: displayOf("#deleted-action-row"),
        flatTimestampDisplay: displayOf("#flat-timestamp-divider"),
        flatThoughtDisplay: displayOf("#flat-thought-before-assistant"),
        flatAssistantDisplay: displayOf("#flat-assistant-turn"),
        flatActionDisplay: displayOf("#flat-icon-action-bar"),
        codexExchangeShellDisplay: displayOf("#codex-exchange-flex-wrapper"),
        codexExchangeZeroGap: Math.abs(
          document.querySelector("#codex-gap-container").getBoundingClientRect().height
          - document.querySelector("#normal-exchange-flex-wrapper").getBoundingClientRect().height
        ) < 1,
        codexTrackTrimAttr: document.querySelector("#codex-virtual-track").getAttribute("data-cgqa-hidden-track-trim"),
        codexTrackTrimmedExactHeight: Math.abs(
          document.querySelector("#codex-virtual-track").getBoundingClientRect().height
          - (160 + document.querySelector("#normal-exchange-flex-wrapper").getBoundingClientRect().height)
        ) < 1,
        codexTrackSurvivesReactHeightWrite: (() => {
          const track = document.querySelector("#codex-virtual-track");
          const expected = 160 + document.querySelector("#normal-exchange-flex-wrapper").getBoundingClientRect().height;
          const prevStyle = track.style.height;
          track.style.height = `${(expected + 80).toFixed(2)}px`;
          const afterWrite = track.getBoundingClientRect().height;
          track.style.height = prevStyle;
          return Math.abs(afterWrite - expected) < 1;
        })(),
        codexExchangeOffscreenMeasureWorks: (() => {
          const turn = document.querySelector("#codex-exchange-assistant");
          turn.classList.add("cgqa-offscreen-measure-host");
          const measuredWidth = turn.getBoundingClientRect().width;
          const shellDisplayWhileMeasuring = getComputedStyle(document.querySelector("#codex-exchange-flex-wrapper")).display;
          turn.classList.remove("cgqa-offscreen-measure-host");
          return measuredWidth >= 700 && shellDisplayWhileMeasuring === "contents";
        })(),
        codexExchangeDiscoverableInsideHiddenShell: CGQAChatGPTDom.getAssistantMessageRecords().some((rec) => rec.messageId === "codex-a8"),
        codexExchangeTimestampDisplay: displayOf("#codex-exchange-timestamp"),
        codexExchangeUserDisplay: displayOf("#codex-exchange-user"),
        codexExchangeThoughtDisplay: displayOf("#codex-exchange-thought"),
        codexExchangeAssistantDisplay: displayOf("#codex-exchange-assistant"),
        codexExchangeTurnActionsDisplay: displayOf("#codex-exchange-turn-actions"),
        normalTimestampDisplay: displayOf("#normal-exchange-timestamp"),
        normalUserDisplay: displayOf("#normal-mention-user"),
        normalAssistantDisplay: displayOf("#normal-mention-assistant"),
        normalTurnActionsDisplay: displayOf("#normal-exchange-turn-actions")
      };
    });
    assert.deepEqual(afterInitialHide, {
      deletedUserDisplay: "none",
      deletedUserAttr: "true",
      deletedAssistantDisplay: "none",
      deletedThoughtDisplay: "none",
      deletedActionDisplay: "none",
      flatTimestampDisplay: "block",
      flatThoughtDisplay: "none",
      flatAssistantDisplay: "none",
      flatActionDisplay: "none",
      codexExchangeShellDisplay: "none",
      codexExchangeZeroGap: true,
      codexTrackTrimAttr: "flow-root",
      codexTrackTrimmedExactHeight: true,
      codexTrackSurvivesReactHeightWrite: true,
      codexExchangeOffscreenMeasureWorks: true,
      codexExchangeDiscoverableInsideHiddenShell: true,
      codexExchangeTimestampDisplay: "none",
      codexExchangeUserDisplay: "none",
      codexExchangeThoughtDisplay: "none",
      codexExchangeAssistantDisplay: "none",
      codexExchangeTurnActionsDisplay: "none",
      normalTimestampDisplay: "block",
      normalUserDisplay: "block",
      normalAssistantDisplay: "block",
      normalTurnActionsDisplay: "block"
    }, "untracked plugin turns, codex-web exchange timestamps, and sentinel-separated turn-action-controls hide cleanly while normal turns, timestamps and action bars stay visible");

    // 1b. Mid-conversation virtualizer safety: when unmounted turns exist below the mounted window
    //     (large surplus beyond hidden shells' virtual sum or non-zero margin-bottom), track trim must
    //     release immediately so scrollbar range stays intact, and re-engage once back at the tail.
    const virtualizerSafety = await page.evaluate(() => {
      const track = document.querySelector("#codex-virtual-track");
      const win = document.querySelector("#codex-gap-container");
      const normalWrapper = document.querySelector("#normal-exchange-flex-wrapper");
      const normalH = normalWrapper.getBoundingClientRect().height;
      const tailStyleHeight = track.style.height;

      // Case A: 20 unmounted turns below (+4000px surplus, non-trailing hidden turn + large surplus)
      track.style.height = `${(160 + normalH + 4000).toFixed(2)}px`;
      win.append(normalWrapper); // now visible turn is last, hidden shells are in the middle
      CGQAChatGPTDom.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: true });
      const midUnmountedAttr = track.getAttribute("data-cgqa-hidden-track-trim");
      const midUnmountedHeight = Math.round(track.getBoundingClientRect().height);

      // Case B: Hidden shells in the middle, NO unmounted turns below (surplus === 2 * 13.33333px)
      track.style.height = `${(160 + normalH + 2 * (1.33333 + 12)).toFixed(2)}px`;
      CGQAChatGPTDom.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: true });
      const middleTailTrimAttr = track.getAttribute("data-cgqa-hidden-track-trim");
      const middleTailTrimExact = Math.abs(track.getBoundingClientRect().height - (160 + normalH)) < 1;

      // Case C: Non-zero margin-bottom on window reserves unmounted turns below -> never trim
      win.style.marginBottom = "800px";
      CGQAChatGPTDom.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: true });
      const marginBottomGuardAttr = track.getAttribute("data-cgqa-hidden-track-trim");

      // Restore original tail layout
      win.style.marginBottom = "";
      win.prepend(normalWrapper);
      track.style.height = tailStyleHeight;
      CGQAChatGPTDom.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: true });
      const restoredTrimAttr = track.getAttribute("data-cgqa-hidden-track-trim");

      return {
        midUnmountedAttr,
        midUnmountedPreservedHeight: midUnmountedHeight >= Math.round(160 + normalH + 3990),
        middleTailTrimAttr,
        middleTailTrimExact,
        marginBottomGuardAttr,
        restoredTrimAttr
      };
    });
    assert.deepEqual(virtualizerSafety, {
      midUnmountedAttr: null,
      midUnmountedPreservedHeight: true,
      middleTailTrimAttr: "flow-root",
      middleTailTrimExact: true,
      marginBottomGuardAttr: null,
      restoredTrimAttr: "flow-root"
    }, "virtualizer track trim preserves unmounted scroll height mid-conversation and removes phantom hidden-turn tail at conversation end");

    // 2. React className reconciliation wipe must not unhide the turn or its sibling chrome,
    //    and hidden turns must remain discoverable in active page branch for refresh/widgets.
    const afterClassWipe = await page.evaluate(() => {
      const userTurn = document.querySelector("#deleted-user-turn");
      const assistantTurn = document.querySelector("#deleted-assistant-turn");
      const thoughtRow = document.querySelector("#deleted-thought-row");
      userTurn.className = "group/user-message flex flex-col items-end gap-2";
      assistantTurn.className = "rewritten-by-react";
      thoughtRow.className = "rewritten-thought";
      const ids = CGQAChatGPTDom.getAllTurnRecords().map((record) => record.messageId);
      return {
        userDisplay: getComputedStyle(userTurn).display,
        assistantDisplay: getComputedStyle(assistantTurn).display,
        thoughtDisplay: getComputedStyle(thoughtRow).display,
        stillDiscoverable: ids.includes("deleted-u1") && ids.includes("deleted-a1")
      };
    });
    assert.deepEqual(afterClassWipe, {
      userDisplay: "none",
      assistantDisplay: "none",
      thoughtDisplay: "none",
      stillDiscoverable: true
    }, "data-attribute hiding survives React className reconciliation without breaking active-branch discovery");

    // 3. Scroll-mounted virtualized turn (including ChatGPT "显示更多 ∨" collapsed bubble
    //    whose trailing <tracking_token> is truncated out of DOM!) must be hidden automatically
    //    by scroll sync, while unrelated sidebar/code-block scroll events must be ignored.
    const sidebarScrollDelta = await page.evaluate(() => {
      const container = document.querySelector("#active-workspace .transcriptContent-l_FOQD");
      container.insertAdjacentHTML("beforeend", `
        <aside id="fixture-sidebar"><div id="fixture-sidebar-scroller"></div></aside>
        <div id="virtualized-user-turn" data-chatgpt-search-message-ids="virt-u3">
          <div data-user-message-bubble="true">隐藏提问 2\n\n这是插件生成的临时隐藏提问，用于通过侧栏向当前对话提问，同时避免污染主对话记录。\n\n&lt;user_question&gt;\n快排复杂度\n&lt;/user_question&gt;\n\n&lt;tracking_token&gt;\nCGQA_PROMPT:prompt_virt_003\n&lt;/tracking_token&gt;</div>
        </div>
        <div id="virtualized-assistant-turn" data-chatgpt-search-message-ids="virt-a3">
          <div data-chatgpt-selection-message-id="virt-a3">
            <div data-markdown-text-style="assistant-message"><p>平均时间复杂度 O(n log n)。</p></div>
          </div>
        </div>
        <div id="collapsed-user-turn" data-chatgpt-search-message-ids="collapsed-u5">
          <div data-user-message-bubble="true"><div>围绕 提问 1 的批注提问\n\n这是插件生成的临时批注追问，用于围绕当前引用片段继续提问。\n请优先根据本次 &lt;quote&gt; 和 &lt;user_question&gt; 回答。\n\n&lt;quote&gt;\nCarbon High\n&lt;/quote&gt;\n\n&lt;user_question&gt;\n快速排序的代码怎么写...</div><button type="button">显示更多 ∨</button></div>
        </div>
        <div id="collapsed-assistant-turn" data-chatgpt-search-message-ids="collapsed-a5">
          <div data-chatgpt-selection-message-id="collapsed-a5">
            <div data-markdown-text-style="assistant-message"><p>快速排序实现如下。</p></div>
          </div>
        </div>
        <div id="normal-preamble-mention" data-chatgpt-search-message-ids="normal-u6">
          <div data-user-message-bubble="true">我想问一下，“这是插件生成的临时批注追问”这句话是什么意思？</div>
        </div>
      `);
      const before = fixtureTimeouts.size;
      document.querySelector("#fixture-sidebar-scroller").dispatchEvent(new Event("scroll", { bubbles: false }));
      const after = fixtureTimeouts.size;
      return after - before;
    });
    assert.equal(sidebarScrollDelta, 0, "sidebar scroll events must not schedule main-chat visibility scans");
    await page.evaluate(() => {
      document.querySelector("#chat").dispatchEvent(new Event("scroll", { bubbles: false }));
    });
    await page.waitForFunction(() => document.querySelector("#virtualized-user-turn")?.getAttribute("data-cgqa-hidden-turn") === "true"
      && document.querySelector("#collapsed-user-turn")?.getAttribute("data-cgqa-hidden-turn") === "true", null, { timeout: 2000 });
    const afterScrollMount = await page.evaluate(() => ({
      virtUserDisplay: getComputedStyle(document.querySelector("#virtualized-user-turn")).display,
      virtAssistantDisplay: getComputedStyle(document.querySelector("#virtualized-assistant-turn")).display,
      collapsedUserDisplay: getComputedStyle(document.querySelector("#collapsed-user-turn")).display,
      collapsedAssistantDisplay: getComputedStyle(document.querySelector("#collapsed-assistant-turn")).display,
      normalPreambleMentionDisplay: getComputedStyle(document.querySelector("#normal-preamble-mention")).display,
      rehydratedClass: document.querySelector("#deleted-user-turn").classList.contains("cgqa-main-turn-hidden")
    }));
    assert.deepEqual(afterScrollMount, {
      virtUserDisplay: "none",
      virtAssistantDisplay: "none",
      collapsedUserDisplay: "none",
      collapsedAssistantDisplay: "none",
      normalPreambleMentionDisplay: "block",
      rehydratedClass: true
    }, "scroll sync hides newly mounted virtualized and 显示更多-collapsed plugin turns while keeping normal mentions visible");

    // 3b. Zero-frame fast-scroll hiding (pre-paint microtask via short-lived scroll observer)
    //     + reverse up-scroll orphaned assistant turn hiding via rememberedHiddenSignatures
    //     + automatic 650ms idle disconnect leaving 0 permanent MutationObservers.
    const fastScrollCheck = await page.evaluate(async () => {
      const container = document.querySelector("#active-workspace .transcriptContent-l_FOQD");
      document.querySelector("#chat").dispatchEvent(new Event("scroll", { bubbles: false }));
      const observerActiveDuringScroll = fixtureObservers.size > 0;
      container.insertAdjacentHTML("beforeend", `
        <div id="fast-scroll-u7" data-chatgpt-search-message-ids="fast-u7">
          <div data-user-message-bubble="true"><div>围绕 提问 3 的批注提问\n\n这是插件生成的临时批注追问。\n\n&lt;user_question&gt;\n堆排序...</div><button type="button">显示更多 ∨</button></div>
        </div>
        <div id="fast-scroll-a7" data-chatgpt-search-message-ids="fast-a7">
          <div data-chatgpt-selection-message-id="fast-a7">
            <div data-markdown-text-style="assistant-message"><p>堆排序说明。</p></div>
          </div>
        </div>
      `);
      // Simulate virtualizer unmounting deleted pair and scrolling UP so ONLY the assistant turn remounts first.
      const deletedGroup = document.querySelector("#deleted-assistant-group");
      const deletedUserShell = document.querySelector("#deleted-user-turn")?.closest(".BQZwFn7g");
      deletedUserShell?.remove();
      document.querySelector("#deleted-assistant-turn")?.remove();
      deletedGroup.insertAdjacentHTML("beforeend", `
        <div id="deleted-assistant-turn" data-chatgpt-search-message-ids="deleted-a1">
          <div data-chatgpt-selection-message-id="deleted-a1">
            <div data-markdown-text-style="assistant-message"><p>归并排序是一种分治排序算法。</p></div>
          </div>
        </div>
      `);
      // Only wait microtasks (NO setTimeout / NO paint frame!) — scroll observer must hide BEFORE paint!
      await Promise.resolve();
      await Promise.resolve();
      return {
        observerActiveDuringScroll,
        fastUserHiddenImmediate: getComputedStyle(document.querySelector("#fast-scroll-u7")).display === "none",
        fastAssistantHiddenImmediate: getComputedStyle(document.querySelector("#fast-scroll-a7")).display === "none",
        orphanUpScrollAssistantHiddenImmediate: getComputedStyle(document.querySelector("#deleted-assistant-turn")).display === "none"
      };
    });
    assert.deepEqual(fastScrollCheck, {
      observerActiveDuringScroll: true,
      fastUserHiddenImmediate: true,
      fastAssistantHiddenImmediate: true,
      orphanUpScrollAssistantHiddenImmediate: true
    }, "fast scroll hides newly virtualized collapsed turns and orphaned up-scroll assistant turns in pre-paint microtask");

    // Verify bounded scroll observer disconnects automatically after idle cooldown (no permanent MutationObserver).
    await page.waitForFunction(() => fixtureObservers.size === 0, null, { timeout: 2000 });

    // 4. Destroy / teardown must unhide all turns and sibling chrome via fast path (scanned === 0) and leak zero timers/observers.
    const fastPathCheck = await page.evaluate(() => {
      const teardownRes = CGQAChatGPTDom.syncHiddenMainTurns([]);
      // Remove CGQA_PROMPT-bearing turns so page has only normal turns, verify untracked fast path does 0 turn scans.
      document.querySelector("#deleted-user-turn")?.closest(".BQZwFn7g")?.remove();
      document.querySelector("#flat-user-turn")?.closest(".BQZwFn7g")?.remove();
      document.querySelector("#codex-exchange-user")?.closest(".BQZwFn7g")?.remove();
      document.querySelector("#codex-exchange-user-2")?.closest(".BQZwFn7g")?.remove();
      document.querySelector("#virtualized-user-turn")?.remove();
      document.querySelector("#collapsed-user-turn")?.remove();
      document.querySelector("#fast-scroll-u7")?.remove();
      document.querySelector("#normal-mention-user")?.remove();
      document.querySelector("#normal-preamble-mention")?.remove();
      const normalRes = CGQAChatGPTDom.syncHiddenMainTurns([], null, { includeUntrackedPluginPrompts: true });
      return { teardownScanned: teardownRes.scanned, normalScanned: normalRes.scanned };
    });
    assert.deepEqual(fastPathCheck, { teardownScanned: 0, normalScanned: 0 }, "teardown and normal conversations without CGQA_PROMPT must hit zero-scan fast paths");

    await page.evaluate(() => CGQAApp.destroy());
    await page.waitForFunction(() => fixtureTimeouts.size === 0);
    const afterTeardown = await page.evaluate(() => ({
      deletedThoughtDisplay: getComputedStyle(document.querySelector("#deleted-thought-row")).display,
      deletedThoughtAttr: document.querySelector("#deleted-thought-row").getAttribute("data-cgqa-hidden-turn-chrome"),
      deletedActionDisplay: getComputedStyle(document.querySelector("#deleted-action-row")).display,
      flatThoughtDisplay: getComputedStyle(document.querySelector("#flat-thought-before-assistant")).display,
      flatActionDisplay: getComputedStyle(document.querySelector("#flat-icon-action-bar")).display,
      codexExchangeShellDisplay: getComputedStyle(document.querySelector("#codex-exchange-flex-wrapper")).display,
      codexTrackTrimAttr: document.querySelector("#codex-virtual-track").getAttribute("data-cgqa-hidden-track-trim"),
      codexExchangeTimestampDisplay: getComputedStyle(document.querySelector("#codex-exchange-timestamp")).display,
      codexExchangeTurnActionsDisplay: getComputedStyle(document.querySelector("#codex-exchange-turn-actions")).display,
      deletedAssistantDisplay: getComputedStyle(document.querySelector("#deleted-assistant-turn")).display,
      deletedAssistantAttr: document.querySelector("#deleted-assistant-turn").getAttribute("data-cgqa-hidden-turn"),
      observers: fixtureObservers.size,
      intervals: fixtureIntervals.size,
      timeouts: fixtureTimeouts.size
    }));
    assert.deepEqual(afterTeardown, {
      deletedThoughtDisplay: "block",
      deletedThoughtAttr: null,
      deletedActionDisplay: "block",
      flatThoughtDisplay: "block",
      flatActionDisplay: "block",
      codexExchangeShellDisplay: "block",
      codexTrackTrimAttr: null,
      codexExchangeTimestampDisplay: "block",
      codexExchangeTurnActionsDisplay: "block",
      deletedAssistantDisplay: "block",
      deletedAssistantAttr: null,
      observers: 0,
      intervals: 0,
      timeouts: 0
    }, "teardown unhides all turns and sibling chrome and releases all timers");

    assert.deepEqual(errors, []);
    console.log("PASS hidden-turn durability: untracked/deleted turns, codex-web sibling chrome, React class wipe resistance, scroll-mounted virtualization, zero-scan fast paths and clean teardown");
  } finally {
    await page.evaluate(() => globalThis.CGQAApp?.destroy());
    await page.close();
  }
}

async function checkRuntimeFlow(browser, richContent) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser, richContent);
  await openDraft();
  await page.locator(".cgqa-panel-header > .cgqa-icon-button").click();
  assert.equal(await page.locator(".cgqa-quote-mark, .cgqa-quote-chip, .cgqa-highlight-chip-layer").count(), 0, "unsent draft cleanup");
  assert.equal(await page.evaluate(() => CGQAQuoteHighlights.getStats().threadCount + CSS.highlights.size), 0, "unsent draft must clear CSS.highlights");
  await openDraft();
  await page.locator(".cgqa-input").fill("Explain this quote");
  await page.locator(".cgqa-send-button").click();
  await page.waitForFunction(() => CGQAChatGPTDom.getAssistantMessageRecords().length === 2);
  await page.waitForFunction(() => [...document.querySelectorAll(".cgqa-message-body")].some((node) => node.textContent.includes("Partial answer")));
  await page.waitForTimeout(8500);
  assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "an 8.5-second pause must not complete a response while the provider is still generating");
  assert.equal(await page.evaluate(async () => (await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" }))[0].messages[1].status), "generating");
  await page.evaluate(() => { window.fixtureTimeOffset += 121000; });
  await page.waitForTimeout(1200);
  assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "active generation must survive the former two-minute total timeout");
  await page.evaluate(() => finishFixtureReply());
  await page.waitForFunction(() => document.querySelector(".cgqa-message-body")
    && [...document.querySelectorAll(".cgqa-message-body")].some((node) => node.textContent.includes("Finished answer")), null, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
  const saved = await page.evaluate(async () => {
    const threads = await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" });
    const index = await CGQAStorage.listConversations();
    return { threads, index };
  });
  assert.equal(saved.threads.length, 1);
  assert.equal(saved.index.length, 1);
  assert.equal(saved.threads[0].messages[0].content, "Explain this quote");
  assert.equal(saved.threads[0].sourceMessageId, "initial-message");
  assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().some((record) => record.messageId === "answer-message")), true);
  assert.ok(saved.threads[0].messages[1].content.includes("Finished answer"));
  for (const text of ["Overall architecture", "RT-1", "Cross-platform policy", "Final conclusion"]) {
    assert.ok(saved.threads[0].messages[1].content.includes(text), `complete storage must include ${text}`);
  }
  assert.ok(saved.threads[0].messages[1].html.includes("<table"));
  assert.equal(saved.threads[0].messages[1].content.includes("Thinking"), false);
  assert.equal(await page.locator(".cgqa-quote-mark[data-draft], .cgqa-quote-chip[data-draft]").count(), 0, "draft promoted after send");
  assert.equal(await page.evaluate(() => CGQAQuoteHighlights.getStats().rangeCounts["cgqa-quote-draft"]), 0, "draft CSS highlight promoted after send");
  assert.equal(await page.locator("#retained-workspace textarea").inputValue(), "Stale draft", "sending must not use a retained legacy composer");
  assert.equal(await page.locator("#retained-workspace .cgqa-quote-chip").count(), 0);
  await page.evaluate(() => {
    const appendix = document.createElement("p");
    appendix.textContent = "Recovered appendix from the existing page reply.";
    document.querySelector("#active-workspace [data-chatgpt-selection-message-id='answer-message']").append(appendix);
  });
  await page.locator(".cgqa-message-refresh").click();
  await page.waitForFunction(() => [...document.querySelectorAll(".cgqa-message-body")].some((node) => node.textContent.includes("Recovered appendix")));
  await page.locator(".cgqa-input").fill("Stop this follow-up");
  await page.locator(".cgqa-send-button").click();
  await page.waitForFunction(() => document.querySelector("#active-workspace [data-chatgpt-search-message-ids='answer-message-2']")
    && [...document.querySelectorAll(".cgqa-message-body")].some((node) => node.textContent.includes("Partial answer")));
  await page.evaluate(() => {
    fixtureAnswer.querySelector("[data-markdown-text-style]").innerHTML = `<p>Partial answer.</p><details><summary>Supplement</summary><p>Retained details.</p></details><span class="katex"><span class="katex-mathml"><math><semantics><mfrac><mn>1</mn><mn>2</mn></mfrac><annotation encoding="application/x-tex">\\frac{1}{2}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">12</span></span><img alt="Partial diagram" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==">`;
  });
  const partialBody = page.locator(".cgqa-message[data-message-index='3']");
  await partialBody.locator("math").waitFor();
  await page.evaluate(() => fixtureAnswer.querySelector("[data-markdown-text-style]").insertAdjacentHTML("beforeend", "<svg viewBox='0 0 100 20' aria-label='Progress diagram'><line x1='0' y1='10' x2='10' y2='10' stroke='currentColor'/></svg>"));
  await partialBody.locator("svg line[x2='10']").waitFor({ state: "attached" });
  const beforeGraphicChange = await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().at(-1).text);
  await page.evaluate(() => fixtureAnswer.querySelector("svg line").setAttribute("x2", "90"));
  await partialBody.locator("svg line[x2='90']").waitFor({ state: "attached" });
  assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().at(-1).text), beforeGraphicChange, "attribute-only updates must reach the panel even with identical text");
  await partialBody.locator("summary").click();
  await page.evaluate(() => fixtureAnswer.querySelector("[data-markdown-text-style]").insertAdjacentHTML("beforeend", "<p>New streamed paragraph.</p>"));
  await page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='3']").textContent.includes("New streamed paragraph"));
  assert.equal(await partialBody.locator("details").getAttribute("open"), "", "streaming must preserve disclosure state");
  await page.waitForFunction(async () => String((await CGQAStorage.listThreads({providerId:"chatgpt",conversationId:"cgqa-regression"}))[0].messages[3].html || "").includes("<math"));
  await page.locator(".cgqa-send-button.is-generating").click();
  await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
  const interrupted = await page.evaluate(async () => (await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" }))[0].messages[3]);
  assert.equal(interrupted.status, "interrupted");
  assert.ok(interrupted.content.includes("Partial answer"), "manual stop must preserve the partial reply");
  assert.ok(interrupted.html.includes("<math") && interrupted.html.includes("<img"), "manual stop must retain safe rich HTML");
  assert.equal(await page.locator(".cgqa-message[data-message-index='3'] details").getAttribute("open"), "", "completion must preserve disclosure state");
  await page.evaluate(() => {
    CGQAApp.destroy();
    delete globalThis.CGQAContentRuntime;
    delete globalThis.CGQAApp;
  });
  await page.addScriptTag({ path: path.join(project, "src/content.js") });
  await page.waitForFunction(() => document.querySelectorAll(".cgqa-quote-chip").length === 1);
  assert.equal(await page.evaluate(() => {
    const hl = CSS.highlights.get("cgqa-quote");
    const firstRange = hl && hl.size ? [...hl][0] : null;
    return Boolean(firstRange && document.querySelector("#active-workspace").contains(firstRange.startContainer));
  }), true, "restoration must anchor CSS.highlights inside the active message with the matching ID");
  assert.equal(await page.locator("#retained-workspace .cgqa-quote-chip").count(), 0);
  await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
  assert.ok((await page.locator(".cgqa-messages").textContent()).includes("Finished answer"));
  assert.ok((await page.locator(".cgqa-messages").textContent()).includes("Recovered appendix"));
  await page.locator(".cgqa-panel-actions > .cgqa-text-button").click();
  await page.waitForFunction(() => !document.querySelector(".cgqa-quote-chip") && !document.querySelector(".cgqa-root"));
  assert.equal(await page.evaluate(async () => (await CGQAStorage.listConversations()).length), 0);
  await page.evaluate(() => CGQAApp.destroy());
  assert.deepEqual(errors, []);
  await page.close();
  console.log("PASS runtime: long generation pauses, late sibling cards/table, full-reply refresh, manual stop with partial preservation, persistence/restoration and indexed deletion (network-intercepted fixture)");
}

async function checkImageGenerationFlow(browser) {
  const { page, errors, openDraft } = await createRuntimeFixture(browser);
  const imageSelector = ".cgqa-message[data-message-index='1'] .cgqa-message-body img";
  async function replaceReplyImage(color) {
    return page.evaluate(async (color) => {
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 12;
      const context = canvas.getContext("2d");
      context.fillStyle = `rgb(${color.join(",")})`;
      context.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const url = URL.createObjectURL(blob);
      (window.fixtureImageUrls ||= []).push(url);
      const body = fixtureAnswer.querySelector("[data-markdown-text-style]");
      const previousImage = body.querySelector("img");
      const image = previousImage || new Image();
      image.alt = "Generated geometric image";
      image.src = url;
      await image.decode();
      if (!previousImage) {
        const card = document.createElement("div");
        card.setAttribute("data-d-component", "box");
        card.innerHTML = `<figure></figure><div role="toolbar"><button aria-label="Edit image">Edit image</button><button aria-label="Share image">Share image</button></div>`;
        card.querySelector("figure").append(image);
        body.replaceChildren(card);
      }
      body.parentElement.setAttribute("data-chatgpt-selection-message-id", "answer-message");
      return { source: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight, reused: Boolean(previousImage) };
    }, color);
  }
  async function readSavedReply() {
    return page.evaluate(async () => (await CGQAStorage.listThreads({
      providerId: "chatgpt", conversationId: "cgqa-regression"
    }))[0].messages[1]);
  }
  async function readRenderedImage() {
    return page.evaluate((selector) => {
      const image = document.querySelector(selector);
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      return {
        source: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight,
        pixel: [...context.getImageData(0, 0, 1, 1).data]
      };
    }, imageSelector);
  }
  async function waitForRenderedImage(source) {
    await page.waitForFunction(({ selector, source }) => {
      const image = document.querySelector(selector);
      return Boolean(image?.complete && image.naturalWidth && (!source || image.currentSrc === source));
    }, { selector: imageSelector, source });
  }
  async function refreshReplyImage(color, previousReply) {
    const replacementImage = await replaceReplyImage(color);
    assert.equal(replacementImage.reused, true, "refresh also invalidates cached pixels when the same native image element changes source");
    await page.locator(".cgqa-message-refresh").click();
    await page.waitForFunction(async (previousHtml) => {
      const reply = (await CGQAStorage.listThreads({ providerId: "chatgpt", conversationId: "cgqa-regression" }))[0].messages[1];
      return Boolean(reply.html && reply.html !== previousHtml);
    }, previousReply.html);
    const reply = await readSavedReply();
    assert.equal(reply.status, "completed");
    assert.equal(reply.content, previousReply.content, "refresh must detect image changes with identical readable text and a virtualized prompt");
    assert.notEqual(reply.html, previousReply.html, "manual refresh persists the replacement PNG");
    const source = await page.evaluate((html) => {
      const template = document.createElement("template");
      template.innerHTML = html;
      return template.content.querySelector("img").getAttribute("src");
    }, reply.html);
    assert.ok(source.startsWith("data:image/png;base64,"));
    await waitForRenderedImage(source);
    assert.deepEqual((await readRenderedImage()).pixel, [...color, 255]);
    return { reply, source };
  }
  async function restartRuntime() {
    await page.evaluate(() => {
      CGQAApp.destroy();
      delete globalThis.CGQAContentRuntime;
      delete globalThis.CGQAApp;
    });
    await page.waitForFunction(() => fixtureTimeouts.size === 0);
    assert.deepEqual(await page.evaluate(() => ({ observers: fixtureObservers.size, intervals: fixtureIntervals.size, timeouts: fixtureTimeouts.size })), { observers: 0, intervals: 0, timeouts: 0 }, "destroy releases capture and deferred rendering resources");
    await page.addScriptTag({ path: path.join(project, "src/content.js") });
    await page.waitForFunction(() => document.querySelectorAll(".cgqa-quote-chip").length === 1);
    await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
  }
  try {
    await page.evaluate(() => {
      window.fixtureSubmissionMode = "waiting";
      window.fixtureStopLabel = "Stop image generation";
    });
    await openDraft();
    await page.locator(".cgqa-input").fill("Generate an image for this quote");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(window.fixtureAnswer?.isConnected));
    assert.equal(await page.evaluate(() => fixtureAnswer.querySelector("[data-markdown-text-style]").textContent), "", "image generation begins without a textual answer");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), true, "native image stop control is a positive generation signal");
    await page.waitForTimeout(1100);
    await page.evaluate(() => { window.fixtureTimeOffset += 121000; });
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "image generation without text survives the two-minute inactivity window");
    assert.equal((await readSavedReply()).status, "generating");
    assert.equal(await page.evaluate(() => fixtureObservers.size > 0 && fixtureIntervals.size > 0), true, "capture remains active until the generated image arrives");

    const nativeImage = await replaceReplyImage([200, 40, 60]);
    assert.ok(nativeImage.source.startsWith("blob:https://chatgpt.com/"), "the native generated image uses a loaded local object URL");
    assert.deepEqual([nativeImage.width, nativeImage.height], [16, 12]);
    await page.evaluate(() => fixtureStop.remove());
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    await waitForRenderedImage();
    const firstSaved = await readSavedReply();
    const firstImage = await readRenderedImage();
    assert.equal(firstSaved.status, "completed");
    assert.ok(firstSaved.content.includes("Generated geometric image"), "image-only capture supplies a readable description");
    assert.ok(firstSaved.html.includes('src="data:image/png;base64,'), "saved generated images retain portable PNG pixels");
    assert.equal(firstSaved.html.includes("blob:"), false, "saved HTML does not retain expiring image URLs");
    assert.ok(firstSaved.html.includes(firstImage.source), "sidebar renders the persisted snapshot");
    assert.deepEqual([firstImage.width, firstImage.height, firstImage.pixel], [16, 12, [200, 40, 60, 255]]);
    for (const control of ["Edit image", "Share image"]) {
      assert.equal(firstSaved.content.includes(control) || firstSaved.html.includes(control), false, "image overlays must not enter captured text or HTML");
      assert.equal((await page.locator(".cgqa-message[data-message-index='1'] .cgqa-message-body").textContent()).includes(control), false);
    }
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().at(-1).messageId), "answer-message", "image completion keeps the native message identity");
    assert.deepEqual(await page.evaluate(() => ({ observers: fixtureObservers.size, intervals: fixtureIntervals.size })), { observers: 0, intervals: 0 }, "image completion releases capture observers and polling");

    const association = await page.evaluate(async () => (await CGQAStorage.listThreads({
      providerId: "chatgpt", conversationId: "cgqa-regression"
    }))[0].mainChatItems[0].assistantSignature);
    assert.match(association, /^(?:message|turn):answer-message$/, "capture persists a stable native reply association for later refresh");
    await page.evaluate(() => fixturePrompt.remove());
    assert.equal(await page.evaluate(() => fixturePrompt.isConnected), false, "the native user prompt is virtualized while its image reply remains mounted");
    const refreshed = await refreshReplyImage([40, 80, 220], firstSaved);

    await restartRuntime();
    assert.equal(await page.evaluate(() => fixturePrompt.isConnected), false, "runtime restart cannot rely on the removed prompt");
    await waitForRenderedImage(refreshed.source);
    const restartedRefresh = await refreshReplyImage([30, 150, 80], refreshed.reply);

    await page.evaluate((unrelatedMarkup) => {
      const thread = CGQAApp.getThread(document.querySelector(".cgqa-quote-chip").dataset.threadId);
      thread.mainChatItems[0].assistantSignature = "index:1";
      const template = document.createElement("template");
      template.innerHTML = unrelatedMarkup;
      fixtureAnswer.replaceWith(template.content.firstElementChild);
    }, modernMessage("assistant", "unrelated-message", "<p>Unrelated reply must never replace the saved image.</p>"));
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords().at(-1).messageId), "unrelated-message");
    await page.locator(".cgqa-message-refresh").click();
    await page.waitForFunction(() => document.querySelector(".cgqa-toast")?.textContent === "未在当前主页面找到对应的原始回复（可能已被折叠或尚未加载）。");
    assert.equal((await readSavedReply()).content, restartedRefresh.reply.content, "an index-only association with no prompt cannot select an unrelated reply");
    assert.equal((await readSavedReply()).html, restartedRefresh.reply.html, "conservative refresh preserves the original saved image snapshot");
    await waitForRenderedImage(restartedRefresh.source);

    await page.evaluate(() => {
      fixtureImageUrls.forEach((url) => URL.revokeObjectURL(url));
      fixtureAnswer.remove();
    });
    await restartRuntime();
    await waitForRenderedImage(restartedRefresh.source);
    assert.deepEqual((await readRenderedImage()).pixel, [30, 150, 80, 255], "storage reopen renders the saved image after its source has been revoked and removed");
    assert.equal((await readSavedReply()).html, restartedRefresh.reply.html);
    assert.deepEqual(errors, []);
    console.log("PASS image runtime: long text-free generation, loaded blob PNG capture, prompt-virtualized refresh, persisted reply association, unrelated-reply rejection, portable storage reopen and cleanup");
  } finally {
    await page.evaluate(() => CGQAApp.destroy());
    await page.waitForFunction(() => fixtureTimeouts.size === 0);
    assert.deepEqual(await page.evaluate(() => ({ observers: fixtureObservers.size, intervals: fixtureIntervals.size, timeouts: fixtureTimeouts.size })), { observers: 0, intervals: 0, timeouts: 0 });
    await page.close();
  }
}

async function replaceNativeGeneratedImage(page, color = [40, 80, 220]) {
  return page.evaluate(async (color) => {
    const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 24;
    const context = canvas.getContext("2d"); context.fillStyle = `rgb(${color.join(",")})`; context.fillRect(0, 0, 32, 24);
    const url = URL.createObjectURL(await new Promise((resolve) => canvas.toBlob(resolve, "image/png")));
    window.recoveryImageUrl = url;
    fixtureAnswer.innerHTML = "<button aria-label='已生成图像 1'><img></button><div role='toolbar'><button aria-label='Edit image'>Edit image</button><button aria-label='Share image'>Share image</button></div>";
    const image = fixtureAnswer.querySelector("img"); image.src = url; await image.decode();
    if (!fixtureAnswer.isConnected) document.querySelector("#chat .transcriptContent-l_FOQD").append(fixtureAnswer);
    return url;
  }, color);
}

async function checkNativeImageCapture(browser) {
  const {page, errors, openDraft} = await createRuntimeFixture(browser);
  try {
    await page.evaluate(() => { window.fixtureSubmissionMode = "waiting"; window.fixtureStopLabel = "Stop image generation"; });
    await openDraft();
    await page.locator(".cgqa-input").fill("Generate an image, then virtualize its prompt");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(window.fixturePrompt?.isConnected));
    await page.waitForTimeout(1200);
    await page.evaluate(() => { fixturePrompt.remove(); window.fixtureTimeOffset += 121000; });
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1);
    await replaceNativeGeneratedImage(page);
    await page.evaluate(() => fixtureStop.remove());
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    const thread = await page.evaluate(async () => (await CGQAStorage.listThreads({providerId:"chatgpt",conversationId:"cgqa-regression"}))[0]);
    assert.equal(thread.messages[1].status, "completed", "bounded live capture can associate the image after the observed prompt is virtualized");
    assert.equal(thread.mainChatItems[0].nativePromptSignature, "message:sent-message");
    assert.equal(thread.mainChatItems[0].assistantSignature, "message:answer-message");
    assert.ok(thread.messages[1].html.includes('src="data:image/png;base64,'));
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0, "new live generations with a confirmed native prompt do not require manual recovery");
    assert.deepEqual(errors, []);
    console.log("PASS live native image capture after token-bearing prompt virtualization without normal assistant markers");
  } finally {
    await page.evaluate(() => { CGQAApp.destroy(); if (window.recoveryImageUrl) URL.revokeObjectURL(recoveryImageUrl); });
    await page.waitForFunction(() => fixtureTimeouts.size === 0);
    await page.close();
  }
}

async function checkNativeImageRecovery(browser) {
  const {page, errors, openDraft} = await createRuntimeFixture(browser);
  async function savedThread() {
    return page.evaluate(async () => (await CGQAStorage.listThreads({providerId:"chatgpt",conversationId:"cgqa-regression"}))[0]);
  }
  async function openPicker() {
    await page.locator(".cgqa-message-refresh").click();
    await page.waitForFunction(() => document.querySelector(".cgqa-reply-source-picker"));
  }
  try {
    await page.evaluate(() => { window.fixtureSubmissionMode = "waiting"; });
    await openDraft();
    await page.locator(".cgqa-input").fill("Generate the image for this follow-up");
    await page.locator(".cgqa-send-button").click();
    await page.waitForFunction(() => Boolean(window.fixtureAnswer?.isConnected));
    await page.waitForTimeout(1100);
    await page.evaluate(() => {
      fixtureAnswer.remove(); fixturePrompt.remove(); fixtureStop.remove(); window.fixtureTimeOffset += 121000;
    });
    await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
    const failed = await savedThread();
    assert.equal(failed.messages[1].status, "failed");
    assert.equal(failed.mainChatItems[0].assistantSignature, undefined, "legacy failure has no confirmed reply identity");
    await replaceNativeGeneratedImage(page);
    assert.equal(await page.locator("#chat [data-markdown-text-style='assistant-message'] img").count(), 0, "real image result has no normal assistant body");
    assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-user-message-bubble]")].filter((node) => node.textContent.includes("CGQA_PROMPT:")).length), 0);
    await openPicker();
    assert.equal((await savedThread()).messages[1].status, "failed", "opening image previews cannot silently bind an unrelated reply");
    assert.equal(await page.locator(".cgqa-reply-source-choice").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0, "Escape closes recovery without modifying history");
    await openPicker();
    await page.locator(".cgqa-panel-header").click();
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0, "outside click/drag releases the recovery picker");
    await openPicker();
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0, "viewport changes close temporary recovery UI");
    await openPicker();
    await page.evaluate(() => {
      const stale = document.querySelector(".cgqa-reply-source-choice");
      const threadId = document.querySelector(".cgqa-quote-chip").dataset.threadId;
      CGQAApp.openThread(threadId); stale.click();
    });
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0);
    assert.equal((await savedThread()).messages[1].status, "failed", "detached picker callbacks cannot update a rebuilt panel");
    await openPicker();
    await page.waitForFunction(() => document.querySelector(".cgqa-reply-source-preview img")?.naturalWidth === 32);
    const layout = await page.evaluate(() => {
      const panel = document.querySelector(".cgqa-root").getBoundingClientRect();
      const picker = document.querySelector(".cgqa-reply-source-picker").getBoundingClientRect();
      return {inside:picker.left >= panel.left && picker.right <= panel.right && picker.bottom <= panel.bottom};
    });
    assert.equal(layout.inside, true, "image recovery controls stay inside the panel");
    await page.locator(".cgqa-reply-source-choice").click();
    await page.waitForFunction(async () => (await CGQAStorage.listThreads({providerId:"chatgpt",conversationId:"cgqa-regression"}))[0].messages[1].status === "completed");
    const recovered = await savedThread();
    assert.equal(recovered.mainChatItems[0].assistantSignature, "message:answer-message");
    assert.ok(recovered.messages[1].html.includes('src="data:image/png;base64,'));
    assert.equal(/Edit image|Share image|blob:/.test(recovered.messages[1].html), false);
    await page.waitForFunction(() => document.querySelector(".cgqa-message[data-message-index='1'] img")?.naturalWidth === 32);
    await page.locator(".cgqa-message-refresh").click();
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0, "subsequent refresh uses the chosen identity without another selection");
    assert.equal((await savedThread()).messages[1].html, recovered.messages[1].html);
    assert.deepEqual(errors, []);
    console.log("PASS observed image-only recovery: missing prompt/assistant markers, preview choice, stored identity, safe pixels and picker lifecycle");
  } finally {
    await page.evaluate(() => { CGQAApp.destroy(); if (window.recoveryImageUrl) URL.revokeObjectURL(recoveryImageUrl); });
    await page.waitForFunction(() => fixtureTimeouts.size === 0);
    assert.equal(await page.locator(".cgqa-reply-source-picker").count(), 0);
    assert.deepEqual(await page.evaluate(() => ({observers:fixtureObservers.size,intervals:fixtureIntervals.size,timeouts:fixtureTimeouts.size})), {observers:0,intervals:0,timeouts:0});
    await page.close();
  }
}

async function checkPendingLifecycle(browser) {
  for (const scenario of ["waiting", "resume", "idle", "missing", "stale-stop"]) {
    const { page, errors, openDraft } = await createRuntimeFixture(browser);
    try {
      await page.evaluate((scenario) => { window.fixtureSubmissionMode = scenario; }, scenario);
      await openDraft();
      await page.locator(".cgqa-input").fill(`Lifecycle ${scenario}`);
      await page.locator(".cgqa-send-button").click();
      if (scenario !== "missing") await page.waitForFunction(() => Boolean(window.fixtureAnswer?.isConnected));
      if (scenario !== "waiting" && scenario !== "missing") {
        await page.waitForFunction(() => [...document.querySelectorAll(".cgqa-message-body")].some((node) => node.textContent.includes("Partial answer")));
      }
      // Allow one real polling tick so provider generation/submission is observed.
      await page.waitForTimeout(1100);
      if (scenario === "waiting") {
        await page.evaluate(() => { window.fixtureTimeOffset += 121000; });
        await page.waitForTimeout(1200);
        assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "generation without any text must not hit a total timeout");
        await page.evaluate(() => finishFixtureReply());
      } else if (scenario === "resume") {
        await page.evaluate(() => { window.fixtureTimeOffset += 121000; finishFixtureReply(); });
      } else if (scenario === "idle") {
        await page.evaluate(() => {
          fixtureAnswer.remove(); fixturePrompt.remove(); fixtureStop.remove();
          window.fixtureTimeOffset += 20000;
        });
        await page.waitForTimeout(1200);
        assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "observed submission must survive prompt virtualization");
        await page.evaluate(() => { window.fixtureTimeOffset += 121000; });
      } else if (scenario === "missing") {
        await page.evaluate(() => { window.fixtureTimeOffset += 16000; });
      } else if (scenario === "stale-stop") {
        await page.evaluate(() => {
          CGQAProvider.stopGeneration = () => new Promise((resolve) => { window.resolveOldStop = resolve; });
        });
        await page.locator(".cgqa-send-button.is-generating").click();
        await page.waitForFunction(() => Boolean(window.resolveOldStop));
        await page.evaluate(() => {
          CGQAApp.destroy();
          delete globalThis.CGQAContentRuntime;
          fixtureStop.remove();
        });
        await page.addScriptTag({ path: path.join(project, "src/content.js") });
        await page.waitForFunction(() => document.querySelector(".cgqa-quote-chip"));
        await page.evaluate(() => CGQAApp.openThread(document.querySelector(".cgqa-quote-chip").dataset.threadId));
        await page.locator(".cgqa-input").fill("New generation after teardown");
        await page.locator(".cgqa-send-button").click();
        await page.waitForFunction(() => window.fixtureSendCount === 2);
        await page.evaluate(() => resolveOldStop(true));
        await page.waitForTimeout(1200);
        assert.equal(await page.locator(".cgqa-send-button.is-generating").count(), 1, "old stop callback must not release replacement capture");
        assert.ok(await page.evaluate(() => fixtureIntervals.size > 0 && fixtureObservers.size > 0));
        await page.evaluate(() => finishFixtureReply());
      }
      await page.waitForFunction(() => !document.querySelector(".cgqa-send-button.is-generating"));
      const message = await page.evaluate(async () => (await CGQAStorage.listThreads({providerId:"chatgpt",conversationId:"cgqa-regression"}))[0].messages.at(-1));
      if (scenario === "idle" || scenario === "missing") {
        assert.equal(message.status, "failed");
        assert.ok(message.content.includes(scenario === "idle" ? "Partial answer" : "未检测到主聊天"));
      } else {
        assert.equal(message.status, "completed");
        assert.ok(message.content.includes("Late answer region"));
      }
      assert.deepEqual(await page.evaluate(() => ({observers:fixtureObservers.size, intervals:fixtureIntervals.size})), {observers:0, intervals:0}, "terminal state releases capture resources");
      assert.deepEqual(errors, []);
      console.log(`PASS pending lifecycle: ${scenario}`);
    } finally {
      await page.evaluate(() => CGQAApp.destroy());
      await page.close();
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
