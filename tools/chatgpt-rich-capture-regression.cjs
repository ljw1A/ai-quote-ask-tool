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
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
