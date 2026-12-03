// Desbloqueio de cópia/seleção/clique direito/colar (mundo isolado).
// Registrado dinamicamente em document_start nos sites liberados.
(function () {
  if (window.__dpUnlock) return;

  const BASE = ["copy", "cut", "contextmenu", "selectstart", "dragstart", "beforecopy", "beforecut"];
  const PASTE = ["paste", "beforepaste"];
  const CLIP_KEYS = new Set(["c", "x", "v", "a", "insert"]);
  const listeners = [];
  let style;
  let settings = { unlockPaste: true, unlockCss: true, showIndicator: false };

  // Para a propagação no início da fase de captura (window é o primeiro alvo),
  // assim os bloqueios do site nunca rodam — mas a ação padrão do navegador continua.
  const stopper = (e) => e.stopImmediatePropagation();
  const keyStopper = (e) => {
    const k = (e.key || "").toLowerCase();
    const combo = (e.ctrlKey || e.metaKey) && CLIP_KEYS.has(k);
    const shiftIns = e.shiftKey && k === "insert";
    if (combo || shiftIns) e.stopImmediatePropagation();
  };

  function on(type, fn) {
    window.addEventListener(type, fn, true);
    listeners.push([type, fn]);
  }

  function addCss() {
    if (style || !settings.unlockCss) return;
    style = document.createElement("style");
    style.id = "dp-unlock-style";
    style.textContent = `
      *:not(input):not(textarea):not([contenteditable]), *::before, *::after {
        -webkit-user-select: text !important; user-select: text !important;
      }
      ::selection { background-color: #3390ff66 !important; }
      img { -webkit-user-drag: auto !important; pointer-events: auto; }`;
    (document.head || document.documentElement).appendChild(style);
  }

  function enable() {
    BASE.forEach((ev) => on(ev, stopper));
    if (settings.unlockPaste) PASTE.forEach((ev) => on(ev, stopper));
    on("keydown", keyStopper);
    on("keyup", keyStopper);
    if (document.documentElement) addCss();
    else document.addEventListener("readystatechange", addCss, { once: true });
  }

  function disable() {
    listeners.splice(0).forEach(([t, fn]) => window.removeEventListener(t, fn, true));
    if (style) style.remove();
    style = null;
    indicator(false);
    window.__dpUnlock = null;
  }

  // Indicador discreto de "ativo" no canto inferior esquerdo (opcional)
  let dot;
  function indicator(show) {
    if (window !== window.top) return;
    if (!show) { if (dot) dot.remove(); dot = null; return; }
    if (dot) return;
    const put = () => {
      if (!document.body || dot) return;
      dot = document.createElement("dp-unlock-dot");
      dot.title = "Digitador+: cópia liberada";
      dot.style.cssText =
        "all:initial;position:fixed;left:10px;bottom:10px;width:10px;height:10px;border-radius:50%;" +
        "background:#22c55e;box-shadow:0 0 0 3px #22c55e44;z-index:2147483646;pointer-events:none;";
      document.body.appendChild(dot);
    };
    if (document.body) put();
    else document.addEventListener("DOMContentLoaded", put, { once: true });
  }

  window.__dpUnlock = { disable };
  // Liga imediatamente com os padrões e ajusta quando as configurações chegarem.
  enable();
  chrome.storage.sync.get({ settings: {} }).then(({ settings: s }) => {
    const prev = settings;
    settings = { ...settings, ...s };
    if (prev.unlockPaste && !settings.unlockPaste) {
      PASTE.forEach((ev) => window.removeEventListener(ev, stopper, true));
    }
    if (!settings.unlockCss && style) { style.remove(); style = null; }
    indicator(!!settings.showIndicator);
  }).catch(() => {});
})();
