// Development-only checks using an existing Playwright installation.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.CGQA_PLAYWRIGHT_MODULE || "playwright");
const project = path.resolve(__dirname, "..");

async function run() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CGQA_BROWSER_PATH ? { executablePath: process.env.CGQA_BROWSER_PATH } : {})
  });
  try {
    const page = await browser.newPage();
    await page.setContent("<base href='https://chatgpt.com/c/test'><main id='fixture'></main>");
    await page.evaluate(() => { globalThis.CGQAProviderInputBlocker = { create: () => ({ setBlocked() {} }) }; });
    for (const file of ["src/sanitize.js", "src/providers/chatgpt-dom.js"]) {
      await page.addScriptTag({ path: path.join(project, file) });
    }
    async function fixture(body) {
      await page.evaluate((body) => {
        document.querySelector("#fixture").innerHTML = `<div data-chatgpt-search-message-ids='answer'><div data-chatgpt-selection-message-id='answer'>${body}</div></div>`;
      }, body);
    }
    async function records() {
      return page.evaluate(() => ["stream", "final"].map((mode) => {
        const record = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode })[0];
        return record && { text: record.text, html: CGQASanitize.sanitizeMessageHtml(record.html) };
      }));
    }
    async function select(selector) {
      return page.evaluate((selector) => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(selector));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        const result = CGQAChatGPTDom.validateSelection(getSelection());
        return { ok: result.ok, text: result.selectedText, reason: result.reason };
      }, selector);
    }

    await fixture("<div class='markdown'><p>Introduction.</p><details open><summary id='summary'>Supporting evidence</summary><p id='detail'>Important evidence.</p></details><p>Conclusion.</p></div>");
    for (const record of await records()) {
      for (const text of ["Introduction", "Supporting evidence", "Important evidence", "Conclusion"]) assert.ok(record.text.includes(text), text);
      assert.ok(record.html.includes("<details open") && record.html.includes("<summary"));
    }
    assert.equal((await select("#summary")).ok, true, "normal summary remains selectable");
    assert.equal((await select("#detail")).ok, true, "normal details body remains selectable");

    for (const thought of ["<details open><summary class='host-label' aria-label='Thought for 8 seconds'>Thought for 8 seconds</summary><p id='thought'>Private reasoning</p></details>", "<div data-testid='reasoning'><p id='thought'>Private reasoning</p></div>"]) {
      await fixture(`<div class='markdown'><p>Preliminary answer.</p>${thought}<p>Final answer.</p></div>`);
      for (const record of await records()) {
        assert.equal(record.text.includes("Preliminary"), false);
        assert.equal(record.text.includes("Private"), false);
        assert.ok(record.text.includes("Final answer"));
      }
      assert.equal((await select("#thought")).ok, false);
    }
    console.log("PASS normal disclosure content and selection; explicit thought boundaries still exclude reasoning");

    await fixture("<div class='markdown'><p>Intro.</p><div role='button' tabindex='0'><h3>Research title</h3><p id='card'>Research abstract.</p><button>Copy</button></div><div role='toolbar'><button>Share</button></div><p role='status'>Thinking</p></div>");
    for (const record of await records()) {
      assert.ok(record.text.includes("Research title") && record.text.includes("Research abstract"));
      assert.equal(/Copy|Share|Thinking/.test(record.text), false);
      assert.ok(record.html.includes('class="cgqa-rich-card"'));
      assert.equal(/role=|tabindex=|<button/.test(record.html), false);
    }
    assert.equal((await select("#card")).ok, true);
    await fixture("<div class='markdown'><div role='button'><span>Source title</span><span>Source abstract</span></div><button><span>Copy</span><span>answer</span></button></div>");
    for (const record of await records()) {
      assert.ok(record.text.includes("Source title") && record.text.includes("Source abstract"));
      assert.equal(record.text.includes("Copy"), false);
      assert.ok(record.html.includes('class="cgqa-rich-card"'));
    }

    await fixture("<div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-intro'><p>Opening.</p></div></div><section><span id='raw'>Sibling card title.</span><div>Sibling card content.</div></section><div data-user-message-bubble>User text must stay out.</div><div role='toolbar'><button>Copy</button></div>");
    // The foreign user boundary makes this synthetic mixed unit ambiguous;
    // a separately identified assistant body must never absorb the user text.
    let mixed = await records();
    for (const record of mixed.filter(Boolean)) assert.equal(record.text.includes("User text"), false);
    await fixture("<div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-intro'><p>Opening.</p></div></div><section><span id='raw'>Sibling card title.</span><div>Sibling card content.</div></section><div role='toolbar'><button>Copy</button></div>");
    for (const record of await records()) {
      assert.ok(record.text.includes("Opening") && record.text.includes("Sibling card title") && record.text.includes("Sibling card content"));
      assert.equal(record.text.includes("Copy"), false);
    }
    assert.equal((await select("#raw")).ok, true);
    console.log("PASS interactive content cards, raw sibling regions and control/user exclusion");

    const favicon = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=";
    await fixture(`<div class='markdown'><p>Research findings. <span data-state='closed'><span data-testid='webpage-citation-pill'><a data-testid='chatgpt-citation' href='https://example.org/report' onclick='throw 1'><span><img src='${favicon}' alt='Site icon'></span><span>i10X News</span><span>+1</span></a></span></span> More findings.</p><p><a href='https://example.org/ordinary'>Ordinary link</a></p></div>`);
    const citationRecords = await records();
    for (const { text, html } of citationRecords) {
      assert.ok(text.includes("Research findings. [i10X News +1] More findings."));
      assert.equal(text.includes("Site icon"), false);
      const citation = await page.evaluate((html) => {
        const container = document.createElement("div"); container.innerHTML = html;
        const pill = container.querySelector("p a.cgqa-rich-citation");
        return { count: container.querySelectorAll(".cgqa-rich-citation").length, label: pill?.textContent, href: pill?.href,
          target: pill?.target, iconAlt: pill?.querySelector("img")?.alt, ordinary: container.querySelector("p + p a")?.href,
          stable: CGQASanitize.sanitizeMessageHtml(html) === html };
      }, html);
      assert.deepEqual(citation, { count: 1, label: "i10X News +1", href: "https://example.org/report", target: "_blank",
        iconAlt: "", ordinary: "https://example.org/ordinary", stable: true });
      assert.equal(/onclick|data-testid|cgqa-rich-card/.test(html), false);
    }
    const savedReply = await browser.newPage();
    await savedReply.context().route("https://example.org/report", (route) => route.fulfill({ body: "Research source" }));
    await savedReply.setContent(`<div class='message-html'>${citationRecords[1].html}</div>`);
    await savedReply.addStyleTag({ path: path.join(project, "src/theme.css") });
    const savedCitation = savedReply.getByRole("link", { name: "i10X News +1" });
    assert.equal(await savedCitation.evaluate((pill) => getComputedStyle(pill).display), "inline-flex");
    const [sourcePage] = await Promise.all([savedReply.waitForEvent("popup"), savedCitation.click()]);
    assert.equal(await sourcePage.locator("body").textContent(), "Research source");
    await sourcePage.close();
    await savedReply.close();
    await fixture(`<div data-markdown-text-style='assistant-message'><div data-d-component='text'>Research findings. <div role='button' data-d-component='popover-trigger' data-d-inline aria-controls='research-sources'><div data-d-component='badge'><img data-d-component='favicon' src='${favicon}'><span>Research Journal</span><span>+2</span></div></div> Follow-up text. <span data-d-component='popover-trigger'><span data-d-component='badge'>Ordinary badge</span></span></div></div>`);
    for (const { text, html } of await records()) {
      assert.ok(text.includes("[Research Journal +2] Follow-up text."));
      assert.match(html, /<span class="cgqa-rich-citation">.*Research Journal \+2<\/span>/);
      assert.equal((html.match(/cgqa-rich-citation/g) || []).length, 1, "ordinary popover badges are not citations");
    }
    await page.evaluate(() => {
      document.querySelector("#fixture").insertAdjacentHTML("beforeend", "<aside data-d-component='popover-content'><a href='https://example.org/unrelated'>Unrelated popover</a></aside><aside id='research-sources' data-d-component='popover-content'><a href='https://example.org/research'>Research source</a></aside>");
    });
    for (const { text, html } of await records()) {
      assert.match(html, /<a class="cgqa-rich-citation" href="https:\/\/example.org\/research"/);
      assert.equal(/Research source|Unrelated popover/.test(text + html), false);
    }
    await fixture("<div class='markdown'><p>Unsafe source. <a data-testid='chatgpt-citation' href='javascript:alert(1)'><img src='data:image/svg+xml,bad' alt='Icon'>Site</a></p></div>");
    for (const { html } of await records()) {
      assert.match(html, /<span class="cgqa-rich-citation">Site<\/span>/);
      assert.equal(/javascript:|<img|cgqa-rich-placeholder/.test(html), false);
    }
    console.log("PASS traditional and DIL inline citations, genuine source URLs, safe icons and closed-popup fallback");

    await fixture("<div class='markdown'><div data-d-component='box' style='background:red'><div data-d-component='title'>Routes</div><div data-d-component='row'><span>A</span><span>B</span></div><div data-d-component='grid'><p>C</p><p>D</p></div><div data-d-component='list'><div data-d-component='text'>E</div></div></div><div style='display:grid'><div>F</div><div>G</div></div><a href='/sources/example'>Source</a></div>");
    for (const record of await records()) {
      for (const name of ["card", "title", "row", "grid", "list", "text"]) assert.ok(record.html.includes(`cgqa-rich-${name}`), name);
      assert.equal(/style=|data-d-component=|class="markdown/.test(record.html), false);
      assert.ok(record.html.includes('href="https://chatgpt.com/sources/example"'));
    }

    await fixture("<div class='markdown'><img src='/images/diagram.png' alt='Architecture diagram'></div>");
    for (const record of await records()) {
      assert.equal(record.text, "[Architecture diagram]");
      assert.ok(record.html.includes('<img') && record.html.includes('src="https://chatgpt.com/images/diagram.png"'));
    }
    for (const label of ["Stop image generation", "停止生成图片", "Cancel image generation"]) {
      await fixture(`<button aria-label='${label}'>${label}</button>`);
      assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), true,
        `${label}: image generation must renew the pending-response inactivity clock`);
    }
    for (const label of ["Stop image upload", "停止上传图片", "Stop voice recording"]) {
      await fixture(`<button aria-label='${label}'>${label}</button>`);
      assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), false,
        `${label}: upload and voice controls are not assistant generation`);
    }
    for (const label of ["Creating image…", "正在生成图片"]) {
      await fixture(`<div role='status' aria-busy='true'>${label}</div>`);
      assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), true,
        "an explicit current-reply image status is generation even without a composer stop button");
      assert.deepEqual(await records(), [undefined, undefined], "image-generation status labels are not final answers");
    }
    await fixture("<p>Creating image is one option.</p><div role='status'>Uploading image</div>");
    assert.equal(await page.evaluate(() => CGQAChatGPTDom.isResponseGenerating()), false, "ordinary prose and uploads are not image generation signals");
    await page.evaluate(() => {
      document.querySelector("#fixture").innerHTML = "<div data-chatgpt-search-message-ids='unknown'><img alt='Generated image'></div>";
    });
    assert.deepEqual(await records(), [undefined, undefined], "images alone do not grant an unrecognized message assistant identity");
    await fixture("<div><button aria-label='打开生成的图片'><img alt='生成的图片'></button><button aria-label='编辑图片'>编辑</button><button aria-label='分享图片'>分享</button></div>");
    const generatedImage = await page.evaluate(async () => {
      const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 24;
      const context = canvas.getContext("2d"); context.fillStyle = "#13a879"; context.fillRect(0, 0, 32, 24);
      const url = URL.createObjectURL(await new Promise((resolve) => canvas.toBlob(resolve, "image/png")));
      const image = document.querySelector("#fixture img"); image.src = url; await image.decode();
      return {url, width:image.naturalWidth, height:image.naturalHeight};
    });
    for (const record of await records()) {
      assert.equal(record.text, "[生成的图片]", "image-only cards need readable assistant content without edit/share labels");
      const image = await page.evaluate(async (html) => {
        const node = document.createElement("div"); node.innerHTML = html;
        const image = node.querySelector("img");
        if (!image) return null;
        await image.decode();
        return {src:image.getAttribute("src"), width:image.naturalWidth, height:image.naturalHeight,
          stable:CGQASanitize.sanitizeMessageHtml(html) === html};
      }, record.html);
      assert.ok(image?.src.startsWith("data:image/png;base64,"), "temporary generated-image URLs must become a portable pixel snapshot");
      assert.equal(image.width, generatedImage.width); assert.equal(image.height, generatedImage.height);
      assert.equal(image.stable, true, "saved image snapshots survive repeated sanitization");
      assert.equal(/blob:|编辑|分享|<button/.test(record.html), false);
    }
    const nativeImageLoading = await page.evaluate(async () => {
      const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 24;
      canvas.getContext("2d").fillRect(0, 0, 32, 24);
      const url = URL.createObjectURL(await new Promise((resolve) => canvas.toBlob(resolve, "image/png")));
      document.querySelector("#fixture").innerHTML = "<div data-chatgpt-search-message-ids='native-image'><button aria-label='已生成图像 1'><img></button><button aria-label='编辑图片'>编辑</button><button aria-label='分享图片'>分享</button></div>";
      const image = document.querySelector("#fixture img"); image.src = url;
      const loading = CGQAChatGPTDom.isResponseGenerating();
      await image.decode();
      return {url, loading, finished: CGQAChatGPTDom.isResponseGenerating()};
    });
    assert.deepEqual([nativeImageLoading.loading, nativeImageLoading.finished], [true, false], "native image resource loading must finish before completion even after the stop control disappears");
    const identity = await page.evaluate(() => {
      const record = CGQAChatGPTDom.getAssistantMessageRecords()[0];
      return record && {messageId: record.messageId, responseKind: record.responseKind};
    });
    assert.deepEqual(identity, {messageId:"native-image", responseKind:"generated-image"}, "observed native image label identifies an image-only message without ordinary assistant body/selection markers");
    for (const record of await records()) {
      assert.equal(record.text, "[图片]");
      assert.ok(record.html.includes('src="data:image/png;base64,'));
      assert.equal(/blob:|编辑|分享|<button/.test(record.html), false);
    }
    await page.evaluate(() => {
      const unit = document.querySelector("#fixture > div");
      const user = document.createElement("div"); user.setAttribute("data-user-message-bubble", "");
      user.append(...unit.childNodes); unit.append(user);
    });
    assert.deepEqual(await records(), [undefined, undefined], "generated-looking images inside a native user bubble never become assistant replies");
    await page.evaluate(() => {
      document.querySelector("#fixture").innerHTML = "<div data-user-message-bubble><div data-chatgpt-search-message-ids='nested-user-image'><button aria-label='已生成图像 1'><img></button></div></div>";
    });
    assert.deepEqual(await records(), [undefined, undefined], "a nested image unit cannot escape its native user ancestor");
    await page.evaluate((urls) => urls.forEach((url) => URL.revokeObjectURL(url)), [generatedImage.url, nativeImageLoading.url]);
    console.log("PASS image generation controls and portable snapshots from image-only cards");
    // The user's probe has opaque class hashes plus semantic DIL/body markers,
    // and IMG[data-d-component='svg'] served through a data URL.
    await fixture("<div data-markdown-text-style='assistant-message' class='rZKhxa00'><div data-dil-source-message-id='answer'><div data-dil-response data-dil-message-id='answer' class='tB76Jjxb HfQrEhjN k2IWvM0x'><div data-d-component='box'><img data-d-component='svg' alt='DIL diagram'></div></div></div></div>");
    await page.evaluate(async () => {
      const image = document.querySelector("#fixture img");
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='48'><rect width='64' height='48' fill='rgb(40,80,220)'/></svg>");
      await image.decode();
    });
    for (const record of await records()) {
      assert.equal(record.text, "[DIL diagram]");
      const image = await page.evaluate(async (html) => {
        const container = document.createElement("div"); container.innerHTML = html;
        const image = container.querySelector("img");
        if (!image) return null;
        await image.decode();
        const canvas = document.createElement("canvas"); canvas.width = 64; canvas.height = 48;
        const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
        return {src:image.getAttribute("src"), width:image.naturalWidth, height:image.naturalHeight,
          pixel:[...context.getImageData(0, 0, 1, 1).data], stable:CGQASanitize.sanitizeMessageHtml(html) === html};
      }, record.html);
      assert.ok(image?.src.startsWith("data:image/png;base64,"), "loaded SVG images must become portable raster pixels before sanitization");
      assert.deepEqual([image.width, image.height, image.pixel], [64, 48, [40, 80, 220, 255]]);
      assert.equal(image.stable, true);
      assert.equal(/svg\+xml|data-d-|HfQrEhjN/.test(record.html), false, "persist pixels without host markup or embedded SVG source");
    }
    console.log("PASS observed DIL image shape with opaque classes and safe embedded SVG raster snapshots");
    await fixture("<div class='markdown'><svg viewBox='0 0 100 100'><title>Trend chart</title><path d='M0 0 L100 100' style='stroke:currentColor;fill:none;stroke-width:2'/><text x='0' y='12'>Trend</text></svg></div>");
    for (const record of await records()) {
      assert.equal(record.text, "[Trend chart]");
      assert.ok(record.html.includes('<svg') && record.html.includes('<path') && record.html.includes('viewBox='));
      assert.ok(record.html.includes('stroke="currentcolor"') && record.html.includes('fill="none"') && record.html.includes('stroke-width="2"'));
    }
    await page.addStyleTag({ content: ".fixture-chart-line { fill: none; stroke: rgb(180, 20, 30); stroke-width: 3px; }" });
    await fixture("<div class='markdown'><svg viewBox='0 0 100 100'><path class='fixture-chart-line' d='M0 0 L100 100'/></svg></div>");
    for (const record of await records()) {
      assert.ok(record.html.includes('stroke="rgb(180, 20, 30)"') && record.html.includes('fill="none"') && record.html.includes('stroke-width="3px"'));
      assert.equal(record.html.includes("fixture-chart-line"), false);
    }
    await page.addStyleTag({ content: ".fixture-foreground-line { fill: none; stroke: currentColor; }" });
    await fixture("<div class='markdown'><svg viewBox='0 0 100 100'><text x='0' y='15'>Theme foreground</text><path class='fixture-foreground-line' d='M0 20 L100 20'/><path style='fill:none;stroke:red' d='M0 40 L100 40'/></svg></div>");
    for (const record of await records()) {
      const colors = await page.evaluate((html) => {
        const panel = document.createElement("section");
        panel.className = "cgqa-root";
        panel.innerHTML = `<div class='cgqa-message-html'>${html}</div>`;
        document.body.append(panel);
        const results = [];
        for (const color of ["rgb(30, 30, 30)", "rgb(238, 238, 238)"]) {
          panel.style.color = color;
          const paths = panel.querySelectorAll("path");
          results.push({ foreground: getComputedStyle(panel).color, text: getComputedStyle(panel.querySelector("text")).fill,
            inheritedStroke: getComputedStyle(paths[0]).stroke, explicitStroke: getComputedStyle(paths[1]).stroke });
        }
        panel.remove();
        return results;
      }, record.html);
      for (const color of colors) {
        assert.equal(color.text, color.foreground, "SVG text must follow the captured reply's light/dark foreground");
        assert.equal(color.inheritedStroke, color.foreground, "inherited SVG strokes must follow the light/dark foreground");
        assert.equal(color.explicitStroke, "rgb(255, 0, 0)", "explicit chart colors must survive theme changes");
      }
    }
    await fixture("<div class='markdown'><canvas width='10' height='10' aria-label='Plot'></canvas></div>");
    await page.evaluate(() => document.querySelector("canvas").getContext("2d").fillRect(0, 0, 10, 10));
    for (const record of await records()) {
      assert.equal(record.text, "[Plot]");
      assert.ok(record.html.includes('src="data:image/png;base64,'));
    }
    await page.evaluate(() => { document.querySelector("canvas").toDataURL = () => { throw new Error("tainted"); }; });
    for (const record of await records()) {
      assert.equal(record.text, "[Plot]");
      assert.ok(record.html.includes("cgqa-rich-placeholder") && record.html.includes("无法复制图像"));
    }
    console.log("PASS portable layout, absolute URLs, pure image/SVG content and canvas capture/fallback");

    await fixture("<div class='markdown'><p>Fraction <span class='katex'><span class='katex-mathml'><math><semantics><mfrac><mn>1</mn><mn>2</mn></mfrac><annotation encoding='application/x-tex'>\\frac{1}{2}</annotation></semantics></math></span><span class='katex-html' aria-hidden='true'>duplicated visual formula</span></span></p></div>");
    const formula = await records();
    assert.equal(formula[0].text, formula[1].text);
    for (const record of formula) {
      assert.equal(record.text, "Fraction \\frac{1}{2}");
      assert.ok(record.html.includes("<math") && record.html.includes("<mfrac"));
      assert.equal(/duplicated|katex|annotation|\\frac/.test(record.html), false);
    }
    await fixture("<div class='markdown'><p><span class='katex'><span class='katex-html'>x squared</span></span></p></div>");
    for (const record of await records()) {
      assert.equal(record.text, "x squared");
      assert.ok(record.html.includes("cgqa-rich-math") && record.html.includes("x squared"));
    }
    console.log("PASS native MathML, one formula text representation and readable formula fallback");
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
