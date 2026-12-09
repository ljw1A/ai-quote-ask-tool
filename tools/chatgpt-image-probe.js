// Read-only diagnostic: paste into the ChatGPT page's DevTools Console.
// No requests, DOM/storage writes, event listeners, or timers. Chat text,
// image pixels/URLs, message IDs and conversation IDs are not printed.
(function () {
  "use strict";
  function summarize(node) {
    const style = getComputedStyle(node);
    return {
      tag: node.tagName,
      classes: node.getAttribute("class") || "",
      testId: node.getAttribute("data-testid") || "",
      component: node.getAttribute("data-d-component") || "",
      role: node.getAttribute("role") || "",
      author: node.getAttribute("data-message-author-role") || node.getAttribute("data-turn") || "",
      assistantBody: node.getAttribute("data-markdown-text-style") === "assistant-message",
      searchUnit: node.hasAttribute("data-chatgpt-search-message-ids"),
      selectionId: node.hasAttribute("data-chatgpt-selection-message-id"),
      userBubble: node.hasAttribute("data-user-message-bubble"),
      hidden: node.hidden || node.getAttribute("aria-hidden") === "true" || style.display === "none",
      dataAttributes: [...node.attributes].map((attribute) => attribute.name).filter((name) => name.startsWith("data-"))
    };
  }
  const images = [...document.querySelectorAll("img")].filter((image) => {
    const rect = image.getBoundingClientRect();
    return !image.closest(".cgqa-root, .cgqa-dock-menu") && rect.width >= 128 && rect.height >= 128;
  }).slice(-3).map((image) => {
    const ancestors = [];
    for (let node = image; node && ancestors.length < 40; node = node.parentElement) ancestors.push(summarize(node));
    const source = image.currentSrc || image.getAttribute("src") || "";
    return {ready: image.complete, width: image.naturalWidth, height: image.naturalHeight,
      sourceType: source.startsWith("blob:") ? "blob" : source.startsWith("data:") ? "data" : source ? "URL" : "missing",
      ancestors};
  });
  const bubbles = [...document.querySelectorAll("[data-user-message-bubble], [data-message-author-role='user']")]
    .filter((node) => !node.closest(".cgqa-root"));
  console.log("[CGQA image diagnostic]", JSON.stringify({images,
    promptBubbles: bubbles.length, trackedPrompts: bubbles.filter((node) => node.textContent.includes("CGQA_PROMPT:")).length}, null, 2));
})();
