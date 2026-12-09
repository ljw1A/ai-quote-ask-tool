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
    await verifyCodeDiagramLayout(page);
    assert.deepEqual(errors, []);
    console.log("PASS safe rich HTML, namespace-correct MathML/SVG, stable sanitization, media placeholders, responsive cards, dark text inheritance, Markdown tables/links/nested lists");
  } finally {
    await browser.close();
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
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
