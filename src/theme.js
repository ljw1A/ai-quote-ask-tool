(function () {
  "use strict";

  const DEFAULT_THEME = "green";
  const THEMES = [
    { id: "green", label: "默认绿", color: "#10b981" },
    { id: "pink", label: "淡粉色", color: "#ec4899" },
    { id: "blue", label: "淡蓝色", color: "#3b82f6" },
    { id: "gold", label: "淡金色", color: "#f59e0b" },
    { id: "slate", label: "石墨灰", color: "#64748b" }
  ];
  const THEME_IDS = new Set(THEMES.map((theme) => theme.id));

  function normalizeTheme(theme) {
    const value = String(theme || "").trim();
    return THEME_IDS.has(value) ? value : DEFAULT_THEME;
  }

  function getThemeLabel(theme) {
    const normalized = normalizeTheme(theme);
    const found = THEMES.find((item) => item.id === normalized);
    return found ? found.label : THEMES[0].label;
  }

  function syncThemeAttribute(node, key, value) {
    if (value) {
      if (node.dataset[key] !== value) node.dataset[key] = value;
    } else if (node.dataset[key] !== undefined) {
      delete node.dataset[key];
    }
  }

  function applyTheme(theme, root = document.documentElement) {
    if (!root) {
      return DEFAULT_THEME;
    }
    const normalized = normalizeTheme(theme);
    syncThemeAttribute(root, "cgqaTheme", normalized);
    return normalized;
  }

  function renderThemeOptions(select, selectedTheme) {
    if (!select) {
      return;
    }
    const normalized = normalizeTheme(selectedTheme);
    select.replaceChildren();
    THEMES.forEach((theme) => {
      const option = document.createElement("option");
      option.value = theme.id;
      option.textContent = theme.label;
      option.selected = theme.id === normalized;
      select.append(option);
    });
  }

  function detectHostInlineColorScheme() {
    const targets = [document.documentElement, document.body].filter(Boolean);
    for (const target of targets) {
      const classes = target.classList;
      if (classes && (classes.contains("dark") || classes.contains("dark-theme") || classes.contains("theme-dark")
        || classes.contains("light") || classes.contains("light-theme") || classes.contains("theme-light"))) {
        return "";
      }
      for (const attr of ["data-theme", "data-color-mode", "data-color-scheme"]) {
        const value = (target.getAttribute(attr) || "").trim().toLowerCase();
        if (value === "dark" || value === "light") {
          return "";
        }
      }
    }
    for (const target of targets) {
      const inlineScheme = (target.style && target.style.colorScheme || "").trim().toLowerCase();
      if (inlineScheme === "dark" || inlineScheme === "light") {
        return inlineScheme;
      }
    }
    const computedScheme = (getComputedStyle(document.documentElement).colorScheme || "").trim().toLowerCase();
    return computedScheme === "dark" || computedScheme === "light" ? computedScheme : "";
  }

  function detectHostColorScheme() {
    const targets = [document.documentElement, document.body].filter(Boolean);
    for (const target of targets) {
      const classes = target.classList;
      if (classes && (classes.contains("dark") || classes.contains("dark-theme") || classes.contains("theme-dark"))) {
        return "dark";
      }
      if (classes && (classes.contains("light") || classes.contains("light-theme") || classes.contains("theme-light"))) {
        return "light";
      }
      for (const attr of ["data-theme", "data-color-mode", "data-color-scheme"]) {
        const value = (target.getAttribute(attr) || "").trim().toLowerCase();
        if (value === "dark" || value === "light") {
          return value;
        }
      }
    }
    return detectHostInlineColorScheme();
  }

  function syncDocumentColorScheme(root = document.documentElement) {
    if (!root || !root.dataset) {
      return "";
    }
    const scheme = detectHostColorScheme();
    syncThemeAttribute(root, "cgqaHostScheme", scheme);
    return scheme;
  }

  function clearDocumentColorScheme(root = document.documentElement) {
    if (root && root.dataset) {
      syncThemeAttribute(root, "cgqaHostScheme", "");
    }
  }

  function applyHostColorScheme(node) {
    if (!node || !node.dataset) {
      return;
    }
    syncThemeAttribute(node, "cgqaColorScheme", detectHostInlineColorScheme());
  }

  globalThis.CGQATheme = {
    DEFAULT_THEME,
    THEMES,
    normalizeTheme,
    getThemeLabel,
    applyTheme,
    renderThemeOptions,
    detectHostColorScheme,
    detectHostInlineColorScheme,
    syncDocumentColorScheme,
    clearDocumentColorScheme,
    applyHostColorScheme
  };
})();
