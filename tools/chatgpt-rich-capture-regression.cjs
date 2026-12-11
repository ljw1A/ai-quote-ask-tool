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
    // Modern DIL/React inline citation pill without data-testid or data-d-component=badge/favicon,
    // including nested box/role=button wrappers and flex-row div inside <p>, both visible and hidden.
    for (const hiddenTurn of [false, true]) {
      await page.evaluate(async ({ favicon, hiddenTurn }) => {
        const fixtureRoot = document.querySelector("#fixture");
        fixtureRoot.innerHTML = `<div data-chatgpt-search-message-ids='answer' class='${hiddenTurn ? "cgqa-main-turn-hidden" : ""}' style='${hiddenTurn ? "display:none" : ""}'><div data-chatgpt-selection-message-id='answer'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-opaque'><p id='modern-cite-p'>12 月 6 日，又有媒体对相关代码进行了调查。</p><div class='TextBase-opaque' id='modern-cite-div'>另一项公开调查也给出了线索。</div><p id='multi-cite-p'>多家媒体印证：<span id='shared-group'></span></p><p id='edge-cite-p'>单条与无图计数：<button id='aria-icon-btn' aria-haspopup='dialog'><img aria-hidden='true' src='${favicon}' width='16' height='16'><span>Reuters</span></button> <button id='count-only-btn'><svg viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg><span>The Verge</span><span>+2</span></button> <a id='large-banner-link' href='https://example.org/banner'><img src='${favicon}' width='240' height='160' alt='Banner'>Banner</a> <span data-d-component='box' id='plain-inline-box'><em>保留内联强调</em></span></p><button aria-label='参考来源'><img src='${favicon}' width='16' height='16'><span>参考来源</span></button></div></div></div></div>`;
        const p = document.getElementById("modern-cite-p");
        const outer = document.createElement("span"); outer.setAttribute("data-d-component", "box");
        const inner = document.createElement("span"); inner.setAttribute("role", "button"); inner.setAttribute("tabindex", "0");
        const row = document.createElement("div"); row.style.display = "flex"; row.style.flexDirection = "row";
        const img = document.createElement("img"); img.src = favicon; img.alt = "i10X News";
        await img.decode();
        const s1 = document.createElement("span"); s1.textContent = "i10X News";
        const s2 = document.createElement("span"); s2.textContent = "+1";
        row.append(img, s1, s2); inner.append(row); outer.append(inner); p.append(outer);
        const plainDiv = document.getElementById("modern-cite-div");
        const divBtn = document.createElement("span"); divBtn.setAttribute("role", "button");
        divBtn.innerHTML = `<div style="display:flex;flex-direction:row"><img src="https://t2.gstatic.com/faviconV2?url=https://i10x.ai&size=32"><span>i10X News</span><span>+1</span></div>`;
        plainDiv.append(divBtn);
        const shared = document.getElementById("shared-group");
        shared.innerHTML = `<span role="button"><img src="${favicon}" width="16" height="16"><span>First Source</span><span>+1</span></span><span role="button"><img src="${favicon}" width="16" height="16"><span>Second Source</span></span>`;
      }, { favicon, hiddenTurn });
      for (const { text, html } of await records()) {
        const parsed = await page.evaluate((html) => {
          const box = document.createElement("div"); box.innerHTML = html;
          const citations = [...box.querySelectorAll(".cgqa-rich-citation")].map((node) => ({
            tag: node.tagName.toLowerCase(),
            text: node.textContent,
            hasImg: Boolean(node.querySelector("img")),
            inP: Boolean(node.closest("p"))
          }));
          return {
            citations,
            cards: box.querySelectorAll(".cgqa-rich-card").length,
            rows: box.querySelectorAll(".cgqa-rich-row").length,
            bannerLink: box.querySelector("a[href='https://example.org/banner']")?.className || "",
            inlineEmInP: Boolean(box.querySelector("p em")),
            hasSourcesButtonText: box.textContent.includes("参考来源"),
            stable: CGQASanitize.sanitizeMessageHtml(html) === html
          };
        }, html);
        assert.ok(text.includes("又有媒体对相关代码进行了调查。[i10X News +1]"), `hidden=${hiddenTurn}`);
        assert.equal(parsed.cards, 0, `hidden=${hiddenTurn}: inline citations and Sources drawer button must not produce cgqa-rich-card`);
        assert.equal(parsed.rows, 0, `hidden=${hiddenTurn}: citation flex-row div must not leak outside <p>`);
        assert.equal(parsed.citations.length, 6, `hidden=${hiddenTurn}: expected 6 distinct citations, got ${JSON.stringify(parsed.citations)}`);
        assert.deepEqual(parsed.citations.map((item) => item.text), [
          "i10X News +1", "i10X News +1", "First Source +1", "Second Source", "Reuters", "The Verge +2"
        ]);
        assert.equal(parsed.citations[0].inP, true, "modern nested citation must stay inline inside <p>");
        assert.equal(parsed.citations[0].hasImg, true);
        assert.equal(parsed.citations[4].hasImg, true, "aria-hidden citation favicon must survive normalization");
        assert.equal(parsed.bannerLink, "", "large-image links must not become citation pills");
        assert.equal(parsed.inlineEmInP, true, "ordinary inline box inside <p> keeps its inline content inside <p>");
        assert.equal(parsed.hasSourcesButtonText, false, "standalone Sources drawer button must be excluded");
        assert.equal(parsed.stable, true);
      }
    }
    // Adversarial modern citation edge cases: hidden w-full favicons, quote-mark-wrapped citations,
    // two sibling badges, plain div opaque pills, single-source SVG globe pills, single text node "+N",
    // plus strict exclusion of ordinary inline icon spans/links, aria-hidden citations and action bars.
    await page.evaluate(async (favicon) => {
      const fixtureRoot = document.querySelector("#fixture");
      fixtureRoot.innerHTML = `<div data-chatgpt-search-message-ids='adv' class='cgqa-main-turn-hidden' style='display:none'><div data-chatgpt-selection-message-id='adv'><div data-markdown-text-style='assistant-message'><div class='MarkdownRoot-adv'><p id='adv-p1'>隐藏容器百分比图标：</p><p id='adv-p2'>已划选引用：</p><p id='adv-p3'>普通图标<span><img src='${favicon}' width='16' height='16' alt='ok'> 已完成</span>与普通链接<a id='ordinary-icon-link' href='https://github.com/org/repo'><img src='${favicon}' width='16' height='16' alt='gh'> GitHub</a>，以及隐藏假引用<span aria-hidden='true' role='button'><img src='${favicon}' width='16' height='16'><span>Ghost Source</span><span>+1</span></span>。</p><p id='adv-p4'>双徽章：<span data-d-component='popover-trigger'><span data-d-component='badge'><img data-d-component='favicon' src='${favicon}' width='16' height='16'>Dual News</span><span data-d-component='badge'>+2</span></span>；单文本计数：<button aria-haspopup='dialog'><svg width='14' height='14' viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg><span>Single Text +3</span></button>；无图单来源：<a href='https://i10x.ai/story?utm_source=chatgpt.com' style='display:inline-flex;border-radius:9999px'><svg width='14' height='14' viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg><span>UTM Source</span></a> <span data-d-component='popover-trigger' aria-haspopup='dialog'><svg width='14' height='14' viewBox='0 0 16 16'><circle cx='8' cy='8' r='6'/></svg><span>Globe Source</span></span></p><div class='TextBase-adv'>纯容器丸状引用：<span class='OpaquePill' style='display:inline-flex;border-radius:9999px;background:#f3f3f3'><img src='${favicon}' width='14' height='14'><span>Opaque Pill</span><span>+1</span></span></div></div></div><div aria-label='回复操作'><button><img src='${favicon}' width='16' height='16'><span>Action Leak</span><span>+4</span></button></div></div></div>`;
      const p1 = document.getElementById("adv-p1");
      const o1 = document.createElement("span"); o1.setAttribute("data-d-component", "box");
      const i1 = document.createElement("span"); i1.setAttribute("role", "button");
      const r1 = document.createElement("div"); r1.style.display = "flex"; r1.style.flexDirection = "row";
      const wrap = document.createElement("span"); wrap.style.cssText = "display:inline-block;width:14px;height:14px";
      const img1 = document.createElement("img"); img1.src = favicon; img1.style.cssText = "width:100%;height:100%"; img1.alt = "Hidden Full";
      await img1.decode();
      wrap.append(img1);
      r1.append(wrap, Object.assign(document.createElement("span"), { textContent: "Hidden Full" }), Object.assign(document.createElement("span"), { textContent: "+1" }));
      i1.append(r1); o1.append(i1); p1.append(o1);

      const p2 = document.getElementById("adv-p2");
      const mark = document.createElement("span"); mark.className = "cgqa-quote-mark";
      const o2 = document.createElement("span"); o2.setAttribute("data-d-component", "box");
      const i2 = document.createElement("span"); i2.setAttribute("role", "button");
      const r2 = document.createElement("div"); r2.style.display = "flex"; r2.style.flexDirection = "row";
      const img2 = document.createElement("img"); img2.src = favicon; img2.width = 16; img2.height = 16; img2.alt = "Marked Cite";
      await img2.decode();
      r2.append(img2, Object.assign(document.createElement("span"), { textContent: "Marked Cite" }), Object.assign(document.createElement("span"), { textContent: "+1" }));
      i2.append(r2); o2.append(i2); mark.append(o2); p2.append(mark);
    }, favicon);
    for (const { text, html } of await records()) {
      const adv = await page.evaluate((html) => {
        const box = document.createElement("div"); box.innerHTML = html;
        return {
          citations: [...box.querySelectorAll(".cgqa-rich-citation")].map((node) => ({
            tag: node.tagName.toLowerCase(),
            text: node.textContent,
            href: node.getAttribute("href") || "",
            hasImg: Boolean(node.querySelector("img"))
          })),
          ordinaryLinkClass: box.querySelector("a[href='https://github.com/org/repo']")?.className || "",
          hasGhost: box.textContent.includes("Ghost Source"),
          hasActionLeak: box.textContent.includes("Action Leak"),
          stable: CGQASanitize.sanitizeMessageHtml(html) === html
        };
      }, html);
      assert.deepEqual(adv.citations.map((item) => item.text), [
        "Hidden Full +1", "Marked Cite +1", "Dual News +2", "Single Text +3", "UTM Source", "Globe Source", "Opaque Pill +1"
      ], JSON.stringify(adv));
      assert.equal(adv.citations[0].hasImg, true, "hidden w-full favicon inside 14px wrapper must normalize");
      assert.equal(adv.citations[1].hasImg, true, "quote-mark-wrapped citation must survive unwrapping");
      assert.equal(adv.citations[4].tag, "a", "utm_source=chatgpt.com SVG citation stays clickable");
      assert.equal(adv.ordinaryLinkClass, "", "ordinary inline icon link must not become a citation pill");
      assert.equal(adv.hasGhost, false, "aria-hidden citation must not leak");
      assert.equal(adv.hasActionLeak, false, "action-bar button must not leak as citation");
      assert.equal(text.includes("[已完成]") || text.includes("[GitHub]"), false, text);
      assert.equal(adv.stable, true);
    }

    // Hidden-turn CSS unit variants (em, Tailwind v4 calc(...) & infinity radius, deep 4-level icon
    // wrappers, 192x192 / 256x256 HD square icons), DIL sibling-<span> prose, stacked 2~3 favicons
    // without bare image leakage, plus negative controls for 512px/banner images & flex-column cards.
    await page.evaluate(async () => {
      const makePng = (width, height, color) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, width, height);
        return canvas.toDataURL("image/png");
      };
      const icon16 = makePng(16, 16, "#10b981");
      const icon192 = makePng(192, 192, "#3b82f6");
      const icon256 = makePng(256, 256, "#f59e0b");
      const photo512 = makePng(512, 512, "#ef4444");
      const banner240 = makePng(240, 160, "#8b5cf6");

      const fixtureRoot = document.querySelector("#fixture");
      fixtureRoot.innerHTML = `<div data-chatgpt-search-message-ids='hidden-variants' class='cgqa-main-turn-hidden' style='display:none'>
        <div data-chatgpt-selection-message-id='hidden-variants'>
          <div data-markdown-text-style='assistant-message'>
            <div class='MarkdownRoot-hidden-variants'>
              <p id='calc-em-p'>隐藏回合 CSS 单位变体：
                <span class='tw4-pill' style='display:inline-flex;border-radius:calc(infinity * 1px)'>
                  <span style='display:inline-flex;width:calc(0.25rem * 3.5);height:calc(0.25rem * 3.5)'>
                    <span><span><img id='img-deep-calc' src='${photo512}' style='width:100%;height:100%' alt='Deep Calc'></span></span>
                  </span>
                  <span>Calc Deep News</span><span>+1</span>
                </span>
                <span class='em-pill' style='display:inline-flex;font-size:14px;border-radius:1em'>
                  <span style='display:inline-block;width:1em;height:1em'><img id='img-em' src='${photo512}' style='width:100%;height:100%' alt='Em Icon'></span>
                  <span>Em Unit Daily</span>
                </span>
              </p>
              <p id='hd-icon-p'>高清站点图标与大图排除：
                <span role='button'><img id='img-192' src='${icon192}' alt='HD 192'><span>HD192 News</span><span>+1</span></span>
                <span role='button'><img id='img-256' src='${icon256}' alt='HD 256'><span>HD256 Press</span></span>
                <a id='large-512-link' href='https://example.org/photo'><img id='img-512' src='${photo512}' alt='Large Photo'>Large Photo</a>
                <span role='button' id='banner-card-btn'><img id='img-banner' src='${banner240}' alt='Banner Card'><span>Banner Card</span></span>
              </p>
              <div class='TextBase-dil' id='dil-span-prose'>
                <span>12 月 6 日，又有媒体对相关代码进行了调查。</span>
                <span data-d-component='box'>
                  <span role='button'>
                    <div style='display:flex;flex-direction:row'>
                      <span style='display:inline-flex;height:calc(4 * 0.25rem)'>
                        <img id='img-stack-1' src='${icon16}' style='height:100%' alt='S1'>
                        <img id='img-stack-2' src='${icon192}' style='height:100%' alt='S2'>
                        <img id='img-stack-3' src='${icon256}' style='height:100%' alt='S3'>
                      </span>
                      <span>i10X News</span><span>+2</span>
                    </div>
                  </span>
                </span>
              </div>
              <p id='sibling-icon-p'>分离图标叠放：
                <span class='citation-outer-wrap'>
                  <span class='icon-stack' style='display:inline-flex;height:16px'>
                    <img id='img-sib-1' src='${icon16}' width='14' height='14' alt='A'>
                    <img id='img-sib-2' src='${icon192}' width='14' height='14' alt='B'>
                  </span>
                  <button type='button'><span>Sibling Stack</span><span>+1</span></button>
                </span>
              </p>
              <div id='flex-col-card' style='display:flex;flex-direction:column'>
                <span>Card Heading</span>
                <button type='button'><img id='img-card-btn' src='${icon16}' width='14' height='14' alt='Card'><span>Open Card</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
      await Promise.all([...fixtureRoot.querySelectorAll("img")].map((img) => img.decode()));
    });
    for (const { text, html } of await records()) {
      const variants = await page.evaluate((html) => {
        const box = document.createElement("div");
        box.innerHTML = html;
        const citations = [...box.querySelectorAll(".cgqa-rich-citation")].map((node) => ({
          text: node.textContent,
          imgCount: node.querySelectorAll("img").length
        }));
        const leakedSmallImgs = [...box.querySelectorAll("img")].filter((img) => {
          return !img.closest(".cgqa-rich-citation") && !["Large Photo", "Banner Card", "Card"].includes(img.getAttribute("alt"));
        }).length;
        const cardBtnImgInCard = Boolean(box.querySelector(".cgqa-rich-card img[alt='Card']"));
        return {
          citations,
          leakedSmallImgs,
          cardBtnImgInCard,
          largePhotoLinkClass: box.querySelector("a[href='https://example.org/photo']")?.className || "",
          stable: CGQASanitize.sanitizeMessageHtml(html) === html
        };
      }, html);
      assert.deepEqual(variants.citations, [
        { text: "Calc Deep News +1", imgCount: 1 },
        { text: "Em Unit Daily", imgCount: 1 },
        { text: "HD192 News +1", imgCount: 1 },
        { text: "HD256 Press", imgCount: 1 },
        { text: "i10X News +2", imgCount: 3 },
        { text: "Sibling Stack +1", imgCount: 2 }
      ], `hidden-turn variants failed: ${JSON.stringify(variants)}`);
      assert.equal(variants.leakedSmallImgs, 0, "multi-icon citation must not leak bare favicon images");
      assert.equal(variants.cardBtnImgInCard, true, "flex-column card button must stay a card rather than becoming a citation pill");
      assert.equal(variants.largePhotoLinkClass, "", "512x512 photo link must not become a citation pill");
      assert.match(text, /又有媒体对相关代码进行了调查。\s*\[i10X News \+2\]/, text);
      assert.equal(variants.stable, true);
    }

    // Host prose max-width/max-height rules under display:none, Tailwind v4 var(--spacing) & lh units,
    // hidden light/dark duplicate favicons, and block-card button exclusion (non-flex block cards).
    await page.addStyleTag({ content: ":root { --spacing: 0.25rem; } .prose-limit img { max-width: 600px; max-height: 480px; } .tw4-ico { width: calc(var(--spacing) * 3.5); height: calc(var(--spacing) * 3.5); } .lh-ico { width: 1lh; height: 1lh; line-height: 16px; } .ellip-pill { border-radius: calc(0.5rem + 4px) / calc(0.5rem + 4px); }" });
    await page.evaluate(async () => {
      const makePng = (w, h, c) => {
        const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        const ctx = cv.getContext("2d"); ctx.fillStyle = c; ctx.fillRect(0, 0, w, h);
        return cv.toDataURL("image/png");
      };
      const icon16 = makePng(16, 16, "#10b981");
      const icon64 = makePng(64, 64, "#3b82f6");
      const photo512 = makePng(512, 512, "#ef4444");
      document.querySelector("#fixture").innerHTML = `<div data-chatgpt-search-message-ids='prose-limit-turn' class='cgqa-main-turn-hidden' style='display:none'>
        <div data-chatgpt-selection-message-id='prose-limit-turn'>
          <div data-markdown-text-style='assistant-message' class='prose-limit'>
            <p>限宽下的引用：
              <span role='button'><span style='display:inline-block;width:14px;height:14px'><img src='${photo512}' style='width:100%;height:100%' alt='Bounded'></span><span>MaxW Bounded</span><span>+1</span></span>
              <span role='button'><img src='${icon64}' alt='Auto64'><span>MaxW Auto64</span></span>
              <span class='ellip-pill' style='display:inline-flex'><span class='tw4-ico' style='display:inline-block'><img src='${photo512}' style='width:100%;height:100%' alt='TW4'></span><span>TW4 Spacing</span></span>
              <span style='display:inline-flex;border-radius:9999px'><span class='lh-ico' style='display:inline-block'><img src='${photo512}' style='width:100%;height:100%' alt='LH'></span><span>LH Unit</span></span>
              <span role='button'><img src='${icon16}' width='14' height='14' alt='Vis'><img src='${icon16}' width='14' height='14' style='display:none' alt='HiddenCss'><img src='${icon16}' width='14' height='14' hidden alt='HiddenAttr'><span>Single Visible Icon</span><span>+1</span></span>
              <a href='https://example.org/huge-pic'><img src='${photo512}' alt='HugePic'>HugePic</a>
            </p>
            <div data-d-component='box'>
              <div data-d-component='text'>DIL block card summary text.</div>
              <button type='button'><img src='${icon16}' width='16' height='16' alt='CardIco1'><span>Open report</span></button>
            </div>
            <div class='plain-block-card'>
              <span style='display:block'>Plain Block Heading</span>
              <button type='button'><img src='${icon16}' width='16' height='16' alt='CardIco2'><span>View item</span></button>
            </div>
          </div>
        </div>
      </div>`;
      await Promise.all([...document.querySelectorAll("#fixture img")].map((img) => img.decode()));
    });
    for (const { html } of await records()) {
      const check = await page.evaluate((html) => {
        const box = document.createElement("div");
        box.innerHTML = html;
        return {
          citations: [...box.querySelectorAll(".cgqa-rich-citation")].map((node) => ({
            text: node.textContent,
            imgCount: node.querySelectorAll("img").length
          })),
          hugePicClass: box.querySelector("a[href='https://example.org/huge-pic']")?.className || "",
          stable: CGQASanitize.sanitizeMessageHtml(html) === html
        };
      }, html);
      assert.deepEqual(check.citations, [
        { text: "MaxW Bounded +1", imgCount: 1 },
        { text: "MaxW Auto64", imgCount: 1 },
        { text: "TW4 Spacing", imgCount: 1 },
        { text: "LH Unit", imgCount: 1 },
        { text: "Single Visible Icon +1", imgCount: 1 }
      ], `prose max-width/theme-hidden/block-card check failed: ${JSON.stringify(check)}`);
      assert.equal(check.hugePicClass, "", "512x512 prose image under max-width must not become a citation");
      assert.equal(check.stable, true);
    }
    console.log("PASS traditional, DIL and modern opaque/nested inline citations, hidden calc/em/lh/max-width/HD/stacked icons, theme-hidden icon dedupe, sibling-span DIL prose, block-card exclusion, genuine source URLs and closed-popup fallback");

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

    // Static link recovery for wrapped/split/Radix/data-href citations and live on-demand popover probing
    await page.evaluate((favicon) => {
      document.querySelector("#fixture").innerHTML = `
        <div id="turn-static" data-chatgpt-search-message-ids="static-cite">
          <div data-chatgpt-selection-message-id="static-cite">
            <div data-markdown-text-style="assistant-message">
              <div class="MarkdownRoot-opaque">
                <p>
                  Enclosing link:
                  <a href="https://modelbrief.com/enclosing?utm_source=chatgpt.com">
                    <span class="pill-wrap" style="display:inline-flex;border-radius:9999px">
                      <img src="${favicon}" width="14" height="14"><span>ModelBrief</span><span>+1</span>
                    </span>
                    <span aria-hidden="true"></span>
                  </a>
                  Split count button:
                  <span class="split-wrap">
                    <a href="https://modelbrief.com/split?utm_source=chatgpt.com">
                      <img src="${favicon}" width="14" height="14"><span>ModelBrief</span>
                    </a>
                    <button type="button">+1</button>
                  </span>
                  Radix ancestor aria-controls:
                  <span aria-controls="radix-cite-pop">
                    <span role="button" style="display:inline-flex;border-radius:9999px">
                      <img src="${favicon}" width="14" height="14"><span>Radix News</span><span>+1</span>
                    </span>
                  </span>
                  Data-url attr:
                  <span role="button" data-url="https://modelbrief.com/data-url" style="display:inline-flex;border-radius:9999px">
                    <img src="${favicon}" width="14" height="14"><span>AttrBrief</span>
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>
        <div id="radix-cite-pop" data-radix-popper-content-wrapper>
          <a href="https://radix.example.org/story">Radix Story</a>
        </div>`;
    }, favicon);
    for (const { html } of await records()) {
      const links = await page.evaluate((html) => {
        const box = document.createElement("div");
        box.innerHTML = html;
        return [...box.querySelectorAll(".cgqa-rich-citation")].map((node) => ({
          tag: node.tagName.toLowerCase(),
          href: node.getAttribute("href") || "",
          text: node.textContent
        }));
      }, html);
      assert.deepEqual(links, [
        { tag: "a", href: "https://modelbrief.com/enclosing?utm_source=chatgpt.com", text: "ModelBrief +1" },
        { tag: "a", href: "https://modelbrief.com/split?utm_source=chatgpt.com", text: "ModelBrief +1" },
        { tag: "a", href: "https://radix.example.org/story", text: "Radix News +1" },
        { tag: "a", href: "https://modelbrief.com/data-url", text: "AttrBrief" }
      ], "static wrapped/split/Radix/data-url citations must all preserve clickable HTTP(S) links");
    }

    // Live on-demand probe for closed DIL popover-trigger inside a hidden turn (hover + click fallback)
    const liveProbeResult = await page.evaluate(async (favicon) => {
      document.querySelector("#fixture").innerHTML = `
        <div id="turn-lazy" class="cgqa-main-turn-hidden" style="display:none" data-chatgpt-search-message-ids="lazy-cite">
          <div data-chatgpt-selection-message-id="lazy-cite">
            <div data-markdown-text-style="assistant-message">
              <div class="MarkdownRoot-opaque">
                <p>
                  Krypton 归入 Pro 档。
                  <span id="lazy-hover-trigger" role="button" data-d-component="popover-trigger" tabindex="0">
                    <span data-d-component="badge">
                      <img data-d-component="favicon" src="${favicon}" width="14" height="14">
                      <span>ModelBrief</span><span>+1</span>
                    </span>
                  </span>
                  另有报道：
                  <button id="lazy-click-trigger" type="button" aria-haspopup="dialog">
                    <img src="${favicon}" width="14" height="14"><span>ClickWire</span>
                  </button>
                </p>
              </div>
            </div>
          </div>
        </div>`;

      let hoverPopover = null;
      const hoverTrigger = document.getElementById("lazy-hover-trigger");
      hoverTrigger.addEventListener("pointerenter", () => {
        if (hoverPopover) return;
        hoverPopover = document.createElement("div");
        hoverPopover.setAttribute("data-radix-popper-content-wrapper", "");
        hoverPopover.innerHTML = `
          <a href="https://other.example.org/leak">Other Leak Analysis</a>
          <a href="https://modelbrief.com/krypton-pro">ModelBrief: Krypton Pro Report</a>`;
        document.body.append(hoverPopover);
      });
      hoverTrigger.addEventListener("pointerleave", () => {
        hoverPopover?.remove();
        hoverPopover = null;
      });

      let clickPortal = null;
      const clickTrigger = document.getElementById("lazy-click-trigger");
      clickTrigger.addEventListener("click", () => {
        if (clickPortal) return;
        clickPortal = document.createElement("div");
        clickPortal.className = "unmarked-floating-portal";
        clickPortal.innerHTML = `<a href="https://clickwire.example.org/article">ClickWire Exclusive</a>`;
        document.body.append(clickPortal);
      });
      const onEsc = (event) => {
        if (event.key === "Escape") {
          clickPortal?.remove();
          clickPortal = null;
        }
      };
      document.addEventListener("keydown", onEsc);

      const turn = document.getElementById("turn-lazy");
      const hoverResolved = await CGQAChatGPTDom.resolveCitationLinks(turn, { citationIndex: 0, label: "ModelBrief +1" });
      const clickResolved = await CGQAChatGPTDom.resolveCitationLinks(turn, { citationIndex: 1, label: "ClickWire" });
      document.removeEventListener("keydown", onEsc);
      return {
        hoverResolved,
        clickResolved,
        stillHidden: turn.classList.contains("cgqa-main-turn-hidden"),
        probeHostCleaned: !turn.classList.contains("cgqa-citation-probe-host"),
        probingClassCleaned: !document.documentElement.classList.contains("cgqa-citation-probing"),
        remainingPortals: document.querySelectorAll("[data-radix-popper-content-wrapper], .unmarked-floating-portal").length
      };
    }, favicon);

    assert.equal(liveProbeResult.hoverResolved.ok, true);
    assert.equal(liveProbeResult.hoverResolved.links.length, 2);
    assert.equal(liveProbeResult.hoverResolved.links[0].href, "https://modelbrief.com/krypton-pro", "matching publisher link must rank first");
    assert.equal(liveProbeResult.hoverResolved.links[1].href, "https://other.example.org/leak");
    assert.equal(liveProbeResult.clickResolved.ok, true);
    assert.equal(liveProbeResult.clickResolved.links[0].href, "https://clickwire.example.org/article");
    assert.equal(liveProbeResult.stillHidden, true, "hidden turn must remain hidden after probing");
    assert.equal(liveProbeResult.probeHostCleaned, true);
    assert.equal(liveProbeResult.probingClassCleaned, true);
    assert.equal(liveProbeResult.remainingPortals, 0, "probed popovers/portals must be cleanly dismissed");
    console.log("PASS static wrapped/split/Radix/data-url citation links and hidden-turn live popover resolution");

    // Interactive ChatGPT learning_block widgets (BUBBLE_SORT + hidden-turn QUICKSORT):
    // crisp vector SVG stage capture (including CSS Color 4 color(srgb ...)/oklab(...),
    // asymmetric rounded corners, bottom axis line, hidden measure exclusions, captions,
    // control summary, clean text fallback, and live zero-DOM-reparenting spotlight).
    await page.addStyleTag({ path: path.join(project, "src/theme.css") });
    await page.addStyleTag({ path: path.join(project, "src/styles.css") });
    await page.evaluate(() => {
      document.querySelector("#fixture").innerHTML = `
        <div id="turn-bubble" data-chatgpt-search-message-ids="bubble-1">
          <div data-chatgpt-selection-message-id="bubble-1">
            <div data-markdown-text-style="assistant-message">
              <div data-dil-response="" class="DilResponseRoot-demo">
                <h2>排序过程演示</h2>
                <div data-client-defined-widget="learning_block">
                  <div data-learning-block="true" data-conversation-component="learning" data-conversation-learning-type="BUBBLE_SORT" style="width:474px;background:#fff;border-radius:24px;">
                    <button type="button" data-widget-share-button="true" aria-label="共享"><svg viewBox="0 0 16 16"><use href="/cdn/icons.svg#share"></use></svg></button>
                    <div class="learning-block-wide-playback" style="position:relative;width:473px;padding:24px;box-sizing:border-box;background:rgb(255,255,255);">
                      <div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort, pass 1. Current order: 2, 5, 7, 1, 6, 3, 4." style="width:425px;">
                        <div style="text-align:center;min-height:60px;">
                          <div style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Compare 5 and 2 → swap</div>
                          <div style="font-size:12px;color:rgb(93,93,93);margin-top:6px;">Scan → left to right: positions 1–7</div>
                          <div style="display:none;">Hidden responsive summary</div>
                        </div>
                        <div style="padding:16px 16px 0;">
                          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));align-items:end;gap:8px;height:192px;border-bottom:1px solid rgba(0,0,0,0.2);">
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="2" style="width:48px;height:48px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">2</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="5" style="width:48px;height:120px;background:color(srgb 0.00784314 0.521569 1 / 0.18);border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">5</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="7" style="width:48px;height:168px;border:1px solid rgba(0,0,0,0.15);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">7</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="1" style="width:48px;height:24px;border:1px solid rgba(0,0,0,0.15);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">1</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="6" style="width:48px;height:144px;border:1px solid rgba(0,0,0,0.15);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">6</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="3" style="width:48px;height:72px;border:1px solid rgba(0,0,0,0.15);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">3</div></div>
                            <div style="display:flex;align-items:flex-end;justify-content:center;height:100%;"><div data-sort-bar-value="4" style="width:48px;height:96px;border:1px solid rgba(0,0,0,0.15);border-radius:6px 6px 0 0;display:flex;justify-content:center;padding-top:4px;font-size:12px;font-weight:600;box-sizing:border-box;">4</div></div>
                          </div>
                          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin-top:8px;text-align:center;font-size:12px;color:rgb(142,142,142);">
                            <div>1</div><div>2</div><div>3</div><div>4</div><div>5</div><div>6</div><div>7</div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div class="caption-panel">
                      <div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div>
                      <div class="caption-text"><span data-learning-block-caption-line="">Result: 2, 5; 5 moves one place right</span></div>
                    </div>
                    <div class="control-panel">
                      <div data-input-selector-group="true">
                        <div>
                          <div data-input-selector-variable="true">Sorting step</div>
                          <div><input type="text" aria-label="Sorting step" value="1"></div>
                          <div data-input-selector-label-measure="true" style="opacity:0;height:0;">Sorting step</div>
                        </div>
                      </div>
                      <div role="group" aria-label="Bubble sort actions">
                        <button type="button">Shuffle</button>
                        <button type="button">Play</button>
                        <button type="button">Step</button>
                      </div>
                      <div class="sr-only">Screen reader sorting help</div>
                    </div>
                  </div>
                  <div><button type="button" data-state="closed">提供反馈</button></div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="turn-quicksort" data-chatgpt-search-message-ids="quick-1" class="cgqa-main-turn-hidden">
          <div data-chatgpt-selection-message-id="quick-1">
            <div data-markdown-text-style="assistant-message">
              <div data-dil-response="" class="DilResponseRoot-demo">
                <h2>三、排序过程演示</h2>
                <div data-client-defined-widget="learning_block">
                  <div id="live-quicksort-widget" data-learning-block="true" data-conversation-component="learning" data-conversation-learning-type="QUICKSORT" style="width:474px;background:#fff;border-radius:24px;">
                    <div class="learning-block-wide-playback" style="position:relative;width:473px;padding:0 24px 24px;box-sizing:border-box;background:rgb(255,255,255);">
                      <div role="img" data-quicksort-phase="select" aria-label="Choose pivot 4. Active: 1–7." style="width:425px;">
                        <div style="display:flex;justify-content:center;gap:12px;font-size:12px;color:rgb(93,93,93);height:24px;align-items:center;">
                          <span>Active: 1–7</span><span>·</span><span>Depth 0</span><span>·</span><span>0 fixed</span>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin:8px 0;">
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                          <div style="height:4px;border-radius:9999px;background:rgb(2,133,255);"></div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;">
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:2px solid rgb(2,133,255);background:color(srgb 0.00784314 0.521569 1 / 0.18);display:flex;align-items:center;justify-content:center;font-size:18px;">4</div><div style="font-size:12px;">P</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">1</div><div style="font-size:12px;">2</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">7</div><div style="font-size:12px;">3</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">3</div><div style="font-size:12px;">4</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">6</div><div style="font-size:12px;">5</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">2</div><div style="font-size:12px;">6</div></div>
                          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;"><div style="width:54px;height:56px;border-radius:8px;border:1px solid rgba(0,0,0,0.15);display:flex;align-items:center;justify-content:center;font-size:18px;">5</div><div style="font-size:12px;">7</div></div>
                        </div>
                        <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin-top:4px;text-align:center;font-size:12px;font-weight:600;color:rgb(2,133,255);">
                          <span></span><span>↑ L</span><span></span><span></span><span></span><span></span><span>↑ R</span>
                        </div>
                      </div>
                    </div>
                    <div class="caption-panel">
                      <div class="caption-text"><span data-learning-block-caption-line="">Choose pivot 4</span></div>
                      <div class="caption-text"><span data-learning-block-caption-line="">Scan positions 1–7 inward.</span></div>
                    </div>
                    <div class="control-panel">
                      <div data-input-selector-group="true">
                        <div>
                          <div data-input-selector-variable="true">Input</div>
                          <div role="radiogroup" style="background:oklab(0 0 0 / 0.07);">
                            <button id="qs-btn-mixed" type="button" role="radio" style="background:rgb(252,252,252);"><span>Mixed</span></button>
                            <button id="qs-btn-sorted" type="button" role="radio"><span>Sorted</span></button>
                          </div>
                          <div data-input-selector-overflow-measure="true" style="opacity:0;"><span>Mixed</span><span>Sorted</span></div>
                        </div>
                        <div>
                          <div data-input-selector-variable="true">Trace</div>
                          <div><input id="qs-trace-input" type="text" aria-label="Quicksort trace step" value="0"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div><button type="button" data-state="closed">提供反馈</button></div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
    });

    const widgetCapture = await page.evaluate(() => {
      const recs = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" });
      const inspect = (rec) => {
        const cleanHtml = CGQASanitize.sanitizeMessageHtml(rec.html);
        const box = document.createElement("div");
        box.innerHTML = cleanHtml;
        const card = box.querySelector(".cgqa-rich-widget");
        const svg = card?.querySelector(".cgqa-rich-widget-stage svg");
        return {
          text: rec.text,
          stable: CGQASanitize.sanitizeMessageHtml(cleanHtml) === cleanHtml,
          widgetIndex: card?.getAttribute("data-cgqa-widget-index") || "",
          widgetType: card?.getAttribute("data-cgqa-widget-type") || "",
          hasSvg: Boolean(svg),
          viewBox: svg?.getAttribute("viewBox") || "",
          pathCount: svg ? svg.querySelectorAll("path").length : 0,
          rectCount: svg ? svg.querySelectorAll("rect").length : 0,
          lineCount: svg ? svg.querySelectorAll("line").length : 0,
          texts: svg ? [...svg.querySelectorAll("text")].map((t) => t.textContent) : [],
          hasBlueFill: Boolean(svg && [...svg.querySelectorAll("path, rect")].some((el) => /rgba\(2,\s*133,\s*255,\s*0\.18\)/.test(el.getAttribute("fill") || ""))),
          captions: [...(card?.querySelectorAll(".cgqa-rich-widget-caption .cgqa-rich-text") || [])].map((p) => p.textContent),
          summary: card?.querySelector(".cgqa-rich-widget-summary")?.textContent || "",
          leaksFeedback: box.textContent.includes("提供反馈") || box.textContent.includes("Shuffle") || box.textContent.includes("Hidden responsive") || box.textContent.includes("Screen reader"),
          hasCitationFalsePositive: box.querySelectorAll(".cgqa-rich-citation").length
        };
      };
      const bubble = inspect(recs[0]);
      const quick = inspect(recs[1]);

      // Verify live interactive spotlight on hidden QuickSort turn (zero React DOM reparenting!)
      const turnQuick = document.getElementById("turn-quicksort");
      const liveWidget = document.getElementById("live-quicksort-widget");
      const origParent = liveWidget.parentNode;
      let syncClicks = 0;
      const openRes = CGQAChatGPTDom.openInteractiveWidget(turnQuick, { widgetIndex: 0, widgetType: "QUICKSORT" }, {
        onSyncSnapshot: () => { syncClicks += 1; }
      });
      const spotlightRect = liveWidget.getBoundingClientRect();
      const sameParentDuringSpotlight = liveWidget.parentNode === origParent;
      const barExists = Boolean(document.querySelector(".cgqa-widget-spotlight-bar"));
      // Clicking inside the spotlighted widget must keep spotlight open
      document.getElementById("qs-btn-sorted").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      const stillOpenAfterInnerClick = liveWidget.classList.contains("cgqa-widget-spotlight-target");
      // Clicking sync button triggers callback
      document.querySelector(".cgqa-widget-spotlight-btn.is-primary").click();
      // Escape closes spotlight cleanly and leaves hidden turn hidden
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      const closedCleanly = !liveWidget.classList.contains("cgqa-widget-spotlight-target")
        && !turnQuick.classList.contains("cgqa-widget-spotlight-turn")
        && turnQuick.classList.contains("cgqa-main-turn-hidden")
        && !document.querySelector(".cgqa-widget-spotlight-bar");

      return {
        bubble,
        quick,
        hiddenTurnRestored: turnQuick.classList.contains("cgqa-main-turn-hidden") && !turnQuick.classList.contains("cgqa-offscreen-measure-host"),
        spotlight: {
          ok: openRes.ok,
          visibleWidth: Math.round(spotlightRect.width),
          visibleHeight: Math.round(spotlightRect.height),
          sameParentDuringSpotlight,
          barExists,
          stillOpenAfterInnerClick,
          syncClicks,
          closedCleanly
        }
      };
    });

    assert.equal(widgetCapture.bubble.stable, true);
    assert.equal(widgetCapture.bubble.widgetIndex, "0");
    assert.equal(widgetCapture.bubble.widgetType, "BUBBLE_SORT");
    assert.equal(widgetCapture.bubble.hasSvg, true);
    assert.ok(widgetCapture.bubble.pathCount >= 7, "Bubble Sort bars with top-only border-radius render as SVG paths");
    assert.ok(widgetCapture.bubble.lineCount >= 1, "Bubble Sort bottom axis renders as SVG line");
    assert.equal(widgetCapture.bubble.hasBlueFill, true, "CSS Color 4 color(srgb ...) fill converts to sanitized rgba(...)");
    assert.ok(widgetCapture.bubble.texts.includes("Compare 5 and 2 → swap") && widgetCapture.bubble.texts.includes("5"));
    assert.deepEqual(widgetCapture.bubble.captions, ["Swap", "Result: 2, 5; 5 moves one place right"]);
    assert.equal(widgetCapture.bubble.summary, "Sorting step: 1");
    assert.equal(widgetCapture.bubble.leaksFeedback, false, "feedback, action buttons, sr-only and hidden nodes must not leak");
    assert.equal(widgetCapture.bubble.hasCitationFalsePositive, 0);
    assert.ok(widgetCapture.bubble.text.includes("[交互演示：冒泡排序]"));

    assert.equal(widgetCapture.quick.stable, true);
    assert.equal(widgetCapture.quick.widgetType, "QUICKSORT");
    assert.equal(widgetCapture.quick.hasSvg, true, "hidden-turn QuickSort learning_block must measure offscreen and produce crisp SVG");
    assert.equal(widgetCapture.quick.hasBlueFill, true, "QuickSort pivot fill must survive offscreen measurement and sanitization");
    assert.ok(widgetCapture.quick.texts.includes("Active: 1–7") && widgetCapture.quick.texts.includes("↑ L") && widgetCapture.quick.texts.includes("↑ R"));
    assert.deepEqual(widgetCapture.quick.captions, ["Choose pivot 4", "Scan positions 1–7 inward."]);
    assert.equal(widgetCapture.quick.summary, "Input: Mixed · Trace: 0");
    assert.equal(widgetCapture.quick.leaksFeedback, false);
    assert.equal(widgetCapture.hiddenTurnRestored, true);

    assert.equal(widgetCapture.spotlight.ok, true);
    assert.ok(widgetCapture.spotlight.visibleWidth >= 400 && widgetCapture.spotlight.visibleHeight >= 200);
    assert.equal(widgetCapture.spotlight.sameParentDuringSpotlight, true, "spotlight must never reparent React nodes");
    assert.equal(widgetCapture.spotlight.barExists, true);
    assert.equal(widgetCapture.spotlight.stillOpenAfterInnerClick, true);
    assert.equal(widgetCapture.spotlight.syncClicks, 1);
    assert.equal(widgetCapture.spotlight.closedCleanly, true);
    console.log("PASS ChatGPT learning_block (Bubble Sort + hidden QuickSort) vector SVG capture, CSS Color 4 normalization, and live spotlight");

    // Hardened Bubble Sort / learning_block edge cases:
    // 1. Sibling learning_block outside [data-markdown-text-style] inside <article data-turn="assistant">
    // 2. Selection marker inside [data-client-defined-widget="learning_block"] (scope inside widget host)
    // 3. Inner .prose inside .caption-panel must never split/flatten the widget
    // 4. Pure learning_block turn without markdown prose or legacy author-role attributes
    // 5. Structural Bubble Sort widget without data-client-defined-widget / data-learning-block (plus two sibling structural widgets)
    // 6. Narrow responsive mode in hidden turn (display:none wide-playback + share <svg role="img"> + 3-sided rounded bars + inset ring + 1x1 visually hidden text + nested control label wrapper)
    // 7. Stream cache discipline (zero-height hydration must not cache empty; equal-length style swap must invalidate; final mode always fresh)
    // 8. Multi-widget spotlight turn must preserve sibling widget SVG during sync
    const hardenedWidgetCases = await page.evaluate(() => {
      document.querySelector("#fixture").innerHTML = `
        <article id="case-sibling" data-testid="conversation-turn-10" data-turn="assistant">
          <div class="agent-turn">
            <div data-chatgpt-selection-message-id="sib-1">
              <div data-markdown-text-style="assistant-message"><h2>排序过程演示</h2></div>
            </div>
            <div data-client-defined-widget="learning_block">
              <div data-learning-block="" data-conversation-component="learning" data-conversation-learning-type="BUBBLE_SORT" style="width:474px;background:#fff;">
                <div class="learning-block-wide-playback" style="width:460px;padding:16px;background:rgb(255,255,255);">
                  <div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort pass 1" style="width:420px;height:120px;">
                    <div style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Compare 5 and 2 → swap</div>
                    <div style="display:flex;gap:8px;align-items:flex-end;height:80px;border-bottom:1px solid rgba(0,0,0,0.2);">
                      <div style="width:40px;height:40px;border:2px solid rgb(2,133,255);border-bottom:0;border-radius:6px 6px 0 0;background:rgba(2,133,255,0.18);">2</div>
                      <div style="width:40px;height:70px;box-shadow:inset 0px 0px 0px 2px rgb(2,133,255);border-radius:6px 6px 0 0;background:rgb(255,255,255);">5</div>
                    </div>
                  </div>
                </div>
                <div class="caption-panel">
                  <div class="prose"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div></div>
                </div>
                <div class="control-panel">
                  <div data-input-selector-group="true">
                    <div class="row-outer">
                      <div class="label-wrap"><div data-input-selector-variable="true">Sorting step</div></div>
                      <div class="input-wrap"><input type="text" value="1"></div>
                    </div>
                  </div>
                </div>
              </div>
              <div><button type="button">提供反馈</button></div>
            </div>
          </div>
        </article>

        <article id="case-inner-scope" data-testid="conversation-turn-11" data-turn="assistant">
          <div data-client-defined-widget="learning_block">
            <div data-chatgpt-selection-message-id="inner-1" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;">
              <div class="learning-block-wide-playback" style="width:440px;padding:16px;background:rgb(255,255,255);">
                <div role="img" data-sort-bar-visualization="true" style="width:400px;height:90px;">
                  <div style="font-size:12px;color:rgb(13,13,13);">Inner scope bubble sort</div>
                  <div style="width:40px;height:40px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">5</div>
                </div>
              </div>
              <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Inner caption</span></div></div>
            </div>
            <div><button type="button">提供反馈</button></div>
          </div>
        </article>

        <div id="case-pure-widget" data-chatgpt-search-message-ids="pure-1">
          <div data-client-defined-widget="learning_block">
            <div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;">
              <div class="learning-block-wide-playback" style="width:440px;padding:16px;background:rgb(255,255,255);">
                <div role="img" data-sort-bar-visualization="true" style="width:400px;height:90px;">
                  <div style="font-size:12px;color:rgb(13,13,13);">Pure widget turn</div>
                  <div style="width:40px;height:40px;border:2px solid rgb(2,133,255);">7</div>
                </div>
              </div>
              <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Pure caption</span></div></div>
            </div>
          </div>
        </div>

        <div id="case-structural-two" data-chatgpt-search-message-ids="struct-1">
          <div data-chatgpt-selection-message-id="struct-1">
            <div data-markdown-text-style="assistant-message">
              <h2>两个结构化演示</h2>
              <div class="two-widgets-wrap">
                <div class="struct-card-1">
                  <div class="card-body" style="width:440px;background:#fff;">
                    <div class="learning-block-wide-playback" style="width:440px;padding:12px;background:rgb(255,255,255);">
                      <div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort, pass 1" style="width:400px;height:80px;">
                        <div style="width:36px;height:44px;border:1px solid rgb(2,133,255);">2</div>
                      </div>
                    </div>
                    <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">First struct</span></div></div>
                  </div>
                  <div><button type="button">提供反馈</button></div>
                </div>
                <div class="struct-card-2">
                  <div class="card-body" style="width:440px;background:#fff;">
                    <div class="learning-block-wide-playback" style="width:440px;padding:12px;background:rgb(255,255,255);">
                      <div role="img" data-quicksort-phase="select" aria-label="Quick sort step" style="width:400px;height:80px;">
                        <div style="width:36px;height:44px;border:1px solid rgb(2,133,255);">4</div>
                      </div>
                    </div>
                    <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Second struct</span></div></div>
                  </div>
                  <div><button type="button">提供反馈</button></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div id="case-narrow-hidden" data-chatgpt-search-message-ids="narrow-1" class="cgqa-main-turn-hidden">
          <div data-chatgpt-selection-message-id="narrow-1">
            <div data-markdown-text-style="assistant-message">
              <div data-client-defined-widget="learning_block">
                <div id="narrow-block" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:420px;background:#fff;">
                  <button type="button" aria-label="共享"><svg role="img" viewBox="0 0 16 16" width="16" height="16"><rect width="16" height="16" fill="rgb(0,0,0)"/></svg></button>
                  <div class="learning-block-wide-playback" style="display:none;width:0;height:0;">Hidden wide mode</div>
                  <div id="narrow-stage" role="img" data-sort-bar-visualization="true" aria-label="Bubble sort narrow stage" style="width:380px;height:110px;padding:10px;background:rgb(255,255,255);">
                    <div style="position:absolute;width:1px;height:1px;overflow:hidden;">Clipped a11y secret</div>
                    <div id="narrow-bar-a" style="width:40px;height:44px;border:2px solid rgb(2,133,255);background-color:rgb(219, 234, 254);border-radius:6px 6px 0 0;">2</div>
                    <div id="narrow-bar-b" style="width:40px;height:66px;border:2px solid rgb(200,200,200);background-color:rgb(255, 255, 255);border-radius:6px 6px 0 0;">5</div>
                  </div>
                  <div class="caption-panel">
                    <div class="caption-text"><span data-learning-block-caption-line="">Narrow caption</span></div>
                    <div class="caption-text" style="display:none;"><span data-learning-block-caption-line="">Hidden caption</span></div>
                  </div>
                  <div class="control-panel">
                    <div data-input-selector-group="true">
                      <div>
                        <div><div data-input-selector-variable="true">Sorting step</div></div>
                        <div><div role="slider" aria-valuenow="3"></div></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      const recs = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" });
      const parseHtml = (html) => {
        const box = document.createElement("div");
        box.innerHTML = CGQASanitize.sanitizeMessageHtml(html);
        return box;
      };

      const sibBox = parseHtml(recs[0].html);
      const innerBox = parseHtml(recs[1].html);
      const pureBox = parseHtml(recs[2].html);
      const structBox = parseHtml(recs[3].html);
      const narrowBox = parseHtml(recs[4].html);

      // Test stream hydration + equal-length highlight swap invalidation on narrow-hidden!
      const narrowStage = document.getElementById("narrow-stage");
      const origHeight = narrowStage.style.height;
      narrowStage.style.height = "0px";
      narrowStage.style.padding = "0px";
      narrowStage.style.overflow = "hidden";
      const recStreamZero = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "stream" })[4];
      narrowStage.style.height = origHeight;
      narrowStage.style.padding = "10px";
      narrowStage.style.overflow = "";
      const recStreamHydrated = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "stream" })[4];
      // Swap bar colors with identical innerHTML string length!
      const barA = document.getElementById("narrow-bar-a");
      const barB = document.getElementById("narrow-bar-b");
      barA.style.cssText = barA.style.cssText;
      barB.style.cssText = barB.style.cssText;
      const recStreamBeforeSwap = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "stream" })[4];
      const lenBefore = narrowStage.innerHTML.length;
      barA.style.backgroundColor = "rgb(255, 255, 255)";
      barB.style.backgroundColor = "rgb(219, 234, 254)";
      const lenAfter = narrowStage.innerHTML.length;
      const recStreamSwapped = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "stream" })[4];

      // Test multi-widget spotlight turn preserves sibling widget SVG
      const structTurn = document.getElementById("case-structural-two");
      structTurn.classList.add("cgqa-main-turn-hidden");
      const openMulti = CGQAChatGPTDom.openInteractiveWidget(structTurn, { widgetIndex: 0 });
      const multiDuringSpotlight = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[3];
      CGQAChatGPTDom.closeInteractiveWidgetSpotlight();
      structTurn.classList.remove("cgqa-main-turn-hidden");
      const multiBox = parseHtml(multiDuringSpotlight.html);

      return {
        hasWidgets: CGQAChatGPTDom.hasInteractiveWidgets(),
        sibling: {
          hasHeading: sibBox.textContent.includes("排序过程演示"),
          widgetCount: sibBox.querySelectorAll(".cgqa-rich-widget").length,
          widgetType: sibBox.querySelector(".cgqa-rich-widget")?.getAttribute("data-cgqa-widget-type") || "",
          svgPaths: sibBox.querySelectorAll(".cgqa-rich-widget-stage svg path").length,
          hasInsetRingRectOrPath: [...sibBox.querySelectorAll(".cgqa-rich-widget-stage svg path, .cgqa-rich-widget-stage svg rect")]
            .filter((el) => /rgb\(2,\s*133,\s*255\)/.test(el.getAttribute("stroke") || "")).length,
          summary: sibBox.querySelector(".cgqa-rich-widget-summary")?.textContent || "",
          leaksFeedback: sibBox.textContent.includes("提供反馈"),
          hasLegacyMatchText: Array.isArray(recs[0].legacyMatchTexts) && recs[0].legacyMatchTexts.some((t) => t.includes("Compare 5 and 2"))
        },
        innerScope: {
          widgetCount: innerBox.querySelectorAll(".cgqa-rich-widget").length,
          hasSvg: Boolean(innerBox.querySelector(".cgqa-rich-widget-stage svg")),
          leaksFeedback: innerBox.textContent.includes("提供反馈")
        },
        pureWidget: {
          messageId: recs[2]?.messageId || "",
          widgetCount: pureBox.querySelectorAll(".cgqa-rich-widget").length,
          hasSvg: Boolean(pureBox.querySelector(".cgqa-rich-widget-stage svg"))
        },
        structuralTwo: {
          hasHeading: structBox.textContent.includes("两个结构化演示"),
          widgetTypes: [...structBox.querySelectorAll(".cgqa-rich-widget")].map((w) => w.getAttribute("data-cgqa-widget-type")),
          svgCount: structBox.querySelectorAll(".cgqa-rich-widget-stage svg").length,
          leaksFeedback: structBox.textContent.includes("提供反馈")
        },
        narrowHidden: {
          hasSvg: Boolean(narrowBox.querySelector(".cgqa-rich-widget-stage svg")),
          ariaLabel: narrowBox.querySelector(".cgqa-rich-widget-stage svg")?.getAttribute("aria-label") || "",
          summary: narrowBox.querySelector(".cgqa-rich-widget-summary")?.textContent || "",
          leaksClippedA11y: narrowBox.textContent.includes("Clipped a11y secret"),
          leaksHiddenCaption: narrowBox.textContent.includes("Hidden caption")
        },
        streamCache: {
          zeroHadPlaceholder: recStreamZero.html.includes("cgqa-rich-placeholder"),
          hydratedRecoveredSvg: recStreamHydrated.html.includes("<svg"),
          sameInnerHtmlLength: lenBefore === lenAfter,
          swappedUpdatedSvg: recStreamSwapped.html !== recStreamBeforeSwap.html
        },
        multiSpotlight: {
          opened: openMulti.ok,
          svgCountDuringSpotlight: multiBox.querySelectorAll(".cgqa-rich-widget-stage svg").length
        }
      };
    });

    assert.equal(hardenedWidgetCases.hasWidgets, true);
    assert.equal(hardenedWidgetCases.sibling.hasHeading, true);
    assert.equal(hardenedWidgetCases.sibling.widgetCount, 1);
    assert.equal(hardenedWidgetCases.sibling.widgetType, "BUBBLE_SORT");
    assert.ok(hardenedWidgetCases.sibling.svgPaths >= 2, "3-sided rounded-top bar and inset-ring bar must both render cleanly as SVG paths");
    assert.ok(hardenedWidgetCases.sibling.hasInsetRingRectOrPath >= 2, "both 3-sided border bar and inset box-shadow ring bar must keep blue stroke");
    assert.equal(hardenedWidgetCases.sibling.summary, "Sorting step: 1", "nested control label wrapper must still locate input value");
    assert.equal(hardenedWidgetCases.sibling.leaksFeedback, false);
    assert.equal(hardenedWidgetCases.sibling.hasLegacyMatchText, true, "final widget record must expose legacy flattened match text for conservative refresh recovery");

    assert.equal(hardenedWidgetCases.innerScope.widgetCount, 1, "selection marker inside learning_block must never cause getTurnLearningBlocks to drop the widget");
    assert.equal(hardenedWidgetCases.innerScope.hasSvg, true);
    assert.equal(hardenedWidgetCases.innerScope.leaksFeedback, false);

    assert.equal(hardenedWidgetCases.pureWidget.messageId, "pure-1");
    assert.equal(hardenedWidgetCases.pureWidget.widgetCount, 1, "pure learning_block message unit without markdown markers must be captured");
    assert.equal(hardenedWidgetCases.pureWidget.hasSvg, true);

    assert.equal(hardenedWidgetCases.structuralTwo.hasHeading, true);
    assert.deepEqual(hardenedWidgetCases.structuralTwo.widgetTypes, ["BUBBLE_SORT", "QUICKSORT"], "structural widgets without data-learning-block must infer types and never merge");
    assert.equal(hardenedWidgetCases.structuralTwo.svgCount, 2);
    assert.equal(hardenedWidgetCases.structuralTwo.leaksFeedback, false);

    assert.equal(hardenedWidgetCases.narrowHidden.hasSvg, true, "hidden turn in narrow mode (display:none wide-playback) must fall back to visible sort-bar stage");
    assert.equal(hardenedWidgetCases.narrowHidden.ariaLabel, "Bubble sort narrow stage", "must pick sort-bar stage instead of share button <svg role=img>");
    assert.equal(hardenedWidgetCases.narrowHidden.summary, "Sorting step: 3", "must read slider aria-valuenow across nested wrappers");
    assert.equal(hardenedWidgetCases.narrowHidden.leaksClippedA11y, false, "1x1 overflow:hidden visually-hidden text must not paint into SVG");
    assert.equal(hardenedWidgetCases.narrowHidden.leaksHiddenCaption, false, "display:none caption lines must not leak");

    assert.equal(hardenedWidgetCases.streamCache.zeroHadPlaceholder, true);
    assert.equal(hardenedWidgetCases.streamCache.hydratedRecoveredSvg, true, "empty placeholder during initial hydration must never poison cache");
    assert.equal(hardenedWidgetCases.streamCache.sameInnerHtmlLength, true);
    assert.equal(hardenedWidgetCases.streamCache.swappedUpdatedSvg, true, "equal-length bar highlight swap must invalidate stream SVG cache");

    assert.equal(hardenedWidgetCases.multiSpotlight.opened, true);
    assert.equal(hardenedWidgetCases.multiSpotlight.svgCountDuringSpotlight, 2, "syncing during spotlight must preserve sibling widget SVGs in the same turn");
    console.log("PASS hardened Bubble Sort / learning_block cases: sibling/inner-scope/pure-turn/structural/narrow-hidden/3-sided+inset-ring/cache-invalidation/multi-widget spotlight");

    // Deep Bubble Sort & learning_block resilience regressions:
    // - ResizeObserver-hydrated hidden turn (including unmount-on-width<100 React behavior)
    // - Structural widget with sibling responsive markers (wide + narrow) vs distinct pair where only one owns a panel
    // - Pure learning_block conversation-turn without data-turn/search-message-ids & outer conversation-component="learning"
    // - Tailwind non-inset ring-2, border+ring combo, outline, 0x0 overflow:visible pointer anchor, transparent color text,
    //   Chinese share button, inline SVG var(--...) + currentColor + CSS transform + display:none child, negative-top label,
    //   multi-line wrapped text with collapsed spaces, and display:none caption-panel
    // - Spotlight inside contain:layout paint overflow:hidden virtualizer + Radix portal click exemption
    // - getTurnCitationEntries exclusion of learningBlocks
    const deepWidgetCases = await page.evaluate(async () => {
      const parseHtml = (html) => {
        const box = document.createElement("div");
        box.innerHTML = CGQASanitize.sanitizeMessageHtml(html);
        return box;
      };

      // 1. ResizeObserver hydration inside .cgqa-main-turn-hidden (worst-case unmount on width < 100)
      document.querySelector("#fixture").innerHTML = `
        <div id="deep-ro-turn" class="cgqa-main-turn-hidden" data-chatgpt-search-message-ids="deep-ro-1">
          <div data-chatgpt-selection-message-id="deep-ro-1">
            <div data-markdown-text-style="assistant-message">
              <h2>排序过程演示</h2>
              <div data-client-defined-widget="learning_block">
                <div id="deep-ro-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;">
                  <div id="deep-ro-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div>
                  <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div></div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
      const roTurn = document.getElementById("deep-ro-turn");
      const roWidget = document.getElementById("deep-ro-widget");
      const roStage = document.getElementById("deep-ro-stage");
      let roHydrateCount = 0;
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          if (!roStage.children.length) {
            roHydrateCount += 1;
            roStage.innerHTML = `<div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort hydrated" style="width:${Math.floor(w - 32)}px;height:140px;padding:16px;"><div style="width:48px;height:80px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">5</div></div>`;
          }
        } else if (roStage.children.length) {
          roStage.innerHTML = "";
        }
      });
      ro.observe(roWidget);
      await new Promise((r) => setTimeout(r, 40));
      const beforeRoRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0];
      const didHydrate = await CGQAChatGPTDom.hydrateInteractiveWidgets(roTurn);
      const afterRoRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0];
      ro.disconnect();

      // 2. Structural sibling responsive markers + separate asymmetric pair + pure conversation-turn + outer conversation-component
      document.querySelector("#fixture").innerHTML = `
        <div id="deep-struct-single" data-chatgpt-search-message-ids="deep-st-1">
          <div data-chatgpt-selection-message-id="deep-st-1">
            <div data-markdown-text-style="assistant-message">
              <div class="outer-wrap">
                <div class="inner-wrap" style="width:460px;background:#fff;">
                  <div class="learning-block-wide-playback" style="display:none;">Hidden wide</div>
                  <div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort responsive" style="width:400px;height:100px;background:#fff;">
                    <div style="width:40px;height:60px;border:2px solid rgb(2,133,255);">2</div>
                  </div>
                  <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div></div>
                  <div class="control-panel"><div data-input-selector-group="true"><div><div data-input-selector-variable="true">Sorting step</div><input type="text" value="1"></div></div></div>
                </div>
                <div><button type="button">提供反馈</button></div>
              </div>
            </div>
          </div>
        </div>
        <div id="deep-struct-asym" data-chatgpt-search-message-ids="deep-st-2">
          <div data-chatgpt-selection-message-id="deep-st-2">
            <div data-markdown-text-style="assistant-message">
              <div class="pair-wrap">
                <div class="w1"><div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort A" style="width:360px;height:80px;background:#fff;"><div style="width:36px;height:40px;border:1px solid rgb(2,133,255);">1</div></div></div>
                <div class="w2"><div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort B" style="width:360px;height:80px;background:#fff;"><div style="width:36px;height:40px;border:1px solid rgb(2,133,255);">9</div></div><div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Only B caption</span></div></div></div>
              </div>
            </div>
          </div>
        </div>
        <article id="deep-conv-turn" data-testid="conversation-turn-77">
          <div data-conversation-component="learning">
            <div id="inner-lb" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:440px;background:#fff;">
              <div class="learning-block-wide-playback" style="width:420px;height:90px;padding:12px;background:#fff;"><div style="width:40px;height:50px;border:2px solid rgb(2,133,255);">7</div></div>
            </div>
            <div><button type="button">提供反馈</button></div>
          </div>
        </article>`;
      const structRecs = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" });
      const singleBox = parseHtml(structRecs[0].html);
      const asymBox = parseHtml(structRecs[1].html);
      const convBox = parseHtml(structRecs[2]?.html || "");
      const convOpen = CGQAChatGPTDom.openInteractiveWidget(document.getElementById("deep-conv-turn"), { widgetIndex: 0 });
      const spotlightedInnerBlock = document.getElementById("inner-lb").classList.contains("cgqa-widget-spotlight-target");
      CGQAChatGPTDom.closeInteractiveWidgetSpotlight();

      // 3. SVG fidelity + inline SVG var/currentColor/transform/display:none + multi-line collapsed spaces + hidden caption panel + citation exclusion
      document.querySelector("#fixture").innerHTML = `
        <style>:root { --cgqa-test-accent: rgb(2, 133, 255); }</style>
        <div id="deep-svg-turn" data-chatgpt-search-message-ids="deep-svg-1">
          <div data-chatgpt-selection-message-id="deep-svg-1">
            <div data-markdown-text-style="assistant-message">
              <div data-client-defined-widget="learning_block">
                <div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;">
                  <button type="button" aria-label="分享"><svg viewBox="0 0 16 16" width="16" height="16"><rect width="16" height="16" fill="rgb(255,0,0)"/></svg></button>
                  <div class="learning-block-wide-playback" style="width:440px;padding:0 16px 16px;background:#fff;position:relative;">
                    <div style="position:absolute;left:16px;top:-22px;height:16px;font-size:12px;color:rgb(13,13,13);">TopOverflowLabel</div>
                    <div style="width:120px;font-size:12px;line-height:16px;color:rgb(13,13,13);">First line text   and   second   wrapped   line</div>
                    <div style="width:40px;height:60px;box-shadow:rgb(2, 133, 255) 0px 0px 0px 2px;border-radius:6px 6px 0 0;background:#fff;">2</div>
                    <div style="width:40px;height:80px;border:1px solid rgba(0,0,0,0.15);box-shadow:rgb(2, 133, 255) 0px 0px 0px 2px;border-radius:6px;background:#fff;">5</div>
                    <div style="width:40px;height:50px;outline:2px solid rgb(16, 163, 127);background:#fff;">7</div>
                    <div style="position:relative;width:0;height:0;overflow:visible;"><div style="position:absolute;left:10px;top:0;width:30px;height:18px;color:rgb(2,133,255);font-size:12px;">↑ L</div></div>
                    <div style="color:transparent;font-size:12px;">TRANSPARENT_SECRET</div>
                    <svg viewBox="0 0 40 20" width="40" height="20" style="color:rgb(2,133,255);">
                      <path d="M0 10 L30 10" stroke="var(--cgqa-test-accent)" stroke-width="2" fill="none" style="transform:translate(4px, 2px);"></path>
                      <g style="display:none;"><rect x="0" y="0" width="40" height="20" fill="rgb(255,0,0)"></rect></g>
                    </svg>
                    <p>Fake widget cite <a data-testid="chatgpt-citation" href="https://widget.internal.invalid/bad">WidgetCite</a></p>
                  </div>
                  <div class="caption-panel" style="display:none;"><div class="caption-text"><span data-learning-block-caption-line="">HIDDEN_PANEL_CAPTION</span></div></div>
                </div>
              </div>
              <p>Real citation: <a data-testid="chatgpt-citation" href="https://real.example.org/bubble">AlgoWiki</a></p>
            </div>
          </div>
        </div>`;
      const svgTurn = document.getElementById("deep-svg-turn");
      const svgRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0];
      const svgBox = parseHtml(svgRec.html);
      const svgEl = svgBox.querySelector(".cgqa-rich-widget-stage svg");
      const blueStrokes = [...svgEl.querySelectorAll("rect, path")].filter((el) => /rgb\(2,\s*133,\s*255\)/.test(el.getAttribute("stroke") || "")).length;
      const greenStrokes = [...svgEl.querySelectorAll("rect, path")].filter((el) => /rgb\(16,\s*163,\s*127\)/.test(el.getAttribute("stroke") || "")).length;
      const svgTexts = [...svgEl.querySelectorAll("text")].map((t) => ({ text: t.textContent, y: parseFloat(t.getAttribute("y") || "0") }));
      const redShapes = [...svgEl.querySelectorAll("rect, path")].filter((el) => /rgb\(255,\s*0,\s*0\)/.test(el.getAttribute("fill") || "")).length;
      const transformedPath = [...svgEl.querySelectorAll("path")].some((el) => /^matrix\(/.test(el.getAttribute("transform") || ""));
      const topLabelNode = svgTexts.find((item) => item.text === "TopOverflowLabel");
      const wrappedLines = svgTexts.filter((item) => /First line|second|wrapped/.test(item.text));
      const citationRes = await CGQAChatGPTDom.resolveCitationLinks(svgTurn, { citationIndex: 0 });

      // 4. Spotlight inside contain:layout paint overflow:hidden virtualizer + Radix portal click
      document.querySelector("#fixture").innerHTML = `
        <div id="virt-row" style="position:relative;contain:layout paint;width:300px;height:120px;overflow:hidden;margin-top:400px;">
          <div id="virt-turn" class="cgqa-main-turn-hidden" data-chatgpt-search-message-ids="virt-1">
            <div data-chatgpt-selection-message-id="virt-1">
              <div data-client-defined-widget="learning_block">
                <div id="virt-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;height:300px;background:#fff;">Spotlight Widget</div>
              </div>
            </div>
          </div>
        </div>
        <div id="radix-dropdown" data-radix-popper-content-wrapper=""><button id="radix-opt" type="button">Option</button></div>`;
      const virtRow = document.getElementById("virt-row");
      const virtTurn = document.getElementById("virt-turn");
      const virtWidget = document.getElementById("virt-widget");
      CGQAChatGPTDom.openInteractiveWidget(virtTurn, { widgetIndex: 0 });
      const vr = virtWidget.getBoundingClientRect();
      const centerHit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      document.getElementById("radix-opt").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      const stayedOpenAfterPortalClick = virtWidget.classList.contains("cgqa-widget-spotlight-target");
      CGQAChatGPTDom.closeInteractiveWidgetSpotlight();

      return {
        ro: {
          beforeHadPlaceholder: beforeRoRec.html.includes("cgqa-rich-placeholder"),
          didHydrate,
          roHydrateCount,
          afterHasSvg: afterRoRec.html.includes("<svg"),
          restoredHidden: roTurn.classList.contains("cgqa-main-turn-hidden") && !roTurn.classList.contains("cgqa-offscreen-measure-host")
        },
        structSingle: {
          widgetCount: singleBox.querySelectorAll(".cgqa-rich-widget").length,
          svgCount: singleBox.querySelectorAll(".cgqa-rich-widget-stage svg").length,
          hasCaption: Boolean(singleBox.querySelector(".cgqa-rich-widget-caption")),
          summary: singleBox.querySelector(".cgqa-rich-widget-summary")?.textContent || "",
          leaksSwapOutside: [...singleBox.children].some((el) => !el.classList.contains("cgqa-rich-widget") && el.textContent.includes("Swap"))
        },
        structAsym: {
          widgetCount: asymBox.querySelectorAll(".cgqa-rich-widget").length
        },
        convTurn: {
          captured: convBox.querySelectorAll(".cgqa-rich-widget-stage svg").length === 1,
          opened: convOpen.ok,
          spotlightedInnerBlock
        },
        svgFidelity: {
          blueStrokes,
          greenStrokes,
          hasPointerL: svgTexts.some((t) => t.text === "↑ L"),
          leaksTransparent: svgTexts.some((t) => t.text.includes("TRANSPARENT_SECRET")),
          redShapes,
          transformedPath,
          topLabelVisibleInViewBox: Boolean(topLabelNode && topLabelNode.y >= 4),
          wrappedLineCount: wrappedLines.length,
          leaksHiddenCaptionPanel: svgBox.textContent.includes("HIDDEN_PANEL_CAPTION"),
          citationHref: citationRes.links?.[0]?.href || ""
        },
        virtSpotlight: {
          centered: Math.abs((vr.left + vr.right) / 2 - window.innerWidth / 2) < 10 && Math.abs((vr.top + vr.bottom) / 2 - window.innerHeight / 2) < 10,
          clickableAtCenter: Boolean(centerHit && (centerHit === virtWidget || virtWidget.contains(centerHit))),
          stayedOpenAfterPortalClick,
          rowClassesCleared: virtRow.className === ""
        }
      };
    });

    assert.equal(deepWidgetCases.ro.beforeHadPlaceholder, true);
    assert.equal(deepWidgetCases.ro.didHydrate, true);
    assert.equal(deepWidgetCases.ro.roHydrateCount, 1);
    assert.equal(deepWidgetCases.ro.afterHasSvg, true, "ResizeObserver-driven hidden Bubble Sort must hydrate and capture crisp SVG even when React unmounts on width<100");
    assert.equal(deepWidgetCases.ro.restoredHidden, true);

    assert.equal(deepWidgetCases.structSingle.widgetCount, 1, "sibling wide+narrow structural markers inside one widget must collapse into a single widget card");
    assert.equal(deepWidgetCases.structSingle.svgCount, 1);
    assert.equal(deepWidgetCases.structSingle.hasCaption, true);
    assert.equal(deepWidgetCases.structSingle.summary, "Sorting step: 1");
    assert.equal(deepWidgetCases.structSingle.leaksSwapOutside, false);
    assert.equal(deepWidgetCases.structAsym.widgetCount, 2, "two distinct structural widgets where only one owns a caption panel must never merge");
    assert.equal(deepWidgetCases.convTurn.captured, true, "pure learning_block conversation-turn without legacy role markers must be captured");
    assert.equal(deepWidgetCases.convTurn.opened, true);
    assert.equal(deepWidgetCases.convTurn.spotlightedInnerBlock, true, "outer data-conversation-component=learning wrapper must target inner data-learning-block for spotlight");

    assert.equal(deepWidgetCases.svgFidelity.blueStrokes, 3, "Tailwind non-inset ring-2, border+ring combo, and inline SVG var(--accent) stroke must all render");
    assert.equal(deepWidgetCases.svgFidelity.greenStrokes, 1, "CSS outline must render cleanly in SVG");
    assert.equal(deepWidgetCases.svgFidelity.hasPointerL, true, "0x0 overflow:visible anchor must still walk visible child labels");
    assert.equal(deepWidgetCases.svgFidelity.leaksTransparent, false, "color:transparent text must never become visible currentColor text");
    assert.equal(deepWidgetCases.svgFidelity.redShapes, 0, "Chinese share button and display:none SVG descendants must not paint");
    assert.equal(deepWidgetCases.svgFidelity.transformedPath, true, "CSS transform on inline SVG child must survive as SVG matrix(...) transform");
    assert.equal(deepWidgetCases.svgFidelity.topLabelVisibleInViewBox, true, "negative-offset overflowing label must expand SVG viewBox padding");
    assert.ok(deepWidgetCases.svgFidelity.wrappedLineCount >= 2, "multi-line text with collapsed spaces must split cleanly into separate lines");
    assert.equal(deepWidgetCases.svgFidelity.leaksHiddenCaptionPanel, false, "display:none .caption-panel must not leak captions");
    assert.equal(deepWidgetCases.svgFidelity.citationHref, "https://real.example.org/bubble", "getTurnCitationEntries must exclude learning blocks so citationIndex stays aligned");

    assert.equal(deepWidgetCases.virtSpotlight.centered, true, "spotlight inside contain:layout paint virtualizer must center in viewport");
    assert.equal(deepWidgetCases.virtSpotlight.clickableAtCenter, true, "spotlight inside contain:layout paint overflow:hidden virtualizer must be unclipped and clickable");
    assert.equal(deepWidgetCases.virtSpotlight.stayedOpenAfterPortalClick, true, "clicking Radix dropdown portal inside spotlight must not close spotlight");
    assert.equal(deepWidgetCases.virtSpotlight.rowClassesCleared, true, "all temporary spotlight uncontain/elevated classes must be removed on close");
    console.log("PASS deep Bubble Sort / learning_block regressions: ResizeObserver hydration, structural sibling markers, SVG ring/outline/var/0x0/multiline fidelity, virtualizer spotlight, and citation index alignment");

    // Continuous-hold hydration capture (zero offscreen-host drop gap + throw cleanup)
    // and @container CSS parity between format="text" and format="html" in hidden turns.
    const continuousHoldAndContainerCases = await page.evaluate(async () => {
      // 1. Continuous-hold hydrateInteractiveWidgets(turn, onReady)
      document.querySelector("#fixture").innerHTML = `
        <div id="hold-ro-turn" class="cgqa-main-turn-hidden" data-chatgpt-search-message-ids="hold-ro-1">
          <div data-chatgpt-selection-message-id="hold-ro-1">
            <div data-markdown-text-style="assistant-message">
              <h2>冒泡排序连续测量</h2>
              <div data-client-defined-widget="learning_block">
                <div id="hold-ro-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;">
                  <div id="hold-ro-stage" class="learning-block-wide-playback" style="width:100%;background:#fff;"></div>
                  <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Continuous hold caption</span></div></div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
      const holdTurn = document.getElementById("hold-ro-turn");
      const holdWidget = document.getElementById("hold-ro-widget");
      const holdStage = document.getElementById("hold-ro-stage");
      const ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          if (!holdStage.children.length) {
            holdStage.innerHTML = `<div role="img" data-sort-bar-visualization="true" aria-label="Bubble sort continuous hold" style="width:${Math.floor(w - 32)}px;height:120px;padding:12px;"><div style="width:44px;height:68px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;">5</div></div>`;
          }
        } else if (holdStage.children.length) {
          holdStage.innerHTML = "";
        }
      });
      ro.observe(holdWidget);
      await new Promise((r) => setTimeout(r, 40));

      const transitions = [];
      let prevHeld = holdTurn.classList.contains("cgqa-offscreen-measure-host");
      const classObserver = new MutationObserver(() => {
        const nowHeld = holdTurn.classList.contains("cgqa-offscreen-measure-host");
        if (nowHeld !== prevHeld) {
          transitions.push(nowHeld ? "enter" : "leave");
          prevHeld = nowHeld;
        }
      });
      classObserver.observe(holdTurn, { attributes: true, attributeFilter: ["class"] });

      let heldBeforeCapture = false;
      let heldAfterCapture = false;
      let callbackHydratedFlag = false;
      let capturedRecord = null;
      const didHydrate = await CGQAChatGPTDom.hydrateInteractiveWidgets(holdTurn, (hydrated) => {
        callbackHydratedFlag = hydrated;
        heldBeforeCapture = holdTurn.classList.contains("cgqa-offscreen-measure-host");
        capturedRecord = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0] || null;
        heldAfterCapture = holdTurn.classList.contains("cgqa-offscreen-measure-host");
      });
      classObserver.takeRecords().forEach(() => {
        const nowHeld = holdTurn.classList.contains("cgqa-offscreen-measure-host");
        if (nowHeld !== prevHeld) {
          transitions.push(nowHeld ? "enter" : "leave");
          prevHeld = nowHeld;
        }
      });
      classObserver.disconnect();
      const releasedAfterHold = !holdTurn.classList.contains("cgqa-offscreen-measure-host")
        && holdTurn.classList.contains("cgqa-main-turn-hidden");

      // Wait for ResizeObserver to unmount the hidden stage again, then verify a 2nd refresh hydration
      // (already in hydratedLearningBlocks) ALSO holds continuously with strictly ["enter", "leave"]
      await new Promise((r) => setTimeout(r, 40));
      const secondTransitions = [];
      let prevHeld2 = holdTurn.classList.contains("cgqa-offscreen-measure-host");
      const classObserver2 = new MutationObserver(() => {
        const nowHeld = holdTurn.classList.contains("cgqa-offscreen-measure-host");
        if (nowHeld !== prevHeld2) {
          secondTransitions.push(nowHeld ? "enter" : "leave");
          prevHeld2 = nowHeld;
        }
      });
      classObserver2.observe(holdTurn, { attributes: true, attributeFilter: ["class"] });
      let secondCapturedHasSvg = false;
      const didRehydrate = await CGQAChatGPTDom.hydrateInteractiveWidgets(holdTurn, () => {
        const rec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0];
        secondCapturedHasSvg = Boolean(rec && rec.html.includes("<svg"));
      });
      classObserver2.takeRecords().forEach(() => {
        const nowHeld = holdTurn.classList.contains("cgqa-offscreen-measure-host");
        if (nowHeld !== prevHeld2) {
          secondTransitions.push(nowHeld ? "enter" : "leave");
          prevHeld2 = nowHeld;
        }
      });
      classObserver2.disconnect();

      // Verify onReady throwing still cleans up offscreen-measure-host in finally
      let caughtCallbackError = false;
      try {
        await CGQAChatGPTDom.hydrateInteractiveWidgets(holdTurn, () => {
          throw new Error("Simulated capture failure");
        });
      } catch (_err) {
        caughtCallbackError = true;
      }
      const releasedAfterError = !holdTurn.classList.contains("cgqa-offscreen-measure-host")
        && holdTurn.classList.contains("cgqa-main-turn-hidden");

      // Verify lease isolation across Spotlight clearOffscreenMeasureHost:
      // Call A enters -> Spotlight opens (clears) & closes -> Call B enters -> Call A exits -> Call B must KEEP its lease!
      let releaseCallA = null;
      let callAEntered = null;
      const callAEnteredPromise = new Promise((resolve) => { callAEntered = resolve; });
      const callAPromise = CGQAChatGPTDom.hydrateInteractiveWidgets(holdTurn, async () => {
        callAEntered();
        await new Promise((resolve) => { releaseCallA = resolve; });
      });
      await callAEnteredPromise;
      CGQAChatGPTDom.openInteractiveWidget(holdTurn, { widgetIndex: 0 });
      CGQAChatGPTDom.closeInteractiveWidgetSpotlight();
      let releaseCallB = null;
      let callBEntered = null;
      const callBEnteredPromise = new Promise((resolve) => { callBEntered = resolve; });
      let callBStillHeldAfterCallAExits = false;
      const callBPromise = CGQAChatGPTDom.hydrateInteractiveWidgets(holdTurn, async () => {
        callBEntered();
        await new Promise((resolve) => { releaseCallB = resolve; });
        callBStillHeldAfterCallAExits = holdTurn.classList.contains("cgqa-offscreen-measure-host");
      });
      await callBEnteredPromise;
      releaseCallA();
      await callAPromise;
      const callBHeldWhileActive = holdTurn.classList.contains("cgqa-offscreen-measure-host");
      releaseCallB();
      await callBPromise;
      const leaseReleasedAfterBoth = !holdTurn.classList.contains("cgqa-offscreen-measure-host")
        && holdTurn.classList.contains("cgqa-main-turn-hidden");
      ro.disconnect();

      // Verify Pattern 2 ResizeObserver widgets:
      // (a) collapsed 0x0/display:none [data-sort-bar-visualization] inside padded text-bearing stage -> detected by hasHydratedWidgetStage
      // (b) narrow-width (80px) RO widget that stays mounted & measurable -> re-hydrated to wide SVG via { force: true }
      // (c) ancestor .cgqa-main-turn-hidden host resolved when targetTurn is an inner child wrapper
      document.querySelector("#fixture").innerHTML = `
        <div id="p2-hidden-ancestor" class="cgqa-main-turn-hidden">
          <div id="p2-inner-turn" data-chatgpt-search-message-ids="p2-ro-1">
            <div data-chatgpt-selection-message-id="p2-ro-1">
              <div data-markdown-text-style="assistant-message">
                <div data-client-defined-widget="learning_block">
                  <div id="p2-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:100%;background:#fff;">
                    <div id="p2-stage" class="learning-block-wide-playback" style="width:100%;padding:12px;background:#fff;">
                      <div style="font-size:12px;color:#111;">Pass 1</div>
                      <div id="p2-vis" role="img" data-sort-bar-visualization="true" style="display:none;width:0px;height:0px;"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
      const p2Ancestor = document.getElementById("p2-hidden-ancestor");
      const p2InnerTurn = document.getElementById("p2-inner-turn");
      const p2Widget = document.getElementById("p2-widget");
      const p2Vis = document.getElementById("p2-vis");
      let p2Mode = "collapse";
      const p2Ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || 0;
        if (w >= 300) {
          p2Vis.style.display = "block";
          p2Vis.style.width = `${Math.floor(w - 40)}px`;
          p2Vis.style.height = "90px";
          p2Vis.innerHTML = `<div style="width:${Math.floor(w - 60)}px;height:54px;border:2px solid rgb(2,133,255);">WIDE_${Math.floor(w)}</div>`;
        } else if (p2Mode === "collapse") {
          p2Vis.style.display = "none";
          p2Vis.style.width = "0px";
          p2Vis.style.height = "0px";
          p2Vis.innerHTML = "";
        } else {
          p2Vis.style.display = "block";
          p2Vis.style.width = "80px";
          p2Vis.style.height = "40px";
          p2Vis.innerHTML = `<div style="width:60px;height:30px;border:2px solid rgb(2,133,255);">NARROW</div>`;
        }
      });
      p2Ro.observe(p2Widget);
      await new Promise((r) => setTimeout(r, 40));

      let p2FirstSvg = "";
      await CGQAChatGPTDom.hydrateInteractiveWidgets(p2InnerTurn, () => {
        p2FirstSvg = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0]?.html || "";
      });
      await new Promise((r) => setTimeout(r, 40));
      let p2CollapsedRehydrated = false;
      let p2CollapsedSvg = "";
      p2CollapsedRehydrated = await CGQAChatGPTDom.hydrateInteractiveWidgets(p2InnerTurn, () => {
        p2CollapsedSvg = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0]?.html || "";
      });
      // Switch RO to narrow-but-measurable mode, let it shrink while hidden, then verify { force: true } restores wide layout!
      p2Mode = "narrow";
      await new Promise((r) => setTimeout(r, 40));
      let p2ForcedHydrated = false;
      let p2ForcedSvg = "";
      p2ForcedHydrated = await CGQAChatGPTDom.hydrateInteractiveWidgets(p2InnerTurn, () => {
        p2ForcedSvg = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0]?.html || "";
      }, { force: true });
      const p2ReleasedClean = !p2Ancestor.classList.contains("cgqa-offscreen-measure-host")
        && p2Ancestor.classList.contains("cgqa-main-turn-hidden");
      p2Ro.disconnect();

      // 2. @container CSS parity for normalizeLearningBlocks(format="text" vs "html") in hidden turn
      document.querySelector("#fixture").innerHTML = `
        <style>
          #cq-hidden-widget { container-type: inline-size; width: 100%; }
          #cq-hidden-widget .cq-wide-caption { display: none; }
          #cq-hidden-widget .cq-narrow-caption { display: block; }
          #cq-hidden-widget .cq-radio-wide { background-color: transparent; }
          @container (min-width: 300px) {
            #cq-hidden-widget .cq-wide-caption { display: block; }
            #cq-hidden-widget .cq-narrow-caption { display: none; }
            #cq-hidden-widget .cq-radio-wide { background-color: rgb(252, 252, 252); }
          }
        </style>
        <div id="cq-hidden-turn" class="cgqa-main-turn-hidden" data-chatgpt-search-message-ids="cq-hidden-1">
          <div data-chatgpt-selection-message-id="cq-hidden-1">
            <div data-markdown-text-style="assistant-message">
              <p>容器查询一致性前文说明段落，用于验证正文提取与控件摘要同步。</p>
              <div data-client-defined-widget="learning_block">
                <div id="cq-hidden-widget" data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="background:#fff;">
                  <div class="learning-block-wide-playback" style="width:420px;padding:12px;background:#fff;">
                    <div role="img" data-sort-bar-visualization="true" style="width:380px;height:80px;">
                      <div style="width:40px;height:50px;border:2px solid rgb(2,133,255);">3</div>
                    </div>
                  </div>
                  <div class="caption-panel">
                    <div class="caption-text cq-wide-caption"><span data-learning-block-caption-line="">Wide container caption</span></div>
                    <div class="caption-text cq-narrow-caption"><span data-learning-block-caption-line="">Narrow container caption</span></div>
                  </div>
                  <div class="control-panel">
                    <div data-input-selector-group="true">
                      <div>
                        <div data-input-selector-variable="true">Input</div>
                        <div role="radiogroup">
                          <button type="button" role="radio" class="cq-radio-wide"><span>Mixed</span></button>
                          <button type="button" role="radio"><span>Sorted</span></button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <p>容器查询一致性后文总结段落，用于验证 omitLearningBlocks 路径。</p>
            </div>
          </div>
        </div>`;

      const cqRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })[0];
      const cqTurn = document.getElementById("cq-hidden-turn");
      return {
        continuousHold: {
          didHydrate,
          callbackHydratedFlag,
          heldBeforeCapture,
          heldAfterCapture,
          capturedHasSvg: Boolean(capturedRecord && capturedRecord.html.includes("<svg")),
          transitions,
          releasedAfterHold,
          didRehydrate,
          secondCapturedHasSvg,
          secondTransitions,
          caughtCallbackError,
          releasedAfterError,
          callBHeldWhileActive,
          callBStillHeldAfterCallAExits,
          leaseReleasedAfterBoth,
          p2FirstHasWide: p2FirstSvg.includes("WIDE_"),
          p2CollapsedRehydrated,
          p2CollapsedHasWide: p2CollapsedSvg.includes("WIDE_"),
          p2ForcedHydrated,
          p2ForcedHasWide: p2ForcedSvg.includes("WIDE_") && !p2ForcedSvg.includes("NARROW"),
          p2ReleasedClean
        },
        containerQuery: {
          text: cqRec?.text || "",
          html: CGQASanitize.sanitizeMessageHtml(cqRec?.html || ""),
          proseOutsideWidgets: cqRec?.proseOutsideWidgets || "",
          hiddenRestored: cqTurn.classList.contains("cgqa-main-turn-hidden") && !cqTurn.classList.contains("cgqa-offscreen-measure-host")
        }
      };
    });

    assert.equal(continuousHoldAndContainerCases.continuousHold.didHydrate, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.callbackHydratedFlag, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.heldBeforeCapture, true, "offscreen host must be held before final capture inside onReady");
    assert.equal(continuousHoldAndContainerCases.continuousHold.heldAfterCapture, true, "offscreen host must stay held after final capture inside onReady");
    assert.equal(continuousHoldAndContainerCases.continuousHold.capturedHasSvg, true, "continuous-hold capture must produce hydrated SVG");
    assert.deepEqual(continuousHoldAndContainerCases.continuousHold.transitions, ["enter", "leave"], "offscreen host must enter once and leave once with zero gap between hydration and capture");
    assert.equal(continuousHoldAndContainerCases.continuousHold.releasedAfterHold, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.didRehydrate, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.secondCapturedHasSvg, true, "re-hydration capture on previously hydrated RO widget must produce SVG");
    assert.deepEqual(continuousHoldAndContainerCases.continuousHold.secondTransitions, ["enter", "leave"], "re-hydration must also enter once and leave once with zero pre-check toggle");
    assert.equal(continuousHoldAndContainerCases.continuousHold.caughtCallbackError, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.releasedAfterError, true, "offscreen host must release cleanly even when onReady throws");
    assert.equal(continuousHoldAndContainerCases.continuousHold.callBHeldWhileActive, true, "stale hydration finally after Spotlight clearOffscreenMeasureHost must NEVER revoke a newer hydration lease");
    assert.equal(continuousHoldAndContainerCases.continuousHold.callBStillHeldAfterCallAExits, true, "newer hydration callback must keep offscreen host held after stale caller exits");
    assert.equal(continuousHoldAndContainerCases.continuousHold.leaseReleasedAfterBoth, true);
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2FirstHasWide, true, "ancestor hidden host + Pattern 2 RO widget must hydrate to wide SVG");
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2CollapsedRehydrated, true, "0x0 display:none visualization inside text-bearing stage must be detected as unhydrated");
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2CollapsedHasWide, true, "collapsed Pattern 2 RO widget must re-hydrate to wide SVG");
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2ForcedHydrated, true, "force:true must re-hydrate narrow-mounted RO widget");
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2ForcedHasWide, true, "force:true capture must render wide SVG instead of stale narrow layout");
    assert.equal(continuousHoldAndContainerCases.continuousHold.p2ReleasedClean, true);

    assert.ok(continuousHoldAndContainerCases.containerQuery.text.includes("Wide container caption"), "format=text must evaluate @container rules inside withMeasuredLearningBlock");
    assert.equal(continuousHoldAndContainerCases.containerQuery.text.includes("Narrow container caption"), false, "format=text must not evaluate hidden width-0 @container narrow fallback");
    assert.ok(continuousHoldAndContainerCases.containerQuery.text.includes("Input: Mixed"), "format=text control summary must see measured @container radio highlight");
    assert.ok(continuousHoldAndContainerCases.containerQuery.html.includes("Wide container caption") && continuousHoldAndContainerCases.containerQuery.html.includes("Input: Mixed"));
    assert.equal(continuousHoldAndContainerCases.containerQuery.html.includes("Narrow container caption"), false);
    assert.equal(continuousHoldAndContainerCases.containerQuery.proseOutsideWidgets.includes("Wide container caption"), false, "omitLearningBlocks fast path must still omit learning block content");
    assert.equal(continuousHoldAndContainerCases.containerQuery.hiddenRestored, true);
    console.log("PASS continuous-hold hydrateInteractiveWidgets(turn, onReady) zero-gap capture, lease isolation, Pattern 2 RO hydration, and @container hidden-turn text/html parity");

    // Verify KaTeX .katex-mathml / <annotation>\text{了解更多}</annotation> and tiny unhydrated stubs
    // NEVER produce giant SVG banners, AND IntersectionObserver-mounted hidden Bubble Sort widgets
    // hydrate cleanly because .cgqa-offscreen-measure-host intersects the viewport at left:0; top:0.
    const katexAndIoCase = await page.evaluate(async () => {
      const fixtureRoot = document.querySelector("#fixture");
      fixtureRoot.innerHTML = `
        <div id="turn-katex-stub" data-chatgpt-search-message-ids="katex-stub-1" class="cgqa-main-turn-hidden">
          <div data-chatgpt-selection-message-id="katex-stub-1">
            <div data-markdown-text-style="assistant-message">
              <h2>排序过程演示</h2>
              <div id="katex-stub-shell" data-client-defined-widget="learning_block">
                <div style="width:92px;height:24px;">
                  <span class="katex">
                    <span class="katex-mathml" style="position:absolute;clip:rect(1px, 1px, 1px, 1px);width:1px;height:1px;overflow:hidden;"><math><semantics><mrow><mtext>了解更多</mtext></mrow><annotation encoding="application/x-tex">\\text{了解更多}</annotation></semantics></math></span>
                    <span class="katex-html">了解更多</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="turn-io-bubble" data-chatgpt-search-message-ids="io-bubble-1" class="cgqa-main-turn-hidden">
          <div data-chatgpt-selection-message-id="io-bubble-1">
            <div data-markdown-text-style="assistant-message">
              <h2>排序过程演示</h2>
              <div id="io-bubble-shell" data-client-defined-widget="learning_block">
                <div style="width:92px;height:24px;"><span>了解更多</span></div>
              </div>
            </div>
          </div>
        </div>`;

      const stubRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })
        .find((r) => r.turn?.id === "turn-katex-stub");
      const stubHtml = CGQASanitize.sanitizeMessageHtml(stubRec?.html || "");

      const ioTurn = document.getElementById("turn-io-bubble");
      const ioShell = document.getElementById("io-bubble-shell");
      let ioFired = 0;
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            ioFired += 1;
            ioShell.innerHTML = `
              <div data-learning-block="true" data-conversation-learning-type="BUBBLE_SORT" style="width:460px;background:#fff;">
                <div class="learning-block-wide-playback" style="width:440px;padding:16px;background:rgb(255,255,255);">
                  <div role="img" data-sort-bar-visualization="true" style="width:400px;height:120px;">
                    <div style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Compare 5 and 2 → swap</div>
                    <span class="katex-mathml" style="position:absolute;clip:rect(1px, 1px, 1px, 1px);width:1px;height:1px;overflow:hidden;"><math><semantics><annotation>\\text{了解更多}</annotation></semantics></math></span>
                    <div style="width:48px;height:64px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;background:color(srgb 0.00784314 0.521569 1 / 0.18);">5</div>
                  </div>
                </div>
                <div class="caption-panel"><div class="caption-text"><span data-learning-block-caption-line="">Swap</span></div></div>
              </div>`;
          }
        }
      });
      io.observe(ioShell);

      let hydratedHtml = "";
      let svgWidthAttr = "";
      await CGQAChatGPTDom.hydrateInteractiveWidgets(ioTurn, () => {
        const rec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })
          .find((r) => r.turn?.id === "turn-io-bubble");
        hydratedHtml = CGQASanitize.sanitizeMessageHtml(rec?.html || "");
        const box = document.createElement("div");
        box.innerHTML = hydratedHtml;
        svgWidthAttr = box.querySelector(".cgqa-rich-widget-stage svg")?.getAttribute("width") || "";
      }, { force: true });
      io.disconnect();

      return {
        stubHasSvg: stubHtml.includes("<svg"),
        stubHasPlaceholder: stubHtml.includes("cgqa-rich-placeholder"),
        stubLeaksLatex: stubHtml.includes("\\text{"),
        ioFired,
        hydratedHasSvg: hydratedHtml.includes("<svg"),
        hydratedHasType: hydratedHtml.includes('data-cgqa-widget-type="BUBBLE_SORT"'),
        hydratedHasSwap: hydratedHtml.includes("Compare 5 and 2"),
        hydratedLeaksLatex: hydratedHtml.includes("\\text{"),
        svgWidthAttr
      };
    });

    assert.equal(katexAndIoCase.stubHasSvg, false, "tiny unhydrated '了解更多' stub must NOT become an upscaled SVG");
    assert.equal(katexAndIoCase.stubHasPlaceholder, true, "unhydrated stub must cleanly fall back to placeholder");
    assert.equal(katexAndIoCase.stubLeaksLatex, false, "KaTeX <annotation>\\text{了解更多}</annotation> must never leak into SVG");
    assert.ok(katexAndIoCase.ioFired >= 1, "viewport-intersecting offscreen host must trigger IntersectionObserver");
    assert.equal(katexAndIoCase.hydratedHasSvg, true, "IntersectionObserver-mounted Bubble Sort must produce crisp SVG");
    assert.equal(katexAndIoCase.hydratedHasType, true);
    assert.equal(katexAndIoCase.hydratedHasSwap, true);
    assert.equal(katexAndIoCase.hydratedLeaksLatex, false, "KaTeX .katex-mathml inside active stage must be skipped");
    assert.ok(Number(katexAndIoCase.svgWidthAttr) >= 400, "emitted SVG must carry explicit natural width to prevent upscaling");
    console.log("PASS KaTeX annotation/tiny-stub rejection, natural SVG width, and IntersectionObserver hidden-turn Bubble Sort hydration");

    // Interactive widget remote control driver (control extraction, button/radio/play/pause, and 3-tier slider control)
    const remoteControlCase = await page.evaluate(async () => {
      document.querySelector("#fixture").innerHTML = `
        <div id="turn-live-controls" data-chatgpt-search-message-ids="ctrl-1" class="cgqa-main-turn-hidden">
          <div data-chatgpt-selection-message-id="ctrl-1">
            <div data-markdown-text-style="assistant-message">
              <h2>排序过程演示</h2>
              <div data-client-defined-widget="learning_block">
                <div id="live-ctrl-block" data-learning-block="true" data-conversation-component="learning" data-conversation-learning-type="BUBBLE_SORT" style="width:474px;background:#fff;border-radius:24px;">
                  <div class="learning-block-wide-playback" style="position:relative;width:473px;padding:20px;box-sizing:border-box;background:rgb(255,255,255);">
                    <div id="live-ctrl-stage" role="img" data-sort-bar-visualization="true" style="width:425px;height:140px;">
                      <div id="live-ctrl-headline" style="font-size:12px;font-weight:600;color:rgb(13,13,13);">Mode: Mixed | Step 1</div>
                      <div id="live-ctrl-bar" style="width:48px;height:48px;margin-top:12px;border:2px solid rgb(2,133,255);border-radius:6px 6px 0 0;background:color(srgb 0.00784314 0.521569 1 / 0.18);">1</div>
                    </div>
                  </div>
                  <div class="caption-panel">
                    <div class="caption-text"><span id="live-ctrl-caption" data-learning-block-caption-line="">Step 1 caption</span></div>
                  </div>
                  <div class="control-panel">
                    <div data-input-selector-group="true">
                      <div>
                        <div data-input-selector-variable="true">Input</div>
                        <div role="radiogroup">
                          <button id="ctrl-radio-mixed" type="button" role="radio" aria-checked="true">Mixed</button>
                          <button id="ctrl-radio-sorted" type="button" role="radio" aria-checked="false">Sorted</button>
                        </div>
                      </div>
                      <div>
                        <div data-input-selector-variable="true">Sorting step</div>
                        <div><input id="ctrl-step-input" type="text" aria-label="Sorting step" value="1"></div>
                        <div>
                          <span id="ctrl-slider-track" data-input-selector-slider="true" style="display:block;width:200px;height:20px;position:relative;">
                            <span id="ctrl-slider-thumb" role="slider" aria-label="Sorting step" aria-valuemin="1" aria-valuemax="10" aria-valuenow="1" style="display:block;width:20px;height:20px;"></span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div role="group" aria-label="Bubble sort actions">
                      <button id="ctrl-btn-shuffle" type="button">Shuffle</button>
                      <button id="ctrl-btn-play" type="button">Play</button>
                      <button id="ctrl-btn-step" type="button">Step</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>`;

      const turn = document.getElementById("turn-live-controls");
      const headline = document.getElementById("live-ctrl-headline");
      const bar = document.getElementById("live-ctrl-bar");
      const caption = document.getElementById("live-ctrl-caption");
      const input = document.getElementById("ctrl-step-input");
      const track = document.getElementById("ctrl-slider-track");
      const thumb = document.getElementById("ctrl-slider-thumb");
      const btnShuffle = document.getElementById("ctrl-btn-shuffle");
      const btnPlay = document.getElementById("ctrl-btn-play");
      const btnStep = document.getElementById("ctrl-btn-step");
      const radioMixed = document.getElementById("ctrl-radio-mixed");
      const radioSorted = document.getElementById("ctrl-radio-sorted");

      let mode = "Mixed";
      let step = 1;
      let playing = false;
      let sliderMode = "input"; // "input" -> "keyboard" -> "pointer"
      let inputSawFocusIn = false;

      const syncUi = () => {
        headline.textContent = `Mode: ${mode} | Step ${step}`;
        bar.textContent = String(step);
        bar.style.height = `${24 + step * 10}px`;
        caption.textContent = `Step ${step} caption`;
        input.value = String(step);
        thumb.setAttribute("aria-valuenow", String(step));
        btnPlay.textContent = playing ? "Pause" : "Play";
        radioMixed.setAttribute("aria-checked", mode === "Mixed" ? "true" : "false");
        radioSorted.setAttribute("aria-checked", mode === "Sorted" ? "true" : "false");
      };

      radioMixed.addEventListener("click", () => { mode = "Mixed"; syncUi(); });
      radioSorted.addEventListener("click", () => { mode = "Sorted"; syncUi(); });
      btnShuffle.addEventListener("click", () => { step = 1; syncUi(); });
      btnStep.addEventListener("click", () => { step = Math.min(10, step + 1); syncUi(); });
      btnPlay.addEventListener("click", () => { playing = !playing; syncUi(); });

      input.addEventListener("focusin", () => { inputSawFocusIn = true; });
      input.addEventListener("change", () => {
        if (sliderMode !== "input") return;
        const parsed = Number(input.value);
        if (Number.isFinite(parsed)) {
          step = Math.max(1, Math.min(10, Math.round(parsed)));
          syncUi();
        }
      });
      thumb.addEventListener("keydown", (e) => {
        if (sliderMode !== "keyboard") return;
        if (e.key === "ArrowRight") step = Math.min(10, step + 1);
        else if (e.key === "ArrowLeft") step = Math.max(1, step - 1);
        else if (e.key === "Home") step = 1;
        else if (e.key === "End") step = 10;
        syncUi();
      });
      track.addEventListener("pointerdown", (e) => {
        if (sliderMode !== "pointer") return;
        // Real Radix UI calls setPointerCapture(e.pointerId) which throws on synthetic PointerEvent unless guarded!
        track.setPointerCapture(e.pointerId);
        const rect = track.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - (rect.left + 10)) / Math.max(1, rect.width - 20)));
        step = Math.max(1, Math.min(10, Math.round(1 + ratio * 9)));
        syncUi();
      });

      const initialRec = CGQAChatGPTDom.getAssistantMessageRecords(null, { mode: "final" })
        .find((r) => r.turn === turn);
      const initialClean = CGQASanitize.sanitizeMessageHtml(initialRec?.html || "");
      const initialBox = document.createElement("div");
      initialBox.innerHTML = initialClean;
      const initialControls = [...initialBox.querySelectorAll(".cgqa-rich-widget-control")].map((el) => ({
        kind: el.getAttribute("data-cgqa-control-kind"),
        label: el.getAttribute("data-cgqa-control-label") || "",
        value: el.getAttribute("data-cgqa-control-value") || "",
        min: el.getAttribute("data-cgqa-control-min") || "",
        max: el.getAttribute("data-cgqa-control-max") || "",
        options: [...el.querySelectorAll(".cgqa-rich-widget-option")].map((o) => ({
          label: o.getAttribute("data-cgqa-option-label"),
          selected: o.getAttribute("data-cgqa-option-selected") === "true"
        }))
      }));

      // 1. Click Step button
      const afterStep = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "action", controlIndex: 0, optionIndex: 2, optionLabel: "Step" });
      // 2. Click Sorted radio
      const afterRadio = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "radio", controlIndex: 0, optionIndex: 1, optionLabel: "Sorted" });
      // 3. Tier 1 slider (controlled input)
      const afterTier1 = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "slider", controlIndex: 0, value: "6" });
      // 4. Tier 2 slider (Radix keyboard)
      sliderMode = "keyboard";
      const afterTier2 = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "slider", controlIndex: 0, value: "9" });
      // 5. Tier 3 slider (guarded pointerdown with setPointerCapture)
      sliderMode = "pointer";
      const afterTier3 = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "slider", controlIndex: 0, value: "3" });
      // 6. Play -> Pause -> pauseInteractiveWidget
      const afterPlay = await CGQAChatGPTDom.interactInteractiveWidget(turn, { widgetIndex: 0 }, { kind: "action", controlIndex: 0, optionIndex: 1, optionLabel: "Play" });
      const pausedOk = CGQAChatGPTDom.pauseInteractiveWidget(turn, { widgetIndex: 0 });
      const afterPauseSnap = CGQAChatGPTDom.captureInteractiveWidgetSnapshot(turn, { widgetIndex: 0 });
      // 7. stepInteractiveWidget (including async 90ms delayed commit like real ChatGPT DIL runner) & observeInteractiveWidgetMutations
      let obsHits = 0;
      const stopObs = CGQAChatGPTDom.observeInteractiveWidgetMutations(turn, { widgetIndex: 0 }, () => { obsHits += 1; });
      const stepRes = await CGQAChatGPTDom.stepInteractiveWidget(turn, { widgetIndex: 0 });
      stopObs();
      const obsBeforeAfterStop = obsHits;
      // Simulate real ChatGPT async 90ms delayed Step response (longer than 1 rAF!)
      let asyncDelayActive = true;
      btnStep.addEventListener("click", (event) => {
        if (!asyncDelayActive) return;
        event.stopImmediatePropagation();
        setTimeout(() => {
          step = Math.min(10, step + 1);
          syncUi();
        }, 90);
      }, true);
      const asyncStepRes = await CGQAChatGPTDom.stepInteractiveWidget(turn, { widgetIndex: 0 });
      asyncDelayActive = false;

      return {
        initialControls,
        initialTextLeaksShuffle: initialBox.textContent.includes("Shuffle"),
        afterStepOk: afterStep.ok,
        afterStepHtml: afterStep.widgetHtml,
        afterRadioHtml: afterRadio.widgetHtml,
        inputSawFocusIn,
        afterTier1Html: afterTier1.widgetHtml,
        afterTier2Html: afterTier2.widgetHtml,
        afterTier3Html: afterTier3.widgetHtml,
        afterPlayPlaying: afterPlay.playing,
        afterPlayHasPause: afterPlay.widgetHtml.includes('data-cgqa-option-label="Pause"') && afterPlay.widgetHtml.includes('data-cgqa-option-playing="true"'),
        pausedOk,
        afterPausePlaying: afterPauseSnap.playing,
        stepAdvanced: Boolean(stepRes && stepRes.ok && stepRes.advanced && stepRes.widgetHtml.includes("Step 4")),
        asyncStepAdvanced: Boolean(asyncStepRes && asyncStepRes.ok && asyncStepRes.advanced && asyncStepRes.widgetHtml.includes("Step 5")),
        obsFired: obsBeforeAfterStop > 0,
        obsStoppedCleanly: obsHits === obsBeforeAfterStop,
        hiddenTurnCleanedUp: !turn.classList.contains("cgqa-offscreen-measure-host")
      };
    });

    assert.equal(remoteControlCase.initialControls.length, 3, "must extract radiogroup, slider, and actions controls");
    assert.equal(remoteControlCase.initialControls[0].kind, "radiogroup");
    assert.equal(remoteControlCase.initialControls[1].kind, "slider");
    assert.equal(remoteControlCase.initialControls[1].min, "1");
    assert.equal(remoteControlCase.initialControls[1].max, "10");
    assert.equal(remoteControlCase.initialControls[2].kind, "actions");
    assert.equal(remoteControlCase.initialTextLeaksShuffle, false, "control descriptors must not leak action labels into textContent");
    assert.equal(remoteControlCase.afterStepOk, true);
    assert.ok(remoteControlCase.afterStepHtml.includes("Step 2"), "clicking Step on hidden turn must advance stage SVG");
    assert.ok(remoteControlCase.afterRadioHtml.includes("Mode: Sorted"), "clicking Sorted radio must update widget stage");
    assert.equal(remoteControlCase.inputSawFocusIn, true, "Tier 1 controlled input driver must fire synthetic focusin without stealing focus");
    assert.ok(remoteControlCase.afterTier1Html.includes("Step 6"), "Tier 1 controlled input must set slider to step 6");
    assert.ok(remoteControlCase.afterTier2Html.includes("Step 9"), "Tier 2 Radix slider keyboard fallback must advance to step 9");
    assert.ok(remoteControlCase.afterTier3Html.includes("Step 3"), "Tier 3 guarded pointer track fallback must set slider to step 3 without setPointerCapture error");
    assert.equal(remoteControlCase.afterPlayPlaying, true, "clicking Play must report playing: true");
    assert.equal(remoteControlCase.afterPlayHasPause, true, "playing state must emit Pause playing option");
    assert.equal(remoteControlCase.pausedOk, true, "pauseInteractiveWidget must pause active widget");
    assert.equal(remoteControlCase.afterPausePlaying, false, "widget must report playing: false after pauseInteractiveWidget");
    assert.equal(remoteControlCase.stepAdvanced, true, "stepInteractiveWidget must advance Bubble Sort cleanly");
    assert.equal(remoteControlCase.asyncStepAdvanced, true, "stepInteractiveWidget must wait for async 90ms delayed Step DOM commits instead of aborting after 1 rAF");
    assert.equal(remoteControlCase.obsFired, true, "observeInteractiveWidgetMutations must observe stage updates");
    assert.equal(remoteControlCase.obsStoppedCleanly, true, "observeInteractiveWidgetMutations cleanup must disconnect observer");
    assert.equal(remoteControlCase.hiddenTurnCleanedUp, true, "offscreen measure host class must be cleaned up after interactions");
    console.log("PASS learning_block remote control extraction, button/radio/play/pause, async 90ms step/observer helpers, and 3-tier slider driver on hidden turn");

    // Verify codex-web Spotlight inside a scrolled main.thread-scroll-container + hidden shell +
    // will-change/translate ancestors preserves scrollTop (zero overflow:visible reset), remains
    // centered & clickable, and auto-closes cleanly if the virtualizer unmounts the turn.
    const codexSpotlightCase = await page.evaluate(async () => {
      document.querySelector("#fixture").innerHTML = `
        <div id="app-shell-row" style="position:relative;isolation:isolate;height:520px;width:520px;">
          <main id="codex-scroller" class="thread-scroll-container" style="height:520px;width:520px;overflow-y:auto;overflow-x:hidden;position:relative;">
            <div id="codex-track" class="relative shrink-0" style="height:1850px;">
              <div id="codex-win" class="flex flex-col" style="display:flex;flex-direction:column;">
                <div style="height:1800px;contain:size;overflow-y:clip;">
                  <div data-turn-key="vis-0" style="height:1800px;background:#f8fafc;">Top visible turn</div>
                </div>
                <div id="codex-hidden-shell" data-cgqa-hidden-turn-shell="true" style="height:1.33333px;margin-top:12px;contain:size;overflow-y:clip;">
                  <div data-turn-key="hid-merge">
                    <div id="codex-willchange-wrap" style="will-change:transform;translate:0px 0px;">
                      <div id="codex-merge-turn" class="cgqa-main-turn-hidden" data-cgqa-hidden-turn="true" data-chatgpt-search-message-ids="merge-a1">
                        <div data-chatgpt-selection-message-id="merge-a1">
                          <div data-client-defined-widget="learning_block" style="container-type:inline-size;">
                            <div id="codex-merge-widget" data-learning-block="true" data-conversation-learning-type="MERGE_SORT" style="background:#fff;padding:16px;min-height:240px;">
                              <div class="learning-block-wide-playback"><div role="img" aria-label="Merge sort">Merge Sort Stage</div></div>
                              <div class="control-panel"><button id="codex-merge-btn" type="button">Shuffle and restart</button></div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>`;

      const scroller = document.getElementById("codex-scroller");
      const turn = document.getElementById("codex-merge-turn");
      const widget = document.getElementById("codex-merge-widget");
      const btn = document.getElementById("codex-merge-btn");
      scroller.scrollTop = 1200;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const scrollBefore = scroller.scrollTop;
      let scrollEventsDuringOpen = 0;
      scroller.addEventListener("scroll", () => { scrollEventsDuringOpen += 1; });

      const openRes = CGQAChatGPTDom.openInteractiveWidget(turn, { widgetIndex: 0, widgetType: "MERGE_SORT" });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const scrollDuring = scroller.scrollTop;
      const overflowYDuring = getComputedStyle(scroller).overflowY;
      const scrollerUntouched = !scroller.classList.contains("cgqa-widget-spotlight-uncontain");
      const rect = widget.getBoundingClientRect();
      const centered = Math.abs((rect.left + rect.width / 2) - window.innerWidth / 2) < 4
        && Math.abs((rect.top + rect.height / 2) - window.innerHeight / 2) < 4;
      const centerHit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      const clickableAtCenter = Boolean(centerHit && (centerHit === widget || widget.contains(centerHit)));
      let buttonClicks = 0;
      btn.addEventListener("click", () => { buttonClicks += 1; });
      btn.click();

      // Clicking outside on the dim backdrop closes Spotlight cleanly and preserves scrollTop
      document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 8, clientY: 8 }));
      const closedOnBackdropClick = !document.querySelector(".cgqa-widget-spotlight-bar")
        && !document.documentElement.classList.contains("cgqa-widget-spotlight-open")
        && scroller.scrollTop === scrollBefore;

      // Re-open and simulate virtualizer unmounting the hidden shell while Spotlight is open -> must auto-close cleanly!
      CGQAChatGPTDom.openInteractiveWidget(turn, { widgetIndex: 0, widgetType: "MERGE_SORT" });
      document.getElementById("codex-hidden-shell").remove();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const autoClosedOnUnmount = !document.querySelector(".cgqa-widget-spotlight-bar")
        && !document.documentElement.classList.contains("cgqa-widget-spotlight-open")
        && !document.getElementById("app-shell-row").classList.contains("cgqa-widget-spotlight-elevated");

      return {
        ok: Boolean(openRes && openRes.ok),
        scrollPreserved: scrollBefore > 1000 && scrollDuring === scrollBefore,
        scrollEventsDuringOpen,
        overflowYDuring,
        scrollerUntouched,
        centered,
        clickableAtCenter,
        buttonClicks,
        closedOnBackdropClick,
        autoClosedOnUnmount
      };
    });

    assert.deepEqual(codexSpotlightCase, {
      ok: true,
      scrollPreserved: true,
      scrollEventsDuringOpen: 0,
      overflowYDuring: "auto",
      scrollerUntouched: true,
      centered: true,
      clickableAtCenter: true,
      buttonClicks: 1,
      closedOnBackdropClick: true,
      autoClosedOnUnmount: true
    }, "codex-web Spotlight must preserve scroller overflow/scrollTop, neutralize will-change/translate ancestors, stay centered/clickable, close on backdrop click, and auto-close if virtualizer unmounts the turn");
    console.log("PASS codex-web Spotlight: preserved scroller scrollTop, neutralized will-change/translate, centered clickable widget, and auto-cleanup on unmount");
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
