// Development-only checks using an existing Playwright installation.
// CGQA_PLAYWRIGHT_MODULE and CGQA_BROWSER_PATH follow chatgpt-dom-regression.cjs.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");
const project = path.resolve(__dirname, "..");
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9S8AAAAASUVORK5CYII=";

async function run() {
  const browser = await chromium.launch({ headless: true, ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.route("**/*", (route) => route.abort());
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent("<!doctype html><meta charset='UTF-8'><main></main>");
    for (const file of ["src/theme.css", "src/styles.css", "src/manager.css"]) {
      await page.addStyleTag({ path: path.join(project, file) });
    }
    for (const file of ["src/sanitize.js", "src/sidebar.js"]) {
      await page.addScriptTag({ path: path.join(project, file) });
    }
    const result = await page.evaluate((png) => {
      const safe = `<div class="host-grid cgqa-rich-grid" style="display:grid" data-host="discard"><div class="cgqa-rich-card"><div class="cgqa-rich-title">Route A</div><div class="cgqa-rich-row"><span>Label:</span><span>Value</span></div><p>E=mc<sup>2</sup>; H<sub>2</sub>O</p></div><div class="cgqa-rich-card"><details open><summary>Details</summary><p>Useful detail</p></details><figure><img src="${png}" alt="Diagram" width="1200"><figcaption>Figure 1</figcaption></figure></div></div>
        <math display="block"><semantics><mfrac><mi>a</mi><mi>b</mi></mfrac><annotation encoding="application/x-tex">a/b duplicate</annotation></semantics></math>
        <svg viewBox="0 0 100 40" width="600" aria-label="Static diagram"><title>Diagram</title><g transform="translate(2 3) scale(0.9)"><rect width="90" height="30" fill="currentColor"/><text x="5" y="20" fill="#fff">Label</text></g></svg>
        <table><caption>Results</caption><thead><tr><th scope="col" align="right">Value</th></tr></thead><tbody><tr><td colspan="2">42</td></tr></tbody></table>`;
      const html = CGQASanitize.sanitizeMessageHtml(safe);
      const fragment = document.createElement("div");
      fragment.innerHTML = html;
      const hostile = `<script>window.evil=1</script><style>body{display:none}</style><iframe srcdoc="bad"></iframe><object data="https://example.com"></object>
        <a href="javascript:window.evil=1" onclick="window.evil=1">bad link</a><img src="javascript:evil" alt="Image description" onerror="window.evil=1"><img src="blob:local-only" alt="Expired picture"><img src="data:image/svg+xml;base64,PHN2Zz4=" alt="Unsafe vector image">
        <svg onload="window.evil=1"><foreignObject><div>dangerous HTML</div></foreignObject><use href="https://example.com/a.svg#x"/><image href="https://example.com/a.png"/><animate attributeName="href" values="javascript:evil"/><path d="M0 0L5 5" fill="url(https://example.com/fill)" stroke="url(#hidden)" style="filter:url(x)" transform="translate(2) url(evil)"/><text onclick="evil">Visible label</text></svg>
        <math href="javascript:evil"><mi style="color:red" mathvariant="bold">x</mi><annotation-xml encoding="text/html"><img src="x" onerror="evil"></annotation-xml></math>`;
      const sanitizedHostile = CGQASanitize.sanitizeMessageHtml(hostile);
      const hostileNode = document.createElement("div");
      hostileNode.innerHTML = sanitizedHostile;
      const markdown = CGQASanitize.renderStreamingMarkdown("| A | B |\n| :--- | ---: |\n| 1 | `a|b` |\n\n[Source](https://example.com/a?x=1&y=2)\n\n- parent\n  - child\n    3. grandchild\n- sibling\n\n```js\nconst x = '<tag>';\n```");
      const markdownNode = document.createElement("div");
      markdownNode.innerHTML = markdown;
      const sidebar = CGQASidebar.buildSidebar({});
      sidebar.render({ threadId: "rich", threadType: "quick", displayIndex: 1, messages: [{ role: "assistant", status: "complete", content: "rich content", contentFormat: "html", html, createdAt: Date.now() }] });
      const body = document.querySelector(".cgqa-message-html");
      const row = body.querySelector(".cgqa-rich-row");
      const rowChildren = [...row.children].map((node) => node.getBoundingClientRect().toJSON());
      const contentBox = body.getBoundingClientRect();
      const layout = {
        display: getComputedStyle(body.querySelector(".cgqa-rich-grid")).display,
        rowDisplay: getComputedStyle(row).display,
        rowGap: rowChildren[1].left - rowChildren[0].right,
        bodyWidth: contentBox.width,
        imageWidth: body.querySelector("img").getBoundingClientRect().width,
        svgWidth: body.querySelector("svg").getBoundingClientRect().width,
        overflow: body.scrollWidth > body.clientWidth + 1,
        sup: getComputedStyle(body.querySelector("sup")).verticalAlign,
        mathFont: getComputedStyle(body.querySelector("mi")).fontFamily,
        numeratorTop: body.querySelector("mfrac > mi:first-child").getBoundingClientRect().top,
        denominatorTop: body.querySelector("mfrac > mi:last-child").getBoundingClientRect().top
      };
      sidebar.destroy();
      return {
        html, idempotent: html === CGQASanitize.sanitizeMessageHtml(html),
        namespaces: [fragment.querySelector("math").namespaceURI, fragment.querySelector("mfrac").namespaceURI, fragment.querySelector("svg").namespaceURI, fragment.querySelector("rect").namespaceURI],
        hostClass: fragment.querySelector(".host-grid") !== null,
        hostAttributes: fragment.querySelector("[style],[data-host]") !== null,
        imageSrc: fragment.querySelector("img").src,
        sup: fragment.querySelector("sup")?.textContent,
        sub: fragment.querySelector("sub")?.textContent,
        details: fragment.querySelector("details")?.open,
        caption: fragment.querySelector("caption")?.textContent,
        annotationCount: fragment.querySelectorAll("annotation").length,
        sanitizedHostile, hostileIdempotent: sanitizedHostile === CGQASanitize.sanitizeMessageHtml(sanitizedHostile),
        dangerousTags: hostileNode.querySelectorAll("script,style,iframe,object,foreignObject,use,image,animate,annotation-xml").length,
        dangerousAttributes: [...hostileNode.querySelectorAll("*")].flatMap((node) => [...node.attributes]).filter((attribute) => /^on/i.test(attribute.name) || /(?:javascript:|url\(|blob:)/i.test(attribute.value)).length,
        placeholders: [...hostileNode.querySelectorAll(".cgqa-rich-placeholder")].map((node) => node.textContent),
        markdownTable: markdownNode.querySelector("table tbody td:nth-child(2)")?.textContent,
        markdownAlignment: markdownNode.querySelector("table th:nth-child(2)")?.getAttribute("align"),
        markdownLink: markdownNode.querySelector("a")?.getAttribute("href"),
        markdownNested: markdownNode.querySelector("ul > li > ul > li > ol")?.getAttribute("start"),
        markdownCode: markdownNode.querySelector("pre code")?.textContent,
        layout
      };
    }, png);
    assert.equal(result.idempotent, true, "stored HTML must survive repeated sanitization unchanged");
    assert.deepEqual(result.namespaces, ["http://www.w3.org/1998/Math/MathML", "http://www.w3.org/1998/Math/MathML", "http://www.w3.org/2000/svg", "http://www.w3.org/2000/svg"]);
    assert.equal(result.hostClass, false);
    assert.equal(result.hostAttributes, false);
    assert.equal(result.imageSrc, png);
    assert.equal(result.sup, "2");
    assert.equal(result.sub, "2");
    assert.equal(result.details, true);
    assert.equal(result.caption, "Results");
    assert.equal(result.annotationCount, 0, "MathML annotations must not duplicate the formula");
    assert.equal(result.dangerousTags, 0, result.sanitizedHostile);
    assert.equal(result.dangerousAttributes, 0, result.sanitizedHostile);
    assert.equal(result.hostileIdempotent, true);
    assert.deepEqual(result.placeholders, ["Image description", "Expired picture", "Unsafe vector image"]);
    assert.equal(result.markdownTable, "a|b");
    assert.equal(result.markdownAlignment, "right");
    assert.equal(result.markdownLink, "https://example.com/a?x=1&y=2");
    assert.equal(result.markdownNested, "3");
    assert.equal(result.markdownCode, "const x = '<tag>';" );
    assert.equal(result.layout.display, "grid");
    assert.equal(result.layout.rowDisplay, "flex");
    assert.ok(result.layout.rowGap >= 10, "row labels and values need visible spacing");
    assert.ok(result.layout.imageWidth <= result.layout.bodyWidth, "images must fit a narrow panel");
    assert.ok(result.layout.svgWidth <= result.layout.bodyWidth, "SVG must fit a narrow panel");
    assert.equal(result.layout.overflow, false, JSON.stringify(result.layout));
    assert.equal(result.layout.sup, "super");
    assert.ok(result.layout.mathFont.includes("Math"));
    assert.ok(result.layout.numeratorTop < result.layout.denominatorTop, "native MathML must render a vertical fraction");
    await page.setViewportSize({ width: 360, height: 640 });
    const narrow = await page.evaluate((html) => {
      const sidebar = CGQASidebar.buildSidebar({});
      sidebar.render({ threadId: "narrow", threadType: "quick", displayIndex: 1, messages: [{ role: "assistant", contentFormat: "html", html, content: "rich", createdAt: Date.now() }] });
      const body = document.querySelector(".cgqa-message-html");
      const result = { overflow: body.scrollWidth > body.clientWidth + 1, width: body.clientWidth };
      sidebar.destroy();
      return result;
    }, result.html);
    assert.equal(narrow.overflow, false, JSON.stringify(narrow));
    // Host resets and quirks-mode table defaults can override inherited text colors.
    await page.addStyleTag({ content: "table { color: initial; }" });
    await page.emulateMedia({ colorScheme: "dark" });
    const dark = await page.evaluate((html) => {
      const sidebar = CGQASidebar.buildSidebar({});
      sidebar.render({ threadId: "dark", threadType: "quick", displayIndex: 1, messages: [{ role: "assistant", contentFormat: "html", html: html + '<svg viewBox="0 0 80 30"><text x="2" y="20">Default text</text></svg>', content: "rich", createdAt: Date.now() }] });
      const body = document.querySelector(".cgqa-message-html");
      const inherited = ["table", "th", "td", ".cgqa-rich-card", ".cgqa-rich-title", ".cgqa-rich-row", "math", "mi", "summary", "figcaption"].map((selector) => ({ selector, color: getComputedStyle(body.querySelector(selector)).color }));
      const defaultSvgText = body.querySelector("svg:last-child text");
      const colors = {
        foreground: getComputedStyle(body).color,
        background: getComputedStyle(body.closest(".cgqa-message-body")).backgroundColor,
        inherited,
        defaultSvgFill: getComputedStyle(defaultSvgText).fill,
        explicitSvgFill: getComputedStyle(body.querySelector('text[fill="#fff"]')).fill
      };
      sidebar.destroy();
      return colors;
    }, result.html);
    assert.notEqual(dark.foreground, "rgb(0, 0, 0)", "dark text must have a light foreground");
    assert.notEqual(dark.foreground, dark.background);
    for (const entry of dark.inherited) {
      assert.equal(entry.color, dark.foreground, `${entry.selector} must inherit the dark answer foreground`);
    }
    assert.equal(dark.defaultSvgFill, dark.foreground, "default SVG labels must inherit the foreground");
    assert.equal(dark.explicitSvgFill, "rgb(255, 255, 255)", "explicit diagram colors must remain unchanged");
    await verifyChatGPTInterfaceDisplay(page);
    await verifyManagerCodeBlocksAndCitations(browser);
    await verifyStreamingCheckpoints(browser);
    await verifyCodeDiagramLayout(page);
    assert.deepEqual(errors, []);
    console.log("PASS safe rich HTML, namespace-correct MathML/SVG, stable sanitization, media placeholders, responsive cards, dark text inheritance, Markdown tables/links/nested lists");
  } finally {
    await browser.close();
  }
}
async function verifyChatGPTInterfaceDisplay(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    const ui = await page.evaluate(async ({ png, colorScheme }) => {
      const copiedItems = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            copiedItems.push(value);
          }
        }
      });
      const citationHtml = CGQASanitize.sanitizeMessageHtml(
        `<p>12 月 6 日，又有媒体对相关代码进行了调查。<a class="cgqa-rich-citation" href="https://example.org/news"><img src="${png}" alt=""><img src="${png}" alt="">i10X News +1</a></p><pre><code class="language-json">{"ok":true}</code></pre><pre><code class="language-objective-cpp">id x;</code></pre><pre><code>plain text diagram</code></pre>`
      );
      const sidebar = CGQASidebar.buildSidebar({
        getAssistantLabel: () => "ChatGPT",
        onRefreshAssistantMessage() {},
        onRegenerateAssistantMessage() {}
      });
      sidebar.render({
        threadId: `chatgpt-ui-${colorScheme}`,
        displayIndex: 1,
        quoteText: "Quoted text",
        messages: [
          { role: "user", content: "消息来源是什么？", status: "completed", createdAt: Date.now() - 1000 },
          { role: "assistant", content: "回答", contentFormat: "html", html: citationHtml, status: "completed", createdAt: Date.now() }
        ]
      });
      const messagesRect = document.querySelector(".cgqa-messages").getBoundingClientRect();
      const userBody = document.querySelector(".cgqa-message-user .cgqa-message-body");
      const assistantBody = document.querySelector(".cgqa-message-assistant .cgqa-message-body");
      const paragraph = assistantBody.querySelector("p");
      const citation = assistantBody.querySelector(".cgqa-rich-citation");
      const countBadge = citation.querySelector(".cgqa-citation-count");
      const icons = [...citation.querySelectorAll("img")];
      const codeBlocks = [...assistantBody.querySelectorAll(".cgqa-code-block")];
      const pre = assistantBody.querySelector("pre");
      const jsonCodeCopy = codeBlocks[0]?.querySelector(".cgqa-code-copy");
      const objcCodeLang = codeBlocks[1]?.querySelector(".cgqa-code-lang")?.textContent || "";
      const plainCodeLang = codeBlocks[2]?.querySelector(".cgqa-code-lang")?.textContent || "";
      const codeCopyHoverBg = getComputedStyle(jsonCodeCopy).getPropertyValue("--cgqa-code-copy-hover-bg").trim();
      const codeHeaderBg = getComputedStyle(codeBlocks[0].querySelector(".cgqa-code-header")).backgroundColor;
      jsonCodeCopy?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const codeCopyFeedback = {
        copiedClass: jsonCodeCopy?.classList.contains("is-copied") || false,
        labelAfterClick: jsonCodeCopy?.textContent?.trim() || "",
        copiedCode: copiedItems[0] || ""
      };
      const messageCopyBtn = document.querySelector(".cgqa-message-copy");
      messageCopyBtn?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const copiedReply = copiedItems[1] || "";

      const userRect = userBody.getBoundingClientRect();
      const assistantRect = assistantBody.getBoundingClientRect();
      const paragraphRect = paragraph.getBoundingClientRect();
      const citationRect = citation.getBoundingClientRect();
      const iconRects = icons.map((img) => img.getBoundingClientRect());
      const result = {
        userRightAligned: userRect.left > messagesRect.left + 40 && userRect.width < assistantRect.width,
        userRadius: parseFloat(getComputedStyle(userBody).borderTopLeftRadius),
        assistantBorderWidth: parseFloat(getComputedStyle(assistantBody).borderTopWidth),
        citationDisplay: getComputedStyle(citation).display,
        citationText: citation.textContent,
        citationCountText: countBadge?.textContent || "",
        citationInsideParagraphBox: citationRect.top >= paragraphRect.top - 4 && citationRect.bottom <= paragraphRect.bottom + 4,
        iconSize: { width: Math.round(iconRects[0].width), height: Math.round(iconRects[0].height) },
        stackedIconOverlap: iconRects.length === 2 && iconRects[1].left < iconRects[0].right,
        preLang: pre?.dataset.cgqaLang || "",
        codeBlockCount: codeBlocks.length,
        jsonCodeLang: codeBlocks[0]?.querySelector(".cgqa-code-lang")?.textContent || "",
        objcCodeLang,
        plainCodeLang,
        codeCopyHoverBg,
        codeHeaderBg,
        codeCopyFeedback,
        copiedReply,
        copiedReplyLeaksHeader: /复制代码|已复制|纯文本/.test(copiedReply),
        hasCopyButton: Boolean(messageCopyBtn),
        panelBg: getComputedStyle(document.querySelector(".cgqa-root")).backgroundColor,
        assistantBg: getComputedStyle(assistantBody).backgroundColor
      };
      sidebar.destroy();
      CGQASidebar.hideToast?.();
      return result;
    }, { png, colorScheme });
    assert.equal(ui.userRightAligned, true, `${colorScheme}: user bubble must be right-aligned like ChatGPT`);
    assert.ok(ui.userRadius >= 16, `${colorScheme}: user bubble must use ChatGPT pill radius`);
    assert.equal(ui.assistantBorderWidth, 0, `${colorScheme}: assistant reply must render borderless like ChatGPT`);
    assert.equal(ui.citationDisplay, "inline-flex", `${colorScheme}: citation must stay inline-flex`);
    assert.equal(ui.citationText, "i10X News +1", `${colorScheme}: citation full text must remain intact`);
    assert.equal(ui.citationCountText, "+1", `${colorScheme}: citation count suffix renders muted`);
    assert.equal(ui.citationInsideParagraphBox, true, `${colorScheme}: citation pill must render inline inside the paragraph`);
    assert.deepEqual(ui.iconSize, { width: 14, height: 14 }, `${colorScheme}: citation favicon must stay compact 14x14`);
    assert.equal(ui.stackedIconOverlap, true, `${colorScheme}: multi-favicon citation pill must stack icons cleanly`);
    assert.equal(ui.preLang, "json", `${colorScheme}: fenced code block keeps language dataset`);
    assert.equal(ui.codeBlockCount, 3, `${colorScheme}: named and plaintext code blocks render ChatGPT header bars`);
    assert.equal(ui.jsonCodeLang, "json", `${colorScheme}: code header shows language label`);
    assert.equal(ui.objcCodeLang, "objective-c++", `${colorScheme}: objective-cpp formats as objective-c++`);
    assert.equal(ui.plainCodeLang, "纯文本", `${colorScheme}: untagged code header shows plain text label`);
    assert.notEqual(ui.codeCopyHoverBg, ui.codeHeaderBg, `${colorScheme}: code copy hover background must differ from code header background`);
    assert.equal(ui.codeCopyFeedback.copiedClass, true, `${colorScheme}: code copy button enters copied state`);
    assert.equal(ui.codeCopyFeedback.labelAfterClick, "已复制", `${colorScheme}: code copy button confirms copy`);
    assert.equal(ui.codeCopyFeedback.copiedCode, '{"ok":true}', `${colorScheme}: code copy button copies exact code text`);
    assert.equal(ui.copiedReplyLeaksHeader, false, `${colorScheme}: message copy must not leak code header chrome`);
    assert.ok(ui.copiedReply.includes("又有媒体对相关代码进行了调查。i10X News +1"), `${colorScheme}: copied message keeps inline citation on the same line: ${JSON.stringify(ui.copiedReply)}`);
    assert.equal(ui.hasCopyButton, true, `${colorScheme}: assistant message renders copy action button`);
    assert.equal(ui.assistantBg, ui.panelBg, `${colorScheme}: assistant reply canvas must blend seamlessly with opaque panel background`);
  }
  // Verify waiting breathing-dot indicator transitions cleanly to streamed content.
  await page.emulateMedia({ colorScheme: "light" });
  const waiting = await page.evaluate(async () => {
    const sidebar = CGQASidebar.buildSidebar({ getAssistantLabel: () => "ChatGPT" });
    sidebar.render({
      threadId: "waiting-dot",
      displayIndex: 1,
      quoteText: "q",
      messages: [
        { role: "user", content: "解释一下", status: "completed", createdAt: Date.now() - 500 },
        { role: "assistant", content: "生成中...", status: "generating", contentFormat: "text", createdAt: Date.now() }
      ]
    });
    const body = document.querySelector(".cgqa-message-assistant .cgqa-message-body");
    const initial = {
      isWaiting: body.classList.contains("is-waiting"),
      hasDot: Boolean(body.querySelector(".cgqa-generating-indicator .cgqa-generating-dot")),
      text: body.textContent.trim()
    };
    sidebar.updateStreamingMessage("waiting-dot", 1, { text: "生成中...", markdown: true });
    await new Promise((resolve) => setTimeout(resolve, 460));
    const afterPendingMd = {
      isWaiting: body.classList.contains("is-waiting"),
      hasDot: Boolean(body.querySelector(".cgqa-generating-indicator .cgqa-generating-dot")),
      text: body.textContent.trim()
    };
    sidebar.updateStreamingMessage("waiting-dot", 1, { text: "", html: "<script>bad()</script>" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const afterEmptyHtml = {
      isWaiting: body.classList.contains("is-waiting"),
      hasDot: Boolean(body.querySelector(".cgqa-generating-indicator .cgqa-generating-dot")),
      text: body.textContent.trim()
    };
    sidebar.updateStreamingMessage("waiting-dot", 1, { text: "正在回复的第一句", html: "<p>正在回复的第一句</p>" });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const afterStream = {
      isWaiting: body.classList.contains("is-waiting"),
      hasDot: Boolean(body.querySelector(".cgqa-generating-indicator")),
      text: body.textContent.trim()
    };
    sidebar.destroy();
    return { initial, afterPendingMd, afterEmptyHtml, afterStream };
  });
  assert.deepEqual(waiting.initial, { isWaiting: true, hasDot: true, text: "" }, "initial generating state must show breathing dot instead of raw placeholder text");
  assert.deepEqual(waiting.afterPendingMd, { isWaiting: true, hasDot: true, text: "" }, "pending streaming markdown must keep breathing dot even after deferred timer");
  assert.deepEqual(waiting.afterEmptyHtml, { isWaiting: true, hasDot: true, text: "" }, "empty sanitized streaming html must keep breathing dot");
  assert.deepEqual(waiting.afterStream, { isWaiting: false, hasDot: false, text: "正在回复的第一句" }, "streaming content must replace the waiting dot");

  // Verify host-page theme sync overrides OS colorScheme across panel, attached selection button,
  // toast, block reference bar and message meta while keeping accent intact; also verify manager-shell contrast.
  await page.emulateMedia({ colorScheme: "light" });
  const sync = await page.evaluate(async (png) => {
    document.documentElement.dataset.cgqaTheme = "pink";
    document.documentElement.classList.add("dark");
    const sidebar = CGQASidebar.buildSidebar({ getAssistantLabel: () => "ChatGPT" });
    sidebar.render({ threadId: "host-sync", displayIndex: 1, quoteText: "q", messages: [{ role: "user", content: "hi", status: "completed" }] });
    CGQASidebar.showToast("测试提示");
    const attached = document.createElement("button");
    attached.className = "cgqa-selection-attached-button";
    attached.textContent = "提问";
    document.body.append(attached);
    const refBar = document.createElement("div");
    refBar.className = "cgqa-block-reference-bar";
    refBar.textContent = "引用";
    document.body.append(refBar);

    const root = document.querySelector(".cgqa-root");
    const toast = document.querySelector(".cgqa-toast");
    const meta = document.querySelector(".cgqa-message-meta");
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dark = {
      panelBg: getComputedStyle(root).backgroundColor,
      accent: getComputedStyle(root).getPropertyValue("--cgqa-accent").trim(),
      attachedBg: getComputedStyle(attached).backgroundColor,
      toastBg: getComputedStyle(toast).backgroundColor,
      metaColor: getComputedStyle(meta).color,
      refBarColor: getComputedStyle(refBar).color
    };
    document.documentElement.classList.replace("dark", "light");
    attached.getBoundingClientRect();
    await Promise.all(attached.getAnimations().map((animation) => animation.finished));
    const light = {
      panelBg: getComputedStyle(root).backgroundColor,
      accent: getComputedStyle(root).getPropertyValue("--cgqa-accent").trim(),
      attachedBg: getComputedStyle(attached).backgroundColor,
      toastBg: getComputedStyle(toast).backgroundColor,
      metaColor: getComputedStyle(meta).color,
      refBarColor: getComputedStyle(refBar).color
    };
    attached.remove();
    refBar.remove();
    CGQASidebar.hideToast?.();
    sidebar.destroy();
    document.documentElement.classList.remove("light");

    // Verify inline style color-scheme dark propagates to toast via applyHostColorScheme,
    // plus body[data-theme="dark"], html.dark-theme, and floating selection button typography.
    document.documentElement.style.colorScheme = "dark";
    CGQASidebar.showToast("inline dark toast");
    const inlineToastScheme = document.querySelector(".cgqa-toast")?.dataset.cgqaColorScheme || "";
    CGQASidebar.hideToast?.();
    document.documentElement.style.colorScheme = "";

    document.body.setAttribute("data-theme", "dark");
    const bodyThemeSidebar = CGQASidebar.buildSidebar({ getAssistantLabel: () => "ChatGPT" });
    bodyThemeSidebar.render({ threadId: "body-dark", displayIndex: 1, quoteText: "q", messages: [{ role: "user", content: "hi" }] });
    CGQASidebar.showSelectionMenu({ left: 100, top: 100, bottom: 120, right: 180 }, () => {});
    const bodyDark = {
      panelBg: getComputedStyle(document.querySelector(".cgqa-root")).backgroundColor,
      floatingFontSize: getComputedStyle(document.querySelector(".cgqa-selection-floating-button")).fontSize,
      floatingFontWeight: getComputedStyle(document.querySelector(".cgqa-selection-floating-button")).fontWeight
    };
    CGQASidebar.hideSelectionMenu();
    bodyThemeSidebar.destroy();
    document.body.removeAttribute("data-theme");

    document.documentElement.classList.add("dark-theme");
    const htmlDarkThemeSidebar = CGQASidebar.buildSidebar({ getAssistantLabel: () => "ChatGPT" });
    htmlDarkThemeSidebar.render({ threadId: "html-dark-theme", displayIndex: 1, quoteText: "q", messages: [{ role: "user", content: "hi" }] });
    const htmlDarkThemeBg = getComputedStyle(document.querySelector(".cgqa-root")).backgroundColor;
    htmlDarkThemeSidebar.destroy();
    document.documentElement.classList.remove("dark-theme");
    delete document.documentElement.dataset.cgqaTheme;

    const shell = document.createElement("main");
    shell.className = "manager-shell";
    shell.innerHTML = `<div class="message-html"><p><a class="cgqa-rich-citation" href="https://example.org"><img src="${png}" alt="">i10X News +1</a></p></div>`;
    document.body.append(shell);
    return { dark, light, inlineToastScheme, bodyDark, htmlDarkThemeBg };
  }, png);
  assert.equal(sync.dark.panelBg, "rgb(33, 33, 33)", "host html.dark must force dark panel even under OS light");
  assert.equal(sync.light.panelBg, "rgb(255, 255, 255)", "live host html.light toggle must switch panel to light");
  assert.equal(sync.dark.accent, "#ec4899", "host theme sync must preserve user theme accent in dark");
  assert.equal(sync.light.accent, "#ec4899", "host theme sync must preserve user theme accent in light");
  assert.match(sync.dark.attachedBg, /^rgba\(47, 47, 47,/, "attached selection button must match dark ChatGPT toolbar under html.dark");
  assert.match(sync.light.attachedBg, /^rgba\(255, 255, 255,/, "attached selection button must switch back to light under html.light");
  assert.equal(sync.dark.toastBg, "rgb(47, 47, 47)", "toast must adapt to host html.dark");
  assert.equal(sync.dark.metaColor, "rgb(180, 180, 180)", "message meta must inherit dark muted token");
  assert.equal(sync.dark.refBarColor, "rgb(180, 180, 180)", "block reference bar must inherit dark muted token");
  assert.equal(sync.inlineToastScheme, "dark", "toast must sync inline host colorScheme via applyHostColorScheme");
  assert.equal(sync.bodyDark.panelBg, "rgb(33, 33, 33)", "body[data-theme=dark] must switch panel to dark");
  assert.equal(sync.bodyDark.floatingFontSize, "14px", "floating selection button must keep 14px font size");
  assert.equal(sync.bodyDark.floatingFontWeight, "600", "floating selection button must keep 600 font weight");
  assert.equal(sync.htmlDarkThemeBg, "rgb(33, 33, 33)", "html.dark-theme must switch panel to dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(200);
  const managerCite = await page.evaluate(() => {
    const shell = document.querySelector(".manager-shell");
    const cite = shell.querySelector(".cgqa-rich-citation");
    const style = { color: getComputedStyle(cite).color, bg: getComputedStyle(cite).backgroundColor };
    shell.remove();
    return style;
  });
  assert.equal(managerCite.color, "rgb(93, 93, 93)", "manager citation text stays readable under OS dark mode");
  assert.match(managerCite.bg, /^rgba\(13, 13, 13, 0\.05/, "manager citation pill background stays visible on white card under OS dark mode");
  console.log("PASS ChatGPT-style chat layout: right-aligned user bubble, borderless assistant canvas, code block copy header, waiting dot, host dark-mode sync, manager contrast and compact inline stacked news citation pills");
}
async function verifyManagerCodeBlocksAndCitations(browser) {
  const managerPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const managerErrors = [];
  managerPage.on("pageerror", (error) => managerErrors.push(error.message));
  try {
    await managerPage.emulateMedia({ colorScheme: "dark" });
    await managerPage.setContent(`<!doctype html><html lang="zh-CN"><body>
      <main class="manager-shell">
        <select id="theme-select"></select>
        <button id="refresh" type="button">刷新</button>
        <span id="conversation-count">0</span>
        <div id="conversation-list"></div>
        <div id="thread-empty"></div>
        <div id="thread-detail" hidden></div>
      </main>
      <template id="conversation-template">
        <button class="conversation-item" type="button">
          <span class="conversation-title"></span>
          <span class="conversation-meta"></span>
        </button>
      </template>
    </body></html>`);
    for (const file of ["src/theme.css", "src/manager.css"]) {
      await managerPage.addStyleTag({ path: path.join(project, file) });
    }
    await managerPage.evaluate((png) => {
      window.chrome = { storage: { onChanged: { addListener(fn) { window.managerChanged = fn; } } } };
      window.managerReads = { list: 0, detail: 0 };
      window.__copied = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async (text) => { window.__copied.push(text); } }
      });
      const conv = {
        storageId: "chatgpt:demo",
        conversationId: "demo",
        providerId: "chatgpt",
        providerLabel: "ChatGPT",
        title: "Demo",
        threadCount: 1,
        messageCount: 1,
        updatedAt: Date.now(),
        threads: [{
          threadId: "t1",
          displayIndex: 1,
          quoteText: "Quoted",
          updatedAt: Date.now(),
          messages: [
            { role: "user", content: "代码怎么写？", createdAt: Date.now() - 500 },
            {
              role: "assistant",
              content: "示例",
              contentFormat: "html",
              html: `<p>参考报道。<a class="cgqa-rich-citation" href="https://example.org/n"><img src="${png}" alt=""><img src="${png}" alt="">i10X News +1</a></p><pre><code class="language-python">print("hi")</code></pre><pre><code>raw block</code></pre>`,
              createdAt: Date.now()
            }
          ]
        }]
      };
      globalThis.CGQAStorage = {
        getStorageKey: (ref) => "cgqa:v3:chatgpt:" + ref.conversationId,
        getThemeSettings: async () => "green",
        saveThemeSettings: async (t) => t,
        listConversations: async () => { managerReads.list++; return [conv]; },
        rebuildConversationIndex: async () => [conv],
        getConversation: async () => { managerReads.detail++; return structuredClone(conv); },
        deleteConversation: async () => {},
        deleteThread: async () => {}
      };
      window.managerFixture = conv;
    }, png);
    for (const file of ["src/theme.js", "src/sanitize.js", "src/manager.js"]) {
      await managerPage.addScriptTag({ path: path.join(project, file) });
    }
    await managerPage.waitForSelector("#thread-detail .cgqa-code-block", { timeout: 5000 });
    const result = await managerPage.evaluate(async () => {
      const blocks = [...document.querySelectorAll("#thread-detail .cgqa-code-block")];
      const langs = blocks.map((b) => b.querySelector(".cgqa-code-lang")?.textContent || "");
      const copyBtn = blocks[0]?.querySelector(".cgqa-code-copy");
      const headerBg = getComputedStyle(blocks[0].querySelector(".cgqa-code-header")).backgroundColor;
      const copyIconFill = getComputedStyle(copyBtn.querySelector("svg")).fill;
      copyBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const citationImgs = document.querySelectorAll("#thread-detail .cgqa-rich-citation > img").length;
      return {
        langs,
        headerBg,
        copyIconFill,
        copied: window.__copied,
        labelAfterClick: copyBtn.textContent.trim(),
        isCopied: copyBtn.classList.contains("is-copied"),
        citationImgs
      };
    });
    assert.deepEqual(result.langs, ["python", "纯文本"], "manager code blocks must render language and plaintext headers");
    assert.equal(result.headerBg, "rgb(243, 243, 243)", "manager code header stays light even under OS dark mode");
    assert.equal(result.copyIconFill, "none", "manager copy icon SVG must not be filled solid");
    assert.deepEqual(result.copied, ['print("hi")'], "manager code copy button must copy exact code text");
    assert.equal(result.labelAfterClick, "已复制");
    assert.equal(result.isCopied, true);
    assert.equal(result.citationImgs, 2, "manager renders stacked multi-favicon citations");
    await managerPage.evaluate(() => {
      window.savedCard = document.querySelector(".thread-card");
      managerChanged({ "cgqa:v3:chatgpt:elsewhere": {}, "cgqa:index:v3": {} }, "local");
    });
    await managerPage.waitForFunction(() => managerReads.list === 2);
    assert.deepEqual(await managerPage.evaluate(() => managerReads), { list: 2, detail: 1 });
    await managerPage.evaluate(() => {
      managerFixture.threads.push({ threadId: "t2", messages: [{ role: "assistant", content: "live" }] });
      managerChanged({ "cgqa:v3:chatgpt:demo": {} }, "local");
    });
    await managerPage.waitForFunction(() => document.querySelectorAll(".thread-card").length === 2);
    assert.deepEqual(await managerPage.evaluate(() => ({ ...managerReads, reused: savedCard.isConnected })),
      { list: 2, detail: 2, reused: true }, "active conversation changes should reuse unchanged cards without reading the index");
    assert.deepEqual(managerErrors, []);
    console.log("PASS manager page: ChatGPT code block header/copy button and stacked citations stay light-themed under OS dark mode");
  } finally {
    await managerPage.close();
  }
}

async function verifyStreamingCheckpoints(browser) {
  const page = await browser.newPage();
  try {
    await page.addScriptTag({ path: path.join(project, "src/storage.js") });
    const result = await page.evaluate(async () => {
      const db = {};
      let indexAccesses = 0;
      const indexKey = "cgqa:index:v3";
      window.chrome = { runtime: { id: "storage-test" }, storage: { local: {
        get(keys, cb) {
          if (keys.includes(indexKey)) indexAccesses++;
          queueMicrotask(() => cb(Object.fromEntries(keys.map((k) => [k, structuredClone(db[k])]))));
        },
        set(data, cb) {
          if (data[indexKey]) indexAccesses++;
          Object.assign(db, structuredClone(data));
          queueMicrotask(cb);
        },
        remove(key, cb) { delete db[key]; queueMicrotask(cb); }
      } } };
      const ref = { providerId: "chatgpt", conversationId: "demo", title: "Demo" };
      const thread = {
        sourceConversationId: "demo", threadId: "t1",
        messages: [{ role: "user", content: "q" }, { role: "assistant", status: "generating", content: "..." }],
        mainChatItems: [{ assistantMessageIndex: 1, promptToken: "p1" }]
      };
      const checkpoint = () => CGQAStorage.saveThread(thread, ref, { allowCreate: false, checkpointToken: "p1" });
      await CGQAStorage.saveThread(thread, ref);
      indexAccesses = 0;
      Object.assign(thread.messages[1], { content: "partial", html: "<p>partial</p>" });
      await checkpoint();
      const record = await CGQAStorage.getConversation(ref);
      const partial = record.threads[0].messages[1].html;
      const checks = indexAccesses;
      const inSync = db[indexKey].conversations[0].updatedAt === record.updatedAt;
      const completed = structuredClone(thread);
      completed.messages[1].status = "completed";
      await CGQAStorage.saveThread(completed, ref);
      const afterFinish = await checkpoint();
      const newer = structuredClone(thread);
      newer.mainChatItems.push({ assistantMessageIndex: 1, promptToken: "p2" });
      await CGQAStorage.saveThread(newer, ref);
      const afterRegenerate = await checkpoint();
      await CGQAStorage.deleteThread(ref, "t1");
      const afterDelete = await checkpoint();
      return { partial, checks, inSync, afterFinish, afterRegenerate, afterDelete, count: db[indexKey].conversations.length };
    });
    assert.deepEqual(result, { partial: "<p>partial</p>", checks: 0, inSync: true,
      afterFinish: null, afterRegenerate: null, afterDelete: null, count: 0 });
    console.log("PASS streaming checkpoint preserves HTML without index I/O, rejects stale submissions and deletion");
  } finally {
    await page.close();
  }
}

async function verifyCodeDiagramLayout(page) {
  const diagram = "用户\n  │\n  ▼\nNginx（公网服务器）\n  │\n  ▼\n后端服务（localhost:3000）\n\tUPSTREAM -> localhost:3000 -> backend_service_with_a_very_long_name";
  await page.setViewportSize({ width: 360, height: 700 });
  // Reproduce a host's wrapping reset; our block-code contract must win locally.
  await page.addStyleTag({ content: "pre { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-all; tab-size: 8; }" });
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    const layouts = await page.evaluate((diagram) => {
      const source = document.createElement("div");
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = diagram;
      pre.append(code);
      source.append(pre);
      const tokens = document.createElement("pre");
      tokens.innerHTML = "<code><span>iiii</span>\n<span>WWWW</span></code>";
      source.append(tokens);
      const paragraph = document.createElement("p");
      paragraph.innerHTML = "正文里的 <code>localhost:3000</code> 仍为行内代码。";
      source.append(paragraph);
      const html = CGQASanitize.sanitizeMessageHtml(source.innerHTML);
      function measure(body) {
        const pre = body.querySelector("pre");
        const code = pre.querySelector("code");
        const inline = body.querySelector("p code");
        const codeStyle = getComputedStyle(code);
        const tokenNodes = [...body.querySelectorAll("pre:nth-child(2) span")];
        const lineRects = [];
        let offset = 0;
        for (const line of diagram.split("\n")) {
          const leading = line.length - line.trimStart().length;
          const range = document.createRange();
          range.setStart(code.firstChild, offset + leading);
          range.setEnd(code.firstChild, offset + leading + 1);
          lineRects.push(range.getBoundingClientRect().toJSON());
          offset += line.length + 1;
        }
        pre.scrollLeft = pre.scrollWidth;
        return {
          text: code.textContent, visibleText: code.innerText,
          whiteSpace: codeStyle.whiteSpace, overflowWrap: codeStyle.overflowWrap,
          wordBreak: codeStyle.wordBreak, tabSize: codeStyle.tabSize, font: codeStyle.fontFamily,
          lineHeight: parseFloat(codeStyle.lineHeight), height: code.getBoundingClientRect().height,
          horizontalScroll: pre.scrollLeft, scrollWidth: pre.scrollWidth, viewportWidth: pre.clientWidth,
          bodyOverflow: body.scrollWidth > body.clientWidth + 1,
          tokenFonts: tokenNodes.map((node) => getComputedStyle(node).fontFamily),
          tokenWidths: tokenNodes.map((node) => node.getBoundingClientRect().width),
          lineRects,
          inline: { display: getComputedStyle(inline).display, whiteSpace: getComputedStyle(inline).whiteSpace, color: getComputedStyle(inline).color },
          blockColor: codeStyle.color
        };
      }
      const sidebar = CGQASidebar.buildSidebar({});
      sidebar.render({ threadId: "diagram", threadType: "quick", displayIndex: 1, messages: [{ role: "assistant", contentFormat: "html", html, content: diagram, createdAt: Date.now() }] });
      const panel = measure(document.querySelector(".cgqa-message-html"));
      sidebar.destroy();
      const manager = document.createElement("div");
      manager.className = "message-body is-html";
      manager.style.width = "320px";
      const managerHtml = document.createElement("div");
      managerHtml.className = "message-html";
      managerHtml.innerHTML = html;
      manager.append(managerHtml);
      document.body.append(manager);
      const management = measure(managerHtml);
      manager.remove();
      return { panel, management };
    }, diagram);
    for (const [surface, layout] of Object.entries(layouts)) {
      const name = `${surface} (${colorScheme})`;
      assert.equal(layout.text, diagram, `${name}: code text, indentation and tabs must survive sanitization`);
      assert.equal(layout.visibleText, diagram, `${name}: visible newlines must not collapse`);
      assert.equal(layout.whiteSpace, "pre", name);
      assert.equal(layout.overflowWrap, "normal", name);
      assert.equal(layout.wordBreak, "normal", name);
      assert.equal(layout.tabSize, "4", name);
      assert.ok(layout.font.includes("monospace"), name);
      assert.ok(layout.tokenFonts.every((font) => font === layout.font), `${name}: token spans must inherit the code font`);
      assert.ok(Math.abs(layout.tokenWidths[0] - layout.tokenWidths[1]) < 0.5, `${name}: four i/W glyphs must occupy the same number of columns`);
      assert.ok(Math.abs(layout.height - diagram.split("\n").length * layout.lineHeight) < 1, `${name}: long lines must not wrap`);
      for (let index = 1; index < layout.lineRects.length; index++) {
        assert.ok(Math.abs(layout.lineRects[index].top - layout.lineRects[index - 1].top - layout.lineHeight) < 1, `${name}: each diagram line must occupy one row`);
      }
      assert.ok(layout.lineRects[1].left > layout.lineRects[0].left + 10, `${name}: arrow indentation must remain visible`);
      assert.ok(layout.scrollWidth > layout.viewportWidth && layout.horizontalScroll > 0, `${name}: long lines must scroll inside pre`);
      assert.equal(layout.bodyOverflow, false, `${name}: the message itself must not overflow`);
      assert.equal(layout.inline.display, "inline", `${name}: ordinary inline code stays inline`);
      assert.equal(layout.inline.whiteSpace, "normal", `${name}: ordinary inline whitespace behavior stays unchanged`);
      assert.notEqual(layout.inline.color, layout.blockColor, `${name}: block diagrams must not use inline-code accent styling`);
    }
  }
  console.log("PASS Chinese/ASCII code diagrams preserve rows, indentation, token font and tab stops; long lines scroll in narrow panels and history; inline code remains unchanged");

  // Verify interactive resolvable span citations & multi-source popover lifecycle in sidebar
  const citationUi = await page.evaluate(async (png) => {
    const html = CGQASanitize.sanitizeMessageHtml(
      `<p>Krypton 归入 Pro 档。<span class="cgqa-rich-citation"><img src="${png}" alt="">ModelBrief +1</span></p>`
    );
    const requests = [];
    const sidebar = CGQASidebar.buildSidebar({
      getAssistantLabel: () => "ChatGPT",
      async onOpenCitation(threadId, messageIndex, info) {
        requests.push({ threadId, messageIndex, info });
        return {
          ok: true,
          opened: false,
          links: [
            { href: "https://modelbrief.com/krypton", title: "ModelBrief Report", domain: "modelbrief.com" },
            { href: "https://second.example.org/krypton", title: "Second Source", domain: "second.example.org" }
          ]
        };
      }
    });
    sidebar.render({
      threadId: "cite-click-test",
      displayIndex: 1,
      quoteText: "Krypton",
      messages: [
        { role: "user", content: "来源？", status: "completed", createdAt: Date.now() - 1000 },
        { role: "assistant", content: "Krypton 归入 Pro 档。[ModelBrief +1]", contentFormat: "html", html, status: "completed", createdAt: Date.now() }
      ]
    });
    const pill = document.querySelector("span.cgqa-rich-citation");
    const before = {
      resolvable: pill.classList.contains("is-resolvable"),
      role: pill.getAttribute("role"),
      tabIndex: pill.tabIndex,
      cursor: getComputedStyle(pill).cursor
    };
    pill.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const popoverLinks = [...document.querySelectorAll(".cgqa-citation-popover-link")].map((a) => ({
      href: a.href,
      target: a.target
    }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const closedByEsc = !document.querySelector(".cgqa-citation-popover");
    sidebar.destroy();
    return { before, requests, popoverLinks, closedByEsc };
  }, png);

  assert.equal(citationUi.before.resolvable, true);
  assert.equal(citationUi.before.role, "button");
  assert.equal(citationUi.before.tabIndex, 0);
  assert.equal(citationUi.before.cursor, "pointer");
  assert.equal(citationUi.requests.length, 1);
  assert.deepEqual(citationUi.requests[0].info, { citationIndex: 0, label: "ModelBrief +1" });
  assert.deepEqual(citationUi.popoverLinks, [
    { href: "https://modelbrief.com/krypton", target: "_blank" },
    { href: "https://second.example.org/krypton", target: "_blank" }
  ]);
  assert.equal(citationUi.closedByEsc, true);
  console.log("PASS interactive span citation pill click resolution and multi-source popover lifecycle");

  // Verify portable interactive widget sanitization and sidebar decoration + click trigger
  const widgetUi = await page.evaluate(() => {
    const rawHtml = `
      <div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="QUICKSORT" onclick="alert(1)">
        <div class="cgqa-rich-widget-stage">
          <svg viewBox="0 0 420 200" role="img" aria-label="QuickSort">
            <rect x="0" y="0" width="420" height="200" fill="rgb(255, 255, 255)"></rect>
            <text x="210" y="100" font-size="14px" font-weight="600" font-family="sans-serif" fill="rgb(13, 13, 13)">Choose pivot 4</text>
          </svg>
        </div>
        <div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">Choose pivot 4</p></div>
        <div class="cgqa-rich-widget-meta"><span class="cgqa-rich-widget-summary">Input: Mixed · Trace: 0</span></div>
        <script>window.__xss = true;</script>
      </div>
      <div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="999" data-cgqa-widget-type="bad type!"><svg viewBox="0 0 10 10"><text font-weight="expression(1)" font-family="url(x)">x</text></svg></div>`;
    const clean = CGQASanitize.sanitizeMessageHtml(rawHtml);
    const opened = [];
    const sidebar = CGQASidebar.buildSidebar({
      getAssistantLabel: () => "ChatGPT",
      onOpenInteractiveWidget(threadId, messageIndex, info) {
        opened.push({ threadId, messageIndex, info });
      }
    });
    sidebar.render({
      threadId: "widget-ui-test",
      displayIndex: 1,
      quoteText: "快速排序",
      messages: [
        { role: "user", content: "演示一下", status: "completed", createdAt: Date.now() - 1000 },
        { role: "assistant", content: "[交互演示：快速排序]", contentFormat: "html", html: clean, status: "completed", createdAt: Date.now() }
      ]
    });
    const cards = [...document.querySelectorAll(".cgqa-rich-widget")];
    const first = cards[0];
    const second = cards[1];
    const btn = first?.querySelector(".cgqa-widget-open-btn");
    btn?.click();
    const res = {
      xss: Boolean(window.__xss),
      firstIndex: first?.getAttribute("data-cgqa-widget-index"),
      firstType: first?.getAttribute("data-cgqa-widget-type"),
      firstOnClick: first?.getAttribute("onclick"),
      firstBadge: first?.querySelector(".cgqa-rich-widget-badge")?.textContent || "",
      firstTextWeight: first?.querySelector("svg text")?.getAttribute("font-weight"),
      firstTextFamily: first?.querySelector("svg text")?.getAttribute("font-family"),
      secondIndex: second?.getAttribute("data-cgqa-widget-index"),
      secondType: second?.getAttribute("data-cgqa-widget-type"),
      secondTextWeight: second?.querySelector("svg text")?.getAttribute("font-weight"),
      secondTextFamily: second?.querySelector("svg text")?.getAttribute("font-family"),
      opened
    };
    sidebar.destroy();
    return res;
  });
  assert.equal(widgetUi.xss, false);
  assert.equal(widgetUi.firstIndex, "0");
  assert.equal(widgetUi.firstType, "QUICKSORT");
  assert.equal(widgetUi.firstOnClick, null);
  assert.equal(widgetUi.firstBadge, "交互演示 · 快速排序");
  assert.equal(widgetUi.firstTextWeight, "600");
  assert.equal(widgetUi.firstTextFamily, "sans-serif");
  assert.equal(widgetUi.secondIndex, null, "out-of-range widget index must be stripped");
  assert.equal(widgetUi.secondType, null, "invalid widget type must be stripped");
  assert.equal(widgetUi.secondTextWeight, null, "unsafe SVG font-weight must be stripped");
  assert.equal(widgetUi.secondTextFamily, null, "unsafe SVG font-family must be stripped");
  assert.deepEqual(widgetUi.opened, [{ threadId: "widget-ui-test", messageIndex: 1, info: { widgetIndex: 0, widgetType: "QUICKSORT" } }]);
  console.log("PASS portable interactive widget card sanitization, SVG typography allowlist, and sidebar trigger");

  // Verify declarative interactive widget controls sanitization, live controls rendering, copy exclusion,
  // offline static fallback, and surgical in-place update without replacing the range slider node.
  const widgetControlsRes = await page.evaluate(() => {
    const rawHtml = `
      <div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT">
        <div class="cgqa-rich-widget-stage">
          <svg viewBox="0 0 420 200" width="420" height="200" role="img" aria-label="BubbleSort">
            <rect x="0" y="0" width="420" height="200" fill="rgb(255, 255, 255)"></rect>
            <text x="210" y="100" font-size="14px" font-weight="600" font-family="sans-serif" fill="rgb(13, 13, 13)">Step 1</text>
          </svg>
        </div>
        <div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">Swap</p></div>
        <div class="cgqa-rich-widget-controls">
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="slider" data-cgqa-control-index="0" data-cgqa-control-label="Sorting step" data-cgqa-control-value="1" data-cgqa-control-min="1" data-cgqa-control-max="21" data-cgqa-control-step="1"><input type="range" value="99"></div>
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="radiogroup" data-cgqa-control-index="0" data-cgqa-control-label="Input">
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="0" data-cgqa-option-label="Mixed" data-cgqa-option-selected="true"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="1" data-cgqa-option-label="Sorted"></span>
          </div>
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="actions" data-cgqa-control-index="0" data-cgqa-control-label="Bubble sort actions">
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="0" data-cgqa-option-label="Shuffle"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="1" data-cgqa-option-label="Play"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="2" data-cgqa-option-label="Step"></span>
          </div>
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="evil" data-cgqa-control-index="99" data-cgqa-control-min="NaN" data-cgqa-control-step="-5"><button onclick="alert(1)">Hack</button></div>
        </div>
        <div class="cgqa-rich-widget-meta"><span class="cgqa-rich-widget-summary">Sorting step: 1</span></div>
      </div>
      <div class="plain-div" data-cgqa-control-kind="slider" data-cgqa-control-value="42">Plain</div>`;

    const clean = CGQASanitize.sanitizeMessageHtml(rawHtml);
    const idempotent = CGQASanitize.sanitizeMessageHtml(clean) === clean;
    const probe = document.createElement("div");
    probe.innerHTML = clean;
    const sanitizedCheck = {
      idempotent,
      hasRawInputOrButton: Boolean(probe.querySelector("input, button")),
      plainDivSmuggledAttr: probe.querySelector("div:last-child")?.getAttribute("data-cgqa-control-kind"),
      evilKindAttr: probe.querySelectorAll(".cgqa-rich-widget-control")[3]?.getAttribute("data-cgqa-control-kind"),
      evilMinAttr: probe.querySelectorAll(".cgqa-rich-widget-control")[3]?.getAttribute("data-cgqa-control-min"),
      evilStepAttr: probe.querySelectorAll(".cgqa-rich-widget-control")[3]?.getAttribute("data-cgqa-control-step"),
      cleanTextContainsShuffle: probe.textContent.includes("Shuffle")
    };

    // Offline sidebar (no onInteractWidget) must NOT render live controls and must keep meta summary visible
    const offlineSidebar = CGQASidebar.buildSidebar({ getAssistantLabel: () => "ChatGPT" });
    offlineSidebar.render({
      threadId: "offline-widget",
      displayIndex: 1,
      quoteText: "q",
      messages: [
        { role: "user", content: "q", status: "completed" },
        { role: "assistant", content: "Swap", contentFormat: "html", html: clean, status: "completed" }
      ]
    });
    const offlineHasLiveControls = Boolean(document.querySelector(".cgqa-widget-live-controls"));
    const offlineMetaDisplay = getComputedStyle(document.querySelector(".cgqa-rich-widget-meta")).display;
    offlineSidebar.destroy();

    // Live sidebar (with onInteractWidget) must render range, radios, action buttons and update in-place
    const actions = [];
    const liveSidebar = CGQASidebar.buildSidebar({
      getAssistantLabel: () => "ChatGPT",
      onOpenInteractiveWidget() {},
      onInteractWidget(threadId, messageIndex, widgetInfo, controlAction) {
        actions.push({ threadId, messageIndex, widgetInfo, controlAction });
      }
    });
    liveSidebar.render({
      threadId: "live-widget",
      displayIndex: 1,
      quoteText: "q",
      messages: [
        { role: "user", content: "q", status: "completed" },
        { role: "assistant", content: "Swap", contentFormat: "html", html: clean, status: "completed" }
      ]
    });

    const card = document.querySelector(".cgqa-rich-widget");
    const rangeBefore = card.querySelector(".cgqa-widget-range");
    const liveMetaDisplay = getComputedStyle(card.querySelector(".cgqa-rich-widget-meta")).display;
    card.querySelectorAll(".cgqa-widget-radio-btn")[1].click();
    card.querySelectorAll(".cgqa-widget-action-btn")[2].click();
    rangeBefore.value = "7";
    rangeBefore.dispatchEvent(new Event("change", { bubbles: true }));

    // Surgical update: update stage to Step 7, flip Play -> Pause, verify exact same range DOM node is preserved!
    const nextWidgetHtml = `
      <div class="cgqa-rich-card cgqa-rich-widget" data-cgqa-widget-index="0" data-cgqa-widget-type="BUBBLE_SORT">
        <div class="cgqa-rich-widget-stage">
          <svg viewBox="0 0 420 200" width="420" height="200" role="img" aria-label="BubbleSort">
            <rect x="0" y="0" width="420" height="200" fill="rgb(255, 255, 255)"></rect>
            <text x="210" y="100" font-size="14px" font-weight="600" font-family="sans-serif" fill="rgb(13, 13, 13)">Step 7</text>
          </svg>
        </div>
        <div class="cgqa-rich-widget-caption"><p class="cgqa-rich-text">Step 7 Caption</p></div>
        <div class="cgqa-rich-widget-controls">
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="slider" data-cgqa-control-index="0" data-cgqa-control-label="Sorting step" data-cgqa-control-value="7" data-cgqa-control-min="1" data-cgqa-control-max="21" data-cgqa-control-step="1"></div>
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="radiogroup" data-cgqa-control-index="0" data-cgqa-control-label="Input">
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="0" data-cgqa-option-label="Mixed"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="1" data-cgqa-option-label="Sorted" data-cgqa-option-selected="true"></span>
          </div>
          <div class="cgqa-rich-widget-control" data-cgqa-control-kind="actions" data-cgqa-control-index="0" data-cgqa-control-label="Bubble sort actions">
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="0" data-cgqa-option-label="Shuffle"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="1" data-cgqa-option-label="Pause" data-cgqa-option-playing="true"></span>
            <span class="cgqa-rich-widget-option" data-cgqa-option-index="2" data-cgqa-option-label="Step"></span>
          </div>
        </div>
        <div class="cgqa-rich-widget-meta"><span class="cgqa-rich-widget-summary">Sorting step: 7</span></div>
      </div>`;
    const patched = liveSidebar.updateInteractiveWidget("live-widget", 1, 0, nextWidgetHtml, { playing: true });
    const rangeAfter = card.querySelector(".cgqa-widget-range");
    const playBtnAfter = card.querySelectorAll(".cgqa-widget-action-btn")[1];
    const copiedTextCheck = (() => {
      const htmlBody = card.closest(".cgqa-message-html");
      const hiddenNodes = [...htmlBody.querySelectorAll(".cgqa-code-header, .cgqa-rich-widget-header, .cgqa-widget-live-controls")];
      hiddenNodes.forEach((n) => { n.hidden = true; });
      const text = htmlBody.innerText;
      hiddenNodes.forEach((n) => { n.hidden = false; });
      return text;
    })();
    const result = {
      sanitizedCheck,
      offlineHasLiveControls,
      offlineMetaDisplay,
      liveMetaDisplay,
      hasLiveControlsClass: card.classList.contains("has-live-controls"),
      actions,
      patched,
      sameRangeElement: rangeBefore === rangeAfter,
      rangeValueAfter: rangeAfter.value,
      numValueAfter: card.querySelector(".cgqa-widget-number-input").value,
      stageTextAfter: card.querySelector(".cgqa-rich-widget-stage svg text").textContent,
      playBtnLabel: playBtnAfter.textContent,
      playBtnPlayingClass: playBtnAfter.classList.contains("is-playing"),
      copiedHasShuffle: copiedTextCheck.includes("Shuffle")
    };
    liveSidebar.destroy();
    return result;
  });

  assert.equal(widgetControlsRes.sanitizedCheck.idempotent, true, "sanitized widget controls HTML must be idempotent");
  assert.equal(widgetControlsRes.sanitizedCheck.hasRawInputOrButton, false, "raw <input> and <button> must never survive sanitization");
  assert.equal(widgetControlsRes.sanitizedCheck.plainDivSmuggledAttr, null, "non-widget divs must not carry data-cgqa-control-* attributes");
  assert.equal(widgetControlsRes.sanitizedCheck.evilKindAttr, null, "invalid control kind must be stripped");
  assert.equal(widgetControlsRes.sanitizedCheck.evilMinAttr, null, "non-numeric min must be stripped");
  assert.equal(widgetControlsRes.sanitizedCheck.evilStepAttr, null, "non-positive step must be stripped");
  assert.equal(widgetControlsRes.sanitizedCheck.cleanTextContainsShuffle, false, "declarative controls must not leak button text into textContent");
  assert.equal(widgetControlsRes.offlineHasLiveControls, false, "offline sidebar must not mount live widget controls");
  assert.notEqual(widgetControlsRes.offlineMetaDisplay, "none", "offline sidebar must keep static summary pill visible");
  assert.equal(widgetControlsRes.liveMetaDisplay, "none", "live sidebar with controls must hide redundant static summary pill");
  assert.equal(widgetControlsRes.hasLiveControlsClass, true);
  assert.equal(widgetControlsRes.actions.length, 3);
  assert.equal(widgetControlsRes.actions[0].controlAction.kind, "radio");
  assert.equal(widgetControlsRes.actions[0].controlAction.optionLabel, "Sorted");
  assert.equal(widgetControlsRes.actions[1].controlAction.kind, "action");
  assert.equal(widgetControlsRes.actions[1].controlAction.optionLabel, "Step");
  assert.equal(widgetControlsRes.actions[2].controlAction.kind, "slider");
  assert.equal(widgetControlsRes.actions[2].controlAction.value, "7");
  assert.equal(widgetControlsRes.patched, true);
  assert.equal(widgetControlsRes.sameRangeElement, true, "updateInteractiveWidget must patch controls in-place without recreating range input");
  assert.equal(widgetControlsRes.rangeValueAfter, "7");
  assert.equal(widgetControlsRes.numValueAfter, "7");
  assert.equal(widgetControlsRes.stageTextAfter, "Step 7");
  assert.equal(widgetControlsRes.playBtnLabel, "Pause");
  assert.equal(widgetControlsRes.playBtnPlayingClass, true);
  assert.equal(widgetControlsRes.copiedHasShuffle, false, "copyable message text must exclude live widget controls");
  console.log("PASS declarative widget control sanitization, offline fallback, live controls, and surgical in-place update");
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
