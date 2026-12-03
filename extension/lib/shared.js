// Código compartilhado entre service worker, popup e página de opções.
// Carregado com importScripts() no background e <script> nas páginas.
(function (g) {
  const DEFAULT_SETTINGS = {
    // Digitação
    minDelay: 35,
    maxDelay: 95,
    humanize: true,       // pausas naturais após pontuação/espaços
    typoRate: 0,          // % de erros de digitação corrigidos com Backspace
    countdown: 0,         // segundos antes de começar
    newline: "enter",     // "enter" | "shift-enter" | "skip"
    stripIndent: false,   // remove indentação (editores de código que auto-indentam)
    engine: "dom",        // "dom" (eventos sintéticos) | "native" (chrome.debugger, eventos confiáveis)
    showOverlay: true,    // painel de progresso na página
    // Desbloqueio
    unlockMode: "sites",  // "sites" (só sites marcados) | "global" (todos, menos exceções)
    unlockPaste: true,    // libera também o colar
    unlockCss: true,      // força user-select: text
    unlockMaster: true,   // chave geral "Habilitar cópia de texto protegido"
    showIndicator: false, // bolinha verde quando o site está desbloqueado
    // Menu de contexto
    menuWhenOff: true,    // mantém o menu mesmo com o desbloqueio desligado
    menuCopyText: true,
    menuCopyImage: true,
    menuForcePaste: true,
    menuType: true,
    menuAskAi: true,
    menuCapture: true,
    menuRepeat: false,
    menuSettings: true,
    // IA
    aiOrder: ["chatgpt", "claude", "gemini", "copilot", "deepseek", "aistudio", "grok", "kimi", "notebooklm", "perplexity", "qwen", "zai"],
    aiEnabled: ["chatgpt", "claude", "gemini", "deepseek", "perplexity"],
    aiAutoSend: true,
    aiReuseTab: true,     // reaproveita uma aba já aberta do chat
    uiLanguage: "auto",   // "auto" ou um código de _locales (ex.: "de", "ja")
  };

  // Chats de IA suportados por "Perguntar à IA" / "Captura para IA"
  const AIS = [
    { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/", hosts: ["chatgpt.com", "chat.openai.com"] },
    { id: "claude", name: "Claude", url: "https://claude.ai/new", hosts: ["claude.ai"] },
    { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app", hosts: ["gemini.google.com"] },
    { id: "copilot", name: "Copilot", url: "https://copilot.microsoft.com/", hosts: ["copilot.microsoft.com"] },
    { id: "deepseek", name: "DeepSeek", url: "https://chat.deepseek.com/", hosts: ["chat.deepseek.com"] },
    { id: "aistudio", name: "Google AI Studio", url: "https://aistudio.google.com/prompts/new_chat", hosts: ["aistudio.google.com"] },
    { id: "grok", name: "Grok", url: "https://grok.com/", hosts: ["grok.com"] },
    { id: "kimi", name: "Kimi", url: "https://www.kimi.com/", hosts: ["kimi.com", "www.kimi.com"] },
    { id: "notebooklm", name: "NotebookLM", url: "https://notebooklm.google.com/", hosts: ["notebooklm.google.com"] },
    { id: "perplexity", name: "Perplexity", url: "https://www.perplexity.ai/", hosts: ["perplexity.ai", "www.perplexity.ai"] },
    { id: "qwen", name: "Qwen", url: "https://chat.qwen.ai/", hosts: ["chat.qwen.ai"] },
    { id: "zai", name: "Z.ai (GLM)", url: "https://chat.z.ai/", hosts: ["chat.z.ai"] },
  ];

  // Prompts padrão, no idioma da interface
  const PROMPT_DEFS = [
    ["p-quiz", "⚡", "promptQuiz"],
    ["p-fix", "🧐", "promptFix"],
    ["p-translate", "🌐", "promptTranslate"],
    ["p-eli5", "🤓", "promptEli5"],
    ["p-summary", "📝", "promptSummary"],
  ];
  function defaultPrompts() {
    return PROMPT_DEFS.map(([id, icon, k]) => ({ id, icon, name: t(k + "Name"), text: t(k + "Text") }));
  }

  const DEFAULT_LOCAL = {
    draft: "",
    snippets: [],         // [{ id, name, text, updatedAt }]
    prompts: null,        // null = usar defaultPrompts()
    stats: { chars: 0, runs: 0, pastes: 0, copies: 0, asks: 0, since: 0 },
    lastAction: null,     // para "Repetir última ação"
  };

  const SPEED_PRESETS = {
    slow: [90, 220],
    normal: [35, 95],
    fast: [10, 35],
    instant: [0, 0],
  };

  async function getSettings() {
    const { settings } = await chrome.storage.sync.get({ settings: {} });
    return { ...DEFAULT_SETTINGS, ...settings };
  }

  async function setSettings(patch) {
    const cur = await getSettings();
    const next = { ...cur, ...patch };
    await chrome.storage.sync.set({ settings: next });
    return next;
  }

  // sites: { "exemplo.com": { unlock: true|false, aggressive: bool } }
  async function getSites() {
    const { sites } = await chrome.storage.sync.get({ sites: {} });
    return sites || {};
  }

  async function setSite(host, patch) {
    const sites = await getSites();
    const next = { ...(sites[host] || {}), ...patch };
    // remove entradas "vazias"
    if (next.unlock === undefined && !next.aggressive) delete sites[host];
    else sites[host] = next;
    await chrome.storage.sync.set({ sites });
    return sites;
  }

  async function removeSite(host) {
    const sites = await getSites();
    delete sites[host];
    await chrome.storage.sync.set({ sites });
  }

  async function getLocal() {
    const data = await chrome.storage.local.get(DEFAULT_LOCAL);
    const out = { ...DEFAULT_LOCAL, ...data };
    if (!Array.isArray(out.prompts)) out.prompts = defaultPrompts();
    return out;
  }

  function hostOf(url) {
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) return null;
      return u.hostname.replace(/^www\./, "");
    } catch (_) {
      return null;
    }
  }

  // Um site está desbloqueado? Considera o domínio e seus "pais" (sub.ex.com -> ex.com).
  function siteState(host, sites, settings) {
    if (!host) return { unlock: false, aggressive: false, explicit: false };
    const parts = host.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const h = parts.slice(i).join(".");
      const s = sites[h];
      if (s && (s.unlock !== undefined || s.aggressive)) {
        const unlock = s.unlock !== undefined ? s.unlock : settings.unlockMode === "global";
        return { unlock, aggressive: unlock && !!s.aggressive, explicit: true, rule: h };
      }
    }
    return { unlock: settings.unlockMode === "global", aggressive: false, explicit: false };
  }

  function matchPatterns(host) {
    const isIp = /^[\d.]+$/.test(host) || host.includes(":");
    return isIp ? [`*://${host}/*`] : [`*://${host}/*`, `*://*.${host}/*`];
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Variáveis em snippets: {{data}}, {{hora}}, {{datahora}}, {{clipboard}}
  function expandVars(text, clipboard = "") {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const data = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
    const hora = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    return text
      .replace(/\{\{\s*(data|date)\s*\}\}/gi, data)
      .replace(/\{\{\s*(hora|time)\s*\}\}/gi, hora)
      .replace(/\{\{\s*(datahora|datetime)\s*\}\}/gi, `${data} ${hora}`)
      .replace(/\{\{\s*clipboard\s*\}\}/gi, () => clipboard);
  }

  // ---------- Idiomas ----------
  // Todos os idiomas vêm empacotados em _locales/. O Chrome escolhe o do
  // navegador automaticamente; se o usuário escolher outro nas opções,
  // carregamos o messages.json correspondente (arquivo local, instantâneo).
  let dict = null;
  let curLang = null;
  const RTL = /^(ar|he|fa|ur)\b/;

  async function initI18n() {
    const s = await getSettings();
    dict = null;
    curLang = null;
    if (s.uiLanguage && s.uiLanguage !== "auto") {
      try {
        const r = await fetch(chrome.runtime.getURL(`_locales/${s.uiLanguage}/messages.json`));
        dict = await r.json();
        curLang = s.uiLanguage;
      } catch (_) {
        dict = null;
      }
    }
    return lang();
  }

  function lang() {
    return (curLang || chrome.i18n.getUILanguage() || "en").replace("_", "-");
  }

  function t(key, subs) {
    if (dict && dict[key]) {
      const args = subs == null ? [] : [].concat(subs);
      return dict[key].message.replace(/\$(\d)/g, (_, n) => (args[n - 1] != null ? args[n - 1] : ""));
    }
    try {
      return chrome.i18n.getMessage(key, subs) || key;
    } catch (_) {
      return key;
    }
  }

  // Traduz elementos com data-i18n / data-i18n-placeholder / data-i18n-title
  function localize(root = document) {
    if (root === document) {
      document.documentElement.lang = lang();
      document.documentElement.dir = RTL.test(lang()) ? "rtl" : "ltr";
    }
    root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    root.querySelectorAll("[data-i18n-html]").forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => (el.placeholder = t(el.dataset.i18nPlaceholder)));
    root.querySelectorAll("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle)));
  }

  function aiById(id) {
    return AIS.find((a) => a.id === id);
  }

  function aiForUrl(url) {
    const h = (() => { try { return new URL(url).hostname; } catch (_) { return ""; } })();
    return AIS.find((a) => a.hosts.some((x) => h === x || h.endsWith("." + x)));
  }

  function enabledAis(settings) {
    return settings.aiOrder.map(aiById).filter((a) => a && settings.aiEnabled.includes(a.id));
  }

  g.DP = {
    AIS,
    defaultPrompts,
    initI18n,
    lang,
    aiById,
    aiForUrl,
    enabledAis,
    DEFAULT_SETTINGS,
    DEFAULT_LOCAL,
    SPEED_PRESETS,
    getSettings,
    setSettings,
    getSites,
    setSite,
    removeSite,
    getLocal,
    hostOf,
    siteState,
    matchPatterns,
    uid,
    expandVars,
    t,
    localize,
  };
})(globalThis);
