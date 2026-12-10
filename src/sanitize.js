(function () {
  "use strict";

  const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const MATH_NAMESPACE = "http://www.w3.org/1998/Math/MathML";
  const ALLOWED_TAGS = new Set([
    "a", "b", "blockquote", "br", "caption", "code", "dd", "details", "div", "dl", "dt", "em",
    "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "li", "ol",
    "p", "pre", "s", "span", "strong", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul"
  ]);
  const SVG_TAGS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "title", "desc"]);
  const MATH_TAGS = new Set([
    "math", "semantics", "mrow", "mi", "mn", "mo", "mtext", "ms", "mspace", "mfrac", "msqrt", "mroot",
    "msup", "msub", "msubsup", "mover", "munder", "munderover", "mmultiscripts", "mprescripts", "none",
    "mtable", "mtr", "mtd", "mlabeledtr", "mstyle", "mphantom", "mpadded", "menclose"
  ]);
  const DROP_TAGS = new Set([
    "script", "style", "template", "iframe", "object", "embed", "link", "meta", "base", "foreignobject",
    "annotation", "annotation-xml", "animate", "animatemotion", "animatetransform", "set"
  ]);
  // Provider drivers normalize host layout into this portable rendering contract.
  const RICH_CLASSES = new Set([
    "cgqa-rich-card", "cgqa-rich-row", "cgqa-rich-grid", "cgqa-rich-list", "cgqa-rich-title",
    "cgqa-rich-text", "cgqa-rich-media", "cgqa-rich-placeholder", "cgqa-rich-math",
    "cgqa-rich-widget", "cgqa-rich-widget-stage", "cgqa-rich-widget-caption",
    "cgqa-rich-widget-meta", "cgqa-rich-widget-summary",
    "cgqa-rich-widget-controls", "cgqa-rich-widget-control", "cgqa-rich-widget-option"
  ]);
  const NUMBER = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?";
  const NUMBER_RE = new RegExp(`^${NUMBER}$`, "i");
  const LENGTH_RE = new RegExp(`^(${NUMBER})(px|em|ex|rem|%|pt)?$`, "i");

  function sanitizeMessageHtml(html) {
    if (!html) {
      return "";
    }
    const template = document.createElement("template");
    template.innerHTML = String(html);
    const container = document.createElement("div");
    Array.from(template.content.childNodes).forEach((node) => appendSanitizedNode(container, node));
    return container.innerHTML.trim();
  }

  function appendSanitizedNode(parent, sourceNode) {
    const sanitized = sanitizeNode(sourceNode);
    if (sanitized) {
      parent.append(sanitized);
    }
  }

  function sanitizeNode(sourceNode) {
    if (sourceNode.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(sourceNode.nodeValue || "");
    }
    if (sourceNode.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }
    const tagName = sourceNode.localName.toLowerCase();
    if (DROP_TAGS.has(tagName)) {
      return null;
    }
    const namespace = sourceNode.namespaceURI;
    const allowed = namespace === SVG_NAMESPACE ? SVG_TAGS : namespace === MATH_NAMESPACE ? MATH_TAGS : ALLOWED_TAGS;
    if (!allowed.has(tagName)) {
      // Unknown SVG/MathML elements must never become HTML integration points.
      if (namespace !== HTML_NAMESPACE) {
        return null;
      }
      const fragment = document.createDocumentFragment();
      Array.from(sourceNode.childNodes).forEach((child) => appendSanitizedNode(fragment, child));
      return fragment;
    }
    if (tagName === "img" && !isSafeImageSource(sourceNode.getAttribute("src") || "")) {
      if (isCitation(sourceNode.parentElement)) {
        return null;
      }
      return createMediaPlaceholder(sourceNode.getAttribute("alt") || sourceNode.getAttribute("title") || "图片暂不可用");
    }
    const safeTag = tagName === "a" && isCitation(sourceNode) && !isHttpUrl(sourceNode.getAttribute("href")?.trim() || "")
      ? "span"
      : tagName;
    const element = namespace === HTML_NAMESPACE ? document.createElement(safeTag) : document.createElementNS(namespace, tagName);
    copySafeClasses(sourceNode, element, safeTag);
    if (namespace === SVG_NAMESPACE) {
      copySvgAttributes(sourceNode, element, tagName);
    } else if (namespace === MATH_NAMESPACE) {
      copyMathAttributes(sourceNode, element, tagName);
    } else {
      copyHtmlAttributes(sourceNode, element, safeTag);
    }
    Array.from(sourceNode.childNodes).forEach((child) => {
      if (namespace === HTML_NAMESPACE || child.nodeType === Node.TEXT_NODE || child.namespaceURI === namespace) {
        appendSanitizedNode(element, child);
      }
    });
    return element;
  }

  function createMediaPlaceholder(text) {
    const placeholder = document.createElement("span");
    placeholder.className = "cgqa-rich-placeholder";
    placeholder.textContent = text;
    return placeholder;
  }

  function isCitation(node) {
    return node?.namespaceURI === HTML_NAMESPACE && node.matches("a.cgqa-rich-citation, span.cgqa-rich-citation");
  }

  function copySafeClasses(source, target, tagName) {
    const classes = (source.getAttribute("class") || "").split(/\s+/)
      .filter((name) => RICH_CLASSES.has(name)
        || name === "cgqa-rich-citation" && isCitation(source)
        || tagName === "code" && /^language-[\w-]+$/.test(name));
    if (classes.length) {
      target.setAttribute("class", [...new Set(classes)].join(" "));
    }
  }

  function copyHtmlAttributes(source, target, tagName) {
    if (tagName === "a") {
      const href = (source.getAttribute("href") || "").trim();
      if (isSafeLinkHref(href)) {
        target.setAttribute("href", href);
        target.setAttribute("target", "_blank");
        target.setAttribute("rel", "noopener noreferrer");
      }
      copyTextAttribute(source, target, "title");
    }
    if (tagName === "img") {
      target.setAttribute("src", source.getAttribute("src").trim());
      target.setAttribute("alt", source.getAttribute("alt") || "");
      copyTextAttribute(source, target, "title");
      copyIntegerAttribute(source, target, "width", 1, 10000);
      copyIntegerAttribute(source, target, "height", 1, 10000);
      target.setAttribute("loading", "lazy");
      target.setAttribute("decoding", "async");
      target.setAttribute("referrerpolicy", "no-referrer");
    }
    if (tagName === "td" || tagName === "th") {
      copyIntegerAttribute(source, target, "colspan", 1, 999);
      copyIntegerAttribute(source, target, "rowspan", 1, 999);
      copyEnumAttribute(source, target, "align", ["left", "center", "right"]);
    }
    if (tagName === "th") {
      copyEnumAttribute(source, target, "scope", ["row", "col", "rowgroup", "colgroup"]);
    }
    if (tagName === "ol") {
      copyIntegerAttribute(source, target, "start", -99999, 99999);
      copyEnumAttribute(source, target, "type", ["1", "a", "A", "i", "I"]);
    }
    if (tagName === "li") {
      copyIntegerAttribute(source, target, "value", -99999, 99999);
    }
    if (tagName === "details" && source.hasAttribute("open")) {
      target.setAttribute("open", "");
    }
    if (tagName === "div" && source.classList && source.classList.contains("cgqa-rich-widget")) {
      copyIntegerAttribute(source, target, "data-cgqa-widget-index", 0, 99);
      copyValidatedAttribute(source, target, "data-cgqa-widget-type", (value) => /^[A-Z0-9_-]{1,64}$/i.test(value));
    }
    if (tagName === "div" && source.classList && source.classList.contains("cgqa-rich-widget-control")) {
      copyEnumAttribute(source, target, "data-cgqa-control-kind", ["slider", "radiogroup", "actions"]);
      copyIntegerAttribute(source, target, "data-cgqa-control-index", 0, 49);
      copyShortTextAttribute(source, target, "data-cgqa-control-label", 120);
      copyShortTextAttribute(source, target, "data-cgqa-control-value", 64);
      copyValidatedAttribute(source, target, "data-cgqa-control-min", (value) => isSafeNumber(value));
      copyValidatedAttribute(source, target, "data-cgqa-control-max", (value) => isSafeNumber(value));
      copyValidatedAttribute(source, target, "data-cgqa-control-step", (value) => isSafeNumber(value) && Number(value) > 0);
      copyEnumAttribute(source, target, "data-cgqa-control-disabled", ["true"]);
    }
    if (tagName === "span" && source.classList && source.classList.contains("cgqa-rich-widget-option")) {
      copyIntegerAttribute(source, target, "data-cgqa-option-index", 0, 49);
      copyShortTextAttribute(source, target, "data-cgqa-option-label", 120);
      copyEnumAttribute(source, target, "data-cgqa-option-selected", ["true"]);
      copyEnumAttribute(source, target, "data-cgqa-option-disabled", ["true"]);
      copyEnumAttribute(source, target, "data-cgqa-option-playing", ["true"]);
    }
  }

  function isSafeLinkHref(href) {
    if (/^mailto:[^\s<>]+$/i.test(href)) {
      return true;
    }
    return isHttpUrl(href);
  }

  function isHttpUrl(value) {
    if (!/^https?:\/\//i.test(value) || /[\u0000-\u0020\u007f]/.test(value)) {
      return false;
    }
    try {
      const url = new URL(value);
      return Boolean(url.hostname && !url.username && !url.password);
    } catch (_) {
      return false;
    }
  }

  function isSafeImageSource(value) {
    const source = value.trim();
    return isHttpUrl(source) || /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z\d+/]+={0,2}$/i.test(source);
  }

  function copyTextAttribute(source, target, name) {
    const value = source.getAttribute(name);
    if (value) {
      target.setAttribute(name, value.slice(0, 4096));
    }
  }

  function copyShortTextAttribute(source, target, name, maxLength = 120) {
    const raw = source.getAttribute(name);
    if (raw === null) {
      return;
    }
    const cleaned = String(raw).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
    if (cleaned) {
      target.setAttribute(name, cleaned);
    }
  }

  function copyEnumAttribute(source, target, name, values) {
    const value = source.getAttribute(name);
    if (values.includes(value)) {
      target.setAttribute(name, value);
    }
  }

  function copyIntegerAttribute(source, target, name, minimum, maximum) {
    const value = source.getAttribute(name);
    if (/^-?\d{1,6}$/.test(value || "") && Number(value) >= minimum && Number(value) <= maximum) {
      target.setAttribute(name, String(Number(value)));
    }
  }

  function isSafeNumber(value, maximum = 1000000) {
    return NUMBER_RE.test(value) && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= maximum;
  }

  function isSafeLength(value, maximum = 10000) {
    const match = value.match(LENGTH_RE);
    return Boolean(match && isSafeNumber(match[1], maximum));
  }

  function copyValidatedAttribute(source, target, name, validate) {
    const value = source.getAttribute(name);
    if (value !== null && validate(value.trim())) {
      target.setAttribute(name, value.trim());
    }
  }

  function isSafeColor(value) {
    return /^(?:none|currentColor|transparent|black|white|red|green|blue|gray|grey|yellow|orange|purple|pink|cyan|magenta|teal|navy|maroon|lime|silver|olive)$/i.test(value)
      || /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)
      || /^(?:rgb|rgba|hsl|hsla)\([\d\s.,%+/-]+\)$/i.test(value);
  }

  function isSafeTransform(value) {
    if (value.length > 2048) {
      return false;
    }
    let count = 0;
    const rest = value.replace(/(matrix|translate|scale|rotate|skewX|skewY)\(([^()]*)\)/g, (all, name, args) => {
      const numbers = args.trim().split(/[\s,]+/);
      const validCounts = { matrix: [6], translate: [1, 2], scale: [1, 2], rotate: [1, 3], skewX: [1], skewY: [1] };
      if (!validCounts[name].includes(numbers.length) || !numbers.every((number) => isSafeNumber(number))) {
        return all;
      }
      count++;
      return "";
    });
    return count > 0 && /^[\s,]*$/.test(rest);
  }

  function copySvgAttributes(source, target, tagName) {
    for (const name of ["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "dx", "dy", "stroke-width", "font-size"]) {
      copyValidatedAttribute(source, target, name, (value) => isSafeLength(value));
    }
    for (const name of ["opacity", "fill-opacity", "stroke-opacity"]) {
      copyValidatedAttribute(source, target, name, (value) => isSafeNumber(value, 1) && Number(value) >= 0);
    }
    for (const name of ["fill", "stroke"]) {
      copyValidatedAttribute(source, target, name, isSafeColor);
    }
    copyValidatedAttribute(source, target, "transform", isSafeTransform);
    copyEnumAttribute(source, target, "fill-rule", ["nonzero", "evenodd"]);
    copyEnumAttribute(source, target, "clip-rule", ["nonzero", "evenodd"]);
    copyEnumAttribute(source, target, "stroke-linecap", ["butt", "round", "square"]);
    copyEnumAttribute(source, target, "stroke-linejoin", ["miter", "round", "bevel"]);
    copyEnumAttribute(source, target, "text-anchor", ["start", "middle", "end"]);
    copyEnumAttribute(source, target, "dominant-baseline", ["auto", "middle", "central", "hanging", "text-after-edge", "text-before-edge"]);
    copyEnumAttribute(source, target, "font-weight", ["normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"]);
    copyEnumAttribute(source, target, "font-family", ["sans-serif", "serif", "monospace", "system-ui"]);
    copyValidatedAttribute(source, target, "stroke-dasharray", (value) => value === "none" || value.split(/[\s,]+/).every((part) => isSafeLength(part)));
    if (tagName === "svg") {
      copyValidatedAttribute(source, target, "viewBox", (value) => {
        const parts = value.split(/[\s,]+/);
        return parts.length === 4 && parts.every((part) => isSafeNumber(part)) && Number(parts[2]) > 0 && Number(parts[3]) > 0;
      });
      copyValidatedAttribute(source, target, "preserveAspectRatio", (value) => /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(value));
      target.setAttribute("role", "img");
      copyTextAttribute(source, target, "aria-label");
    }
    if (tagName === "path") {
      copyValidatedAttribute(source, target, "d", (value) => value.length <= 100000 && /^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+-]+$/.test(value));
    }
    if (tagName === "polygon" || tagName === "polyline") {
      copyValidatedAttribute(source, target, "points", (value) => value.length <= 100000 && value.split(/[\s,]+/).every((part) => isSafeNumber(part)));
    }
  }

  function copyMathAttributes(source, target, tagName) {
    copyEnumAttribute(source, target, "display", ["inline", "block"]);
    copyEnumAttribute(source, target, "mathvariant", ["normal", "bold", "italic", "bold-italic", "double-struck", "bold-fraktur", "script", "bold-script", "fraktur", "sans-serif", "bold-sans-serif", "sans-serif-italic", "sans-serif-bold-italic", "monospace"]);
    for (const name of ["stretchy", "symmetric", "largeop", "movablelimits", "accent", "accentunder", "displaystyle", "bevelled", "fence", "separator"]) {
      copyEnumAttribute(source, target, name, ["true", "false"]);
    }
    for (const name of ["width", "height", "depth", "lspace", "rspace", "voffset", "linethickness", "mathsize", "minsize", "maxsize"]) {
      copyValidatedAttribute(source, target, name, (value) => isSafeLength(value, 100));
    }
    copyValidatedAttribute(source, target, "columnalign", (value) => /^(?:left|center|right)(?: (?:left|center|right))*$/.test(value));
    copyValidatedAttribute(source, target, "rowalign", (value) => /^(?:top|center|bottom|baseline|axis)(?: (?:top|center|bottom|baseline|axis))*$/.test(value));
    for (const name of ["columnspacing", "rowspacing"]) {
      copyValidatedAttribute(source, target, name, (value) => value.split(/\s+/).every((part) => isSafeLength(part, 100)));
    }
    copyEnumAttribute(source, target, "form", ["prefix", "infix", "postfix"]);
    copyIntegerAttribute(source, target, "scriptlevel", -2, 4);
    if (tagName === "math") {
      copyTextAttribute(source, target, "aria-label");
    }
  }

  function renderStreamingMarkdown(text) {
    return sanitizeMessageHtml(renderMarkdownBlocks(String(text || "")));
  }

  function normalizeFenceLanguage(token) {
    const raw = String(token || "").trim().toLowerCase();
    if (!raw) {
      return "";
    }
    const aliases = {
      "c++": "cpp",
      "c#": "csharp",
      "f#": "fsharp",
      "objective-c++": "objective-cpp"
    };
    const mapped = aliases[raw] || raw.replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    return /^[\w-]+$/.test(mapped) ? mapped : "";
  }

  function matchFenceStart(line) {
    const match = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (!match) {
      return null;
    }
    const marker = match[1];
    const info = match[2].trim();
    if (marker[0] === "`" && info.includes("`")) {
      return null;
    }
    const langToken = (info.split(/\s+/)[0] || "").trim();
    return {
      char: marker[0],
      length: marker.length,
      language: normalizeFenceLanguage(langToken)
    };
  }

  function getIndentWidth(line) {
    const leading = String(line || "").match(/^\s*/)[0];
    return leading.replace(/\t/g, "    ").length;
  }

  function renderMarkdownBlocks(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) {
        index++;
        continue;
      }
      const fence = matchFenceStart(line);
      if (fence) {
        const content = [];
        index++;
        const closing = new RegExp(`^\\s*${fence.char}{${fence.length},}\\s*$`);
        while (index < lines.length && !closing.test(lines[index])) {
          content.push(lines[index++]);
        }
        if (index < lines.length) index++;
        const language = fence.language ? ` class="language-${escapeHtml(fence.language)}"` : "";
        blocks.push(`<pre><code${language}>${escapeHtml(content.join("\n"))}</code></pre>`);
        continue;
      }
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
      if (heading) {
        blocks.push(`<h${heading[1].length}>${renderInlineMarkdown(heading[2])}</h${heading[1].length}>`);
        index++;
        continue;
      }
      if (/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push("<hr>");
        index++;
        continue;
      }
      if (/^\s{0,3}>/.test(line)) {
        const quote = [];
        while (index < lines.length && /^\s{0,3}>/.test(lines[index])) {
          quote.push(lines[index++].replace(/^\s{0,3}> ?/, ""));
        }
        blocks.push(`<blockquote>${renderMarkdownBlocks(quote.join("\n"))}</blockquote>`);
        continue;
      }
      const table = readMarkdownTable(lines, index);
      if (table) {
        blocks.push(table.html);
        index = table.nextIndex;
        continue;
      }
      if (getListMarker(line)) {
        const list = readMarkdownList(lines, index);
        blocks.push(list.html);
        index = list.nextIndex;
        continue;
      }
      const paragraph = [line];
      index++;
      while (index < lines.length && lines[index].trim()
        && !/^\s{0,3}(?:#{1,6}\s|>|-{3,}\s*$|\*{3,}\s*$|_{3,}\s*$)/.test(lines[index])
        && !matchFenceStart(lines[index])
        && !getListMarker(lines[index]) && !readMarkdownTable(lines, index)) {
        paragraph.push(lines[index++]);
      }
      blocks.push(`<p>${renderInlineMarkdown(paragraph.join("\n"))}</p>`);
    }
    return blocks.join("");
  }

  function getListMarker(line) {
    const match = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.+)$/);
    return match ? { indent: getIndentWidth(match[1]), type: /^\d/.test(match[2]) ? "ol" : "ul", start: /^\d/.test(match[2]) ? parseInt(match[2], 10) : 1, content: match[3] } : null;
  }

  function readMarkdownList(lines, startIndex) {
    const first = getListMarker(lines[startIndex]);
    const items = [];
    let index = startIndex;
    while (index < lines.length) {
      const marker = getListMarker(lines[index]);
      if (!marker || marker.indent !== first.indent || marker.type !== first.type) break;
      const item = [renderInlineMarkdown(marker.content)];
      index++;
      while (index < lines.length) {
        const child = getListMarker(lines[index]);
        if (child && child.indent > first.indent) {
          const nested = readMarkdownList(lines, index);
          item.push(nested.html);
          index = nested.nextIndex;
        } else if (!child && lines[index].trim() && (getIndentWidth(lines[index]) > first.indent)) {
          item.push(`<br>${renderInlineMarkdown(lines[index++].trim())}`);
        } else {
          break;
        }
      }
      items.push(`<li>${item.join("")}</li>`);
    }
    const start = first.type === "ol" && first.start !== 1 ? ` start="${first.start}"` : "";
    return { html: `<${first.type}${start}>${items.join("")}</${first.type}>`, nextIndex: index };
  }

  function splitTableCells(line) {
    let value = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    const cells = [];
    let cell = "";
    let code = false;
    for (let index = 0; index < value.length; index++) {
      if (value[index] === "\\" && value[index + 1] === "|") {
        cell += "|";
        index++;
      } else if (value[index] === "`") {
        code = !code;
        cell += value[index];
      } else if (value[index] === "|" && !code) {
        cells.push(cell.trim());
        cell = "";
      } else {
        cell += value[index];
      }
    }
    cells.push(cell.trim());
    return cells;
  }

  function readMarkdownTable(lines, index) {
    if (index + 1 >= lines.length || !lines[index].includes("|")) return null;
    const headers = splitTableCells(lines[index]);
    const dividers = splitTableCells(lines[index + 1]);
    if (headers.length !== dividers.length || !dividers.every((cell) => /^:?-{3,}:?$/.test(cell))) return null;
    const alignment = dividers.map((cell) => cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : "left");
    const rowHtml = (cells, tag) => `<tr>${headers.map((_, cell) => `<${tag} align="${alignment[cell]}">${renderInlineMarkdown(cells[cell] || "")}</${tag}>`).join("")}</tr>`;
    const rows = [];
    index += 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
      rows.push(rowHtml(splitTableCells(lines[index++]), "td"));
    }
    return { html: `<table><thead>${rowHtml(headers, "th")}</thead><tbody>${rows.join("")}</tbody></table>`, nextIndex: index };
  }

  function extractMarkdownLinks(text, placeholders, createToken) {
    let result = "";
    let index = 0;
    while (index < text.length) {
      if (text[index] === "[") {
        const labelEnd = text.indexOf("]", index + 1);
        if (labelEnd > index + 1 && text[labelEnd + 1] === "(" && !text.slice(index + 1, labelEnd).includes("\n")) {
          const urlStart = labelEnd + 2;
          let cursor = urlStart;
          let depth = 1;
          while (cursor < text.length && depth > 0) {
            const ch = text[cursor];
            if (/\s/.test(ch)) {
              break;
            }
            if (ch === "(") {
              depth++;
            } else if (ch === ")") {
              depth--;
              if (depth === 0) {
                break;
              }
            }
            cursor++;
          }
          if (depth === 0 && cursor > urlStart) {
            const label = text.slice(index + 1, labelEnd);
            const href = text.slice(urlStart, cursor);
            const renderedLabel = formatInlineMarkdown(label, placeholders);
            const rendered = isSafeLinkHref(href)
              ? `<a href="${escapeHtml(href)}">${renderedLabel}</a>`
              : renderedLabel;
            result += createToken(rendered);
            index = cursor + 1;
            continue;
          }
        }
      }
      result += text[index++];
    }
    return result;
  }

  function formatInlineMarkdown(text, placeholders) {
    const createToken = (html) => {
      const id = placeholders.length;
      placeholders.push(html);
      return `\u0000CGQA${id}\u0000`;
    };

    let source = String(text || "").replace(/(`+)([^`\n]*?)\1/g, (_match, _ticks, code) => {
      return createToken(`<code>${escapeHtml(code)}</code>`);
    });
    source = extractMarkdownLinks(source, placeholders, createToken);
    source = source.replace(/https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*/g, (url) => {
      return createToken(escapeHtml(url));
    });

    return escapeHtml(source)
      .replace(/\*\*([^*\s](?:[^*]*?[^*\s])?|[^*\s])\*\*/g, "<strong>$1</strong>")
      .replace(/(?<![\p{L}\p{N}_])__([^_\s](?:[^_]*?[^_\s])?|[^_\s])__(?![\p{L}\p{N}_])/gu, "<strong>$1</strong>")
      .replace(/\*([^*\s\n](?:[^*\n]*?[^*\s\n])?|[^*\s\n])\*/g, "<em>$1</em>")
      .replace(/(?<![\p{L}\p{N}_])_([^_\s\n](?:[^_\n]*?[^_\s\n])?|[^_\s\n])_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
      .replace(/\n/g, "<br>");
  }

  function renderInlineMarkdown(text) {
    const placeholders = [];
    let output = formatInlineMarkdown(text, placeholders);
    for (let pass = 0; pass < 4 && output.includes("\u0000CGQA"); pass += 1) {
      output = output.replace(/\u0000CGQA(\d+)\u0000/g, (_match, index) => placeholders[Number(index)] || "");
    }
    return output;
  }

  function escapeHtml(value) {
    return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  globalThis.CGQASanitize = { sanitizeMessageHtml, renderStreamingMarkdown };
})();
