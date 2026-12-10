// Development-only checks using the same existing Playwright runtime as the
// other suites. DOM shapes below are controlled reproductions, not a live scrape.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");
const project = path.resolve(__dirname, "..");
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const diagram = "用户\n  |\n  ▼\nNginx（公网服务器）\n  |\n  ▼\n后端服务（localhost:3000）";
const indented = "  用户\n\n\t|\n\t▼\n    后端服务（localhost:3000）\n";
const screenshotDiagram = "公网用户\n    |\n    ▼\nhttps://example.com\n    |\n    ▼\nNginx 反向代理\n（公网服务器）\n    |\n    ▼\nSSH 反向隧道\n    |\n    ▼\n学校智算平台\nlocalhost:3000";
// Reproduce the screenshot's header/payload relationship without assuming an
// unobserved production class name. The host keeps CODE inline and preformatted.
const diagramHeader = "<div><svg aria-hidden='true'><path d='M0 0'/></svg><span>纯文本</span><button aria-label='展开代码块'><svg><path d='M0 0'/></svg></button><button aria-label='复制代码'><svg><path d='M0 0'/></svg></button></div>";
const diagramShell = (id, text, wrapped = false) => `<div id='${id}' class='opaque-renderer'>${diagramHeader}${wrapped ? "<div><div>" : ""}<code style='white-space:pre'>${escape(text)}</code>${wrapped ? "</div></div>" : ""}</div>`;

async function run() {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {}) });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setContent("<main id='fixture'></main>");
    await page.addStyleTag({ content: ".host-code {display:block;white-space:pre-wrap}.host-line{display:block}" });
    for (const file of ["src/theme.css", "src/styles.css"]) await page.addStyleTag({ path: path.join(project, file) });
    await page.evaluate(() => { globalThis.CGQAProviderInputBlocker = { create: () => ({setBlocked(){}}) }; });
    for (const file of ["src/sanitize.js", "src/sidebar.js", "src/providers/chatgpt-dom.js"]) await page.addScriptTag({ path: path.join(project, file) });
    async function fixture(body) {
      await page.evaluate((body) => {
        document.querySelector("#fixture").innerHTML = `<div data-chatgpt-search-message-ids='answer'><div data-chatgpt-selection-message-id='answer'><div class='MarkdownRoot-fixture'>${body}</div></div></div>`;
      }, body);
    }
    const rows = (text, tag = "div", cls = "") => text.split("\n").map((line) => `<${tag} class='${cls}'>${line ? escape(line) : "<br>"}</${tag}>`).join("");
    const cases = [
      ["native pre", `<pre><code class='language-text'>${escape(diagram)}</code></pre>`, diagram],
      ["native pre header", `<pre><div>纯文本<button>Copy</button></div><code>${escape(diagram)}</code></pre>`, diagram],
      ["CSS block code without pre", `<code class='host-code'>${escape(diagram)}</code>`, diagram],
      ["standalone multiline code", `<code>${escape(diagram)}</code>`, diagram],
      ["known renderer shell", `<div class='CodeBlock-fixture' data-language='text'><div>纯文本<button>Copy</button></div><code class='host-code'>${escape(diagram)}</code></div>`, diagram],
      ["DIL code block", `<div data-d-component='code-block' data-language='text'><div>纯文本<button>复制</button></div><code>${escape(diagram)}</code></div>`, diagram],
      ["generic DIL code with block evidence", `<div data-d-component='code' style='white-space:pre'>${escape(diagram)}</div>`, diagram],
      ["generic DIL code shell", `<div data-d-component='code'><div>纯文本<button>Copy</button></div><code>${escape(diagram)}</code></div>`, diagram],
      ["CodeMirror logical lines", `<div class='CodeBlock-fixture'><div>纯文本<button>Copy</button></div><div class='cm-editor'><div class='cm-gutters'>1 2 3 4 5 6 7</div><div class='cm-content'>${rows(indented, "div", "cm-line")}</div></div></div>`, indented],
      ["div line renderer", `<code class='host-code'>${rows(indented)}</code>`, indented],
      ["CSS span line renderer", `<code class='host-code'>${rows(indented, "span", "host-line")}</code>`, indented],
      ["explicit BR line renderer", `<pre><code>${diagram.split("\n").map(escape).join("<br>")}</code></pre>`, diagram],
      ["code status words and markup", `<div class='cm-editor'><div class='cm-content'><div class='cm-line'>Thinking</div><div class='cm-line'>&lt;script&gt;literal code&lt;/script&gt;</div></div></div>`, "Thinking\n<script>literal code</script>"],
      ["unrecognized shell with code toolbar", diagramShell("diagram", screenshotDiagram), screenshotDiagram],
      ["unrecognized shell with wrapped payload", diagramShell("diagram", indented, true), indented]
    ];
    for (const [name, body, expected] of cases) {
      await fixture(body);
      const results = await page.evaluate(() => ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, {mode})[0];
        const html = CGQASanitize.sanitizeMessageHtml(record?.html || "");
        const node = document.createElement("div"); node.innerHTML = html;
        return {text:record?.text, code:node.querySelector("pre > code")?.textContent, count:node.querySelectorAll("pre").length,
          scripts:node.querySelectorAll("script").length, html, stable:CGQASanitize.sanitizeMessageHtml(html) === html};
      }));
      for (const result of results) {
        assert.equal(result.code, expected, `${name}: preserve logical lines, indentation, tabs and empty lines`);
        assert.equal(result.text, expected, `${name}: text and HTML use the same code payload`);
        assert.equal(result.count, 1, name);
        assert.equal(result.scripts, 0, name);
        assert.equal(result.stable, true, `${name}: normalized code must survive repeated sanitization`);
        assert.equal(/纯文本|Copy|复制|cm-gutter/.test(result.html), false, `${name}: exclude code shell controls/labels`);
      }
    }
    console.log("PASS block-code normalization: native, CSS-only, DIL, CodeMirror, div/span/BR lines and exact whitespace");

    const headerLanguageCases = [
      ["native pre python header", "<pre><div><span>python</span><button>复制代码</button></div><code>print(1)</code></pre>", "language-python"],
      ["native pre split language + sticky copy header", "<pre><div class='contain-inline-size'><div>python</div><div class='sticky'><button aria-label='复制'>复制代码</button><button aria-label='编辑'>编辑</button></div><div><code class='!whitespace-pre'>print(1)</code></div></div></pre>", "language-python"],
      ["native pre split rust header", "<pre><div><div><span>rust</span></div><div class='sticky'><button>Copy code</button></div><div><code>fn main() {}</code></div></div></pre>", "language-rust"],
      ["opaque shell split yaml header", "<div class='opaque-renderer'><div>yaml</div><div class='sticky'><button aria-label='复制代码'>复制代码</button></div><div><code style='white-space:pre'>a: 1\nb: 2</code></div></div>", "language-yaml"],
      ["native pre plaintext Chinese header", "<pre><div><span>纯文本</span><button>复制代码</button></div><code>plain line</code></pre>", "language-text"],
      ["CodeMirror C++ header", "<div class='CodeBlock-fixture'><div><span>C++</span><button>Copy code</button></div><div class='cm-editor'><div class='cm-content'><div class='cm-line'>int main() {}</div></div></div></div>", "language-cpp"],
      ["opaque shell TypeScript header", "<div class='opaque-renderer'><div><svg aria-hidden='true'><path d='M0 0'/></svg><span>TypeScript</span><button aria-label='复制代码'>复制代码</button></div><code style='white-space:pre'>const x: number = 1;</code></div>", "language-typescript"],
      ["Shell Script alias header", "<pre><div><span>Shell Script</span><button>Copy code</button></div><code>echo hi</code></pre>", "language-shell"],
      ["Objective-C++ alias header", "<pre><div><span>Objective-C++</span><button>Copy code</button></div><code>id x;</code></pre>", "language-objective-cpp"],
      ["Dockerfile header", "<pre><div><span>Dockerfile</span><button>Copy code</button></div><code>FROM node</code></pre>", "language-dockerfile"],
      ["class language-c++ normalization", "<pre><code class='language-c++'>int x = 1;</code></pre>", "language-cpp"],
      ["class language-c# normalization", "<pre><code class='language-c#'>var x = 1;</code></pre>", "language-csharp"],
      ["class language-Python case normalization", "<pre><code class='language-Python'>print(1)</code></pre>", "language-python"],
      ["bogus multi-word UI label rejected", "<pre><div><span>Wrap lines</span><button>Copy code</button></div><code>echo hi</code></pre>", ""],
      ["bogus Ask ChatGPT label rejected", "<div class='CodeBlock-fixture'><div><span>Ask ChatGPT</span><button>Copy</button></div><code>echo hi</code></div>", ""],
      ["header with copy button only", "<pre><div><button>Copy code</button></div><code>echo hi</code></pre>", ""]
    ];
    for (const [name, body, expectedClass] of headerLanguageCases) {
      await fixture(body);
      const results = await page.evaluate(() => ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode })[0];
        const html = CGQASanitize.sanitizeMessageHtml(record?.html || "");
        const node = document.createElement("div");
        node.innerHTML = html;
        return {
          codeClass: node.querySelector("pre > code")?.className || "",
          html,
          stable: CGQASanitize.sanitizeMessageHtml(html) === html
        };
      }));
      for (const result of results) {
        assert.equal(result.codeClass, expectedClass, `${name}: expected ${expectedClass || "(none)"}, got ${result.codeClass}`);
        assert.equal(result.stable, true, `${name}: extracted language must survive repeated sanitization`);
        assert.equal(/纯文本|Copy|复制/.test(result.html), false, `${name}: header controls must not leak into sanitized HTML`);
      }
    }
    await fixture("<div class='opaque-renderer'><div>Keep this note.</div><div class='sticky'><button aria-label='复制代码'>复制代码</button></div><div><code style='white-space:pre'>a: 1</code></div></div>");
    const keptNote = await page.evaluate(() => CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0]?.html || "");
    assert.ok(keptNote.includes("Keep this note."), "non-language prose sibling before sticky copy bar must not be swallowed");
    console.log("PASS code-block header language extraction: split headers, python, rust, yaml, C++, C#, TypeScript, Objective-C++, Shell Script, plaintext and control/UI-phrase exclusion");

    await fixture("<div data-d-component='code'><div>纯文本<button>Copy</button></div><code id='generic-code'>one line</code></div>");
    assert.equal(await page.evaluate(() => {
      const range=document.createRange(); range.selectNodeContents(document.querySelector("#generic-code"));
      getSelection().removeAllRanges(); getSelection().addRange(range);
      return CGQAChatGPTDom.validateSelection(getSelection()).complex;
    }), true, "block classification also follows a generic DIL shell from its child code");

    await fixture("<p>访问 <code id='inline' data-d-component='code'>localhost:3000</code>，或 <code>foo\nbar</code>。</p><div>普通正文\n下一行</div><div>Use <code>foo\nbar</code> in this paragraph.</div><p>Use <code>foo<br>bar</code> in this paragraph.</p>");
    const inline = await page.evaluate(() => {
      const record = CGQAChatGPTDom.getAssistantMessageRecords()[0];
      const node = document.createElement("div"); node.innerHTML = record.html;
      return {pre:node.querySelectorAll("pre").length, codes:node.querySelectorAll("code").length};
    });
    assert.deepEqual(inline, {pre:0,codes:4}, "inline code and ordinary multiline text must not become blocks");

    await fixture("<div style='white-space:pre-wrap'>Use <code id='inherited-inline'>foo\nbar</code> in this paragraph.<button aria-label='复制代码'>复制</button></div>");
    const inheritedInline = await page.evaluate(() => {
      const captures = ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, {mode})[0];
        const node = document.createElement("div"); node.innerHTML = record.html;
        return {pre:node.querySelectorAll("pre").length, codes:[...node.querySelectorAll("code")].map((code) => code.textContent),
          text:record.text, controls:node.querySelectorAll("button").length};
      });
      const range = document.createRange(); range.selectNodeContents(document.querySelector("#inherited-inline"));
      getSelection().removeAllRanges(); getSelection().addRange(range);
      return {captures, complex:CGQAChatGPTDom.validateSelection(getSelection()).complex};
    });
    for (const capture of inheritedInline.captures) {
      assert.equal(capture.pre, 0, "inherited pre-wrap and a nearby copy button must not turn mixed prose into a code block");
      assert.deepEqual(capture.codes, ["foo\nbar"]);
      assert.equal(capture.text, "Use foo\nbar in this paragraph.", "mixed prose must survive capture");
      assert.equal(capture.controls, 0);
    }
    assert.equal(inheritedInline.complex, false, "inherited whitespace must retain inline quote behavior");

    for (const [name, header, selector] of [
      ["paragraph", "<p>Keep this explanation.</p>", "p"],
      ["heading", "<h3>Keep this title.</h3>", "h3"],
      ["link", "<a href='https://example.com/source'>Keep this source.</a>", "a"]
    ]) {
      // The code itself is a standalone block; its neighboring semantic content
      // must not become disposable toolbar chrome just because it has Copy.
      await fixture(`<div class='opaque-renderer'><div>${header}<button aria-label='Copy code'>Copy</button></div><div><code style='white-space:pre'>${escape(indented)}</code></div></div>`);
      const captures = await page.evaluate((selector) => ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, {mode})[0];
        const html = CGQASanitize.sanitizeMessageHtml(record.html);
        const node = document.createElement("div"); node.innerHTML = html;
        return {retained:node.querySelector(selector)?.textContent, codes:[...node.querySelectorAll("pre > code")].map((code) => code.textContent),
          text:record.text, stable:CGQASanitize.sanitizeMessageHtml(html) === html, controls:node.querySelectorAll("button").length};
      }), selector);
      const expectedHeader = name === "paragraph" ? "Keep this explanation." : name === "heading" ? "Keep this title." : "Keep this source.";
      for (const capture of captures) {
        assert.equal(capture.retained, expectedHeader, `${name}: semantic header content must survive shell inference`);
        assert.ok(capture.text.includes(expectedHeader), `${name}: semantic header content must survive text capture`);
        assert.deepEqual(capture.codes, [indented], `${name}: neighboring code must retain its own block`);
        assert.equal(capture.stable, true);
        assert.equal(capture.controls, 0);
      }
    }
    console.log("PASS unnamed code shells retain neighboring semantic content and preserve mixed-prose inline code");

    await fixture("<div class='CodeBlock-group'><div class='cm-editor'><div class='cm-content'><div class='cm-line'>FIRST</div></div></div><div class='cm-editor'><div class='cm-content'><div class='cm-line'>SECOND</div></div></div></div>");
    assert.deepEqual(await page.evaluate(() => {
      const node = document.createElement("div"); node.innerHTML = CGQAChatGPTDom.getAssistantMessageRecords()[0].html;
      return [...node.querySelectorAll("pre code")].map((code) => code.textContent);
    }), ["FIRST", "SECOND"], "a shared renderer shell must not merge independent editors or drop the second one");
    await page.evaluate(() => document.querySelector("#fixture").insertAdjacentHTML("afterbegin", "<div data-chatgpt-search-message-ids='user'><div data-user-message-bubble>CGQA_PROMPT:test My question</div></div>"));
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.getAllTurnRecords().find((record) => record.role === "user").text), "CGQA_PROMPT:test My question", "snapshot normalization must preserve user text for prompt matching");

    await fixture(`<section><p>Intro.</p><div class='CodeBlock-one'><div>纯文本<button>Copy</button></div><code id='first' class='host-code'>${escape(diagram)}</code></div><p>Between.</p><div class='CodeBlock-two'><code id='second' class='host-code'>second\n  block</code></div><p>Conclusion.</p></section>`);
    for (const [selector, index] of [["#first",1],["#second",2]]) {
      const marked = await page.evaluate(({selector,index}) => {
        const node = document.querySelector(selector), range = document.createRange();
        range.selectNodeContents(node); getSelection().removeAllRanges(); getSelection().addRange(range);
        const selected = CGQAChatGPTDom.validateSelection(getSelection());
        if (!selected.ok) return {ok:false,reason:selected.reason};
        const thread = {threadId:`code-${index}`,quoteId:`quote-${index}`,displayIndex:index,quoteText:selected.exactText,
          sourceMessageId:selected.sourceMessageId,sourceTurnId:CGQAChatGPTDom.getTurnId(selected.turn),
          anchor:{startOffset:selected.startOffset,endOffset:selected.endOffset,exactText:selected.exactText,
            prefixText:selected.prefixText,suffixText:selected.suffixText,markdownIndex:selected.markdownIndex},messages:[]};
        window.fixtureThreads = [...(window.fixtureThreads || []), thread];
        const rendered = CGQAChatGPTDom.renderDraftThreadMark(thread, selected.markdown, selected.range);
        return {ok:true,complex:selected.complex,rendered};
      }, {selector,index});
      assert.equal(marked.ok, true, JSON.stringify(marked));
      assert.equal(marked.complex, true, "recognized block code must use conservative block references");
      assert.equal(marked.rendered, true);
    }
    const locations = await page.evaluate(() => ({
      first:document.querySelector(".CodeBlock-one").previousElementSibling?.classList.contains("cgqa-block-reference-bar"),
      second:document.querySelector(".CodeBlock-two").previousElementSibling?.classList.contains("cgqa-block-reference-bar"),
      inlineMarks:document.querySelectorAll("code .cgqa-quote-mark").length,
      blocks:CGQAChatGPTDom.getAssistantMessageRecords()[0].html.match(/<pre>/g)?.length
    }));
    assert.deepEqual(locations, {first:true,second:true,inlineMarks:0,blocks:2}, "each reference stays next to its own code block");
    await page.evaluate(() => {
      CGQAChatGPTDom.clearRenderedMarks();
      fixtureThreads.forEach((thread) => CGQAChatGPTDom.renderThreadMark(thread));
    });
    assert.equal(await page.locator(".cgqa-block-reference-bar").count(), 2, "anchors restore using original DOM offsets");

    await fixture(`<section><p>Before diagrams.</p><div class='opaque-group'>${diagramShell("opaque-first", screenshotDiagram)}${diagramShell("opaque-second", indented, true)}</div><p>After diagrams.</p></section>`);
    async function verifyOpaqueCaptures(stage) {
      const captures = await page.evaluate(() => ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, {mode})[0];
        const html = CGQASanitize.sanitizeMessageHtml(record.html);
        const node = document.createElement("div"); node.innerHTML = html;
        return {codes:[...node.querySelectorAll("pre > code")].map((code) => code.textContent),
          paragraphs:[...node.querySelectorAll("p")].map((paragraph) => paragraph.textContent), text:record.text,
          stable:CGQASanitize.sanitizeMessageHtml(html) === html, chrome:/纯文本|复制|Copy/.test(html),
          controls:node.querySelectorAll("button, svg, .cgqa-block-reference-bar, .cgqa-quote-mark").length};
      }));
      for (const capture of captures) {
        assert.deepEqual(capture.codes, [screenshotDiagram, indented], `${stage}: adjacent unnamed shells must remain separate code blocks`);
        assert.deepEqual(capture.paragraphs, ["Before diagrams.", "After diagrams."], `${stage}: shell inference must preserve surrounding prose`);
        assert.ok(capture.text.startsWith("Before diagrams.") && capture.text.endsWith("After diagrams."), `${stage}: preserve prose in text capture`);
        assert.equal(capture.stable, true, `${stage}: code whitespace must survive repeated sanitization`);
        assert.equal(capture.chrome, false, `${stage}: exclude toolbar labels and injected references`);
        assert.equal(capture.controls, 0, `${stage}: exclude controls and toolbar icons`);
      }
    }
    await verifyOpaqueCaptures("unmarked");
    for (const [id, index] of [["opaque-first",1],["opaque-second",2]]) {
      const result = await page.evaluate(({id,index}) => {
        const range = document.createRange(); range.selectNodeContents(document.querySelector(`#${id} code`));
        getSelection().removeAllRanges(); getSelection().addRange(range);
        const selected = CGQAChatGPTDom.validateSelection(getSelection());
        if (!selected.ok) return {ok:false,reason:selected.reason};
        const thread = {threadId:`opaque-${index}`,quoteId:`opaque-quote-${index}`,displayIndex:index,quoteText:selected.exactText,
          sourceMessageId:selected.sourceMessageId,sourceTurnId:CGQAChatGPTDom.getTurnId(selected.turn),
          anchor:{startOffset:selected.startOffset,endOffset:selected.endOffset,exactText:selected.exactText,
            prefixText:selected.prefixText,suffixText:selected.suffixText,markdownIndex:selected.markdownIndex},messages:[]};
        window.opaqueThreads = [...(window.opaqueThreads || []), thread];
        return {ok:true,complex:selected.complex,rendered:CGQAChatGPTDom.renderDraftThreadMark(thread, selected.markdown, selected.range),
          referenceBeforeShell:document.getElementById(id).previousElementSibling?.classList.contains("cgqa-block-reference-bar")};
      }, {id,index});
      assert.deepEqual(result, {ok:true,complex:true,rendered:true,referenceBeforeShell:true}, `${id}: draft reference must use its own unnamed shell`);
    }
    await verifyOpaqueCaptures("draft references");
    const restored = await page.evaluate(() => {
      CGQAChatGPTDom.clearRenderedMarks();
      opaqueThreads.forEach((thread) => CGQAChatGPTDom.renderThreadMark(thread));
      return {count:document.querySelectorAll(".cgqa-block-reference-bar").length,
        positions:["opaque-first", "opaque-second"].map((id) => document.getElementById(id).previousElementSibling?.classList.contains("cgqa-block-reference-bar")),
        inlineMarks:document.querySelectorAll("code .cgqa-quote-mark").length};
    });
    assert.deepEqual(restored, {count:2,positions:[true,true],inlineMarks:0}, "restoration must retain a separate reference before each unnamed shell");
    await verifyOpaqueCaptures("restored references");
    console.log("PASS unnamed shell stream/final capture, repeated sanitization, separate draft references and anchor restoration");
    assert.deepEqual(errors, []);
    console.log("PASS inline-code boundary, separate code references, capture after marking and anchor restoration");
  } finally { await browser.close(); }
}
run().catch((error) => { console.error(error); process.exitCode=1; });
