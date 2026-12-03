// Modo agressivo (mundo MAIN da página). Neutraliza bloqueios que o modo
// normal não alcança: preventDefault() em eventos de cópia, "return false"
// em handlers inline, limpeza forçada da seleção e CSS injetado depois.
(function () {
  if (window.__dpAggressive) return;
  window.__dpAggressive = true;

  const BLOCKED = new Set([
    "copy", "cut", "paste", "contextmenu", "selectstart", "dragstart",
    "beforecopy", "beforecut", "beforepaste", "select",
  ]);
  const CLIP_KEYS = new Set(["c", "x", "v", "a", "insert"]);
  const isClipKey = (e) =>
    (e.type === "keydown" || e.type === "keyup" || e.type === "keypress") &&
    (e.ctrlKey || e.metaKey) && CLIP_KEYS.has(String(e.key).toLowerCase());

  const shouldIgnore = (e) => BLOCKED.has(e.type) || isClipKey(e);

  const origPD = Event.prototype.preventDefault;
  Event.prototype.preventDefault = function () {
    if (shouldIgnore(this)) return;
    return origPD.call(this);
  };

  const rv = Object.getOwnPropertyDescriptor(Event.prototype, "returnValue");
  if (rv && rv.set) {
    Object.defineProperty(Event.prototype, "returnValue", {
      configurable: true,
      get: rv.get,
      set(v) { if (v === false && shouldIgnore(this)) return; rv.set.call(this, v); },
    });
  }

  // Handlers inline (oncopy="return false", document.oncontextmenu = ...)
  const PROPS = ["oncopy", "oncut", "onpaste", "oncontextmenu", "onselectstart", "ondragstart"];
  for (const target of [HTMLElement.prototype, Document.prototype, Window.prototype]) {
    for (const p of PROPS) {
      const d = Object.getOwnPropertyDescriptor(target, p);
      if (!d || !d.set) continue;
      Object.defineProperty(target, p, { configurable: true, get: d.get, set() {} });
    }
  }
  const stripAttrs = (root) => {
    if (!root || !root.querySelectorAll) return;
    const sel = PROPS.map((p) => `[${p}]`).join(",");
    root.querySelectorAll(sel).forEach((el) => PROPS.forEach((p) => el.removeAttribute(p)));
  };
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes") m.target.removeAttribute(m.attributeName);
      else m.addedNodes.forEach((n) => n.nodeType === 1 && (PROPS.forEach((p) => n.removeAttribute?.(p)), stripAttrs(n)));
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: PROPS });

  // Sites que limpam a seleção em loop (setInterval + removeAllRanges)
  let userSelecting = 0;
  document.addEventListener("mouseup", () => (userSelecting = Date.now()), true);
  document.addEventListener("keyup", () => (userSelecting = Date.now()), true);
  for (const name of ["removeAllRanges", "empty"]) {
    const orig = Selection.prototype[name];
    Selection.prototype[name] = function () {
      const editing = document.activeElement && (document.activeElement.isContentEditable ||
        /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName));
      // Mantém a seleção do usuário por 4s depois que ele selecionou algo
      if (!editing && Date.now() - userSelecting < 4000 && String(this)) return;
      return orig.apply(this, arguments);
    };
  }
})();
