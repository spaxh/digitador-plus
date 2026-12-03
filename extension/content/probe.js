// Script leve, sempre presente (todos os frames). Não altera o site:
// apenas lembra onde foi o último clique direito, para "Copiar texto",
// "Copiar imagem" e "Colar à força" funcionarem mesmo com o desbloqueio desligado.
(function () {
  if (window.__dpProbe) return;
  const last = { x: 0, y: 0, target: null, time: 0 };

  const remember = (e) => {
    last.x = e.clientX;
    last.y = e.clientY;
    last.target = e.composedPath ? e.composedPath()[0] : e.target;
    last.time = Date.now();
  };
  // pointerdown com botão direito vem antes de qualquer bloqueio de "contextmenu"
  window.addEventListener("pointerdown", (e) => e.button === 2 && remember(e), true);
  window.addEventListener("contextmenu", remember, true);

  function deepActive() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function selectionText() {
    const el = deepActive();
    if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) {
      try {
        const s = el.value.slice(el.selectionStart, el.selectionEnd);
        if (s) return s;
      } catch (_) {}
    }
    return String(document.getSelection() || "");
  }

  /** Texto do elemento clicado (ou da seleção), ignorando proteções. */
  function textAtClick() {
    const sel = selectionText();
    if (sel.trim()) return sel;
    const stack = document.elementsFromPoint(last.x, last.y);
    const candidates = last.target && last.target.nodeType === 1 ? [last.target, ...stack] : stack;
    for (const el of candidates) {
      if (el.id === "dp-ignore") continue;
      const v =
        (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.value) ||
        (el.innerText && el.innerText.trim()) ||
        el.getAttribute?.("alt") || el.getAttribute?.("title") || el.getAttribute?.("aria-label");
      if (v && String(v).trim()) return String(v).trim();
    }
    return "";
  }

  /** URL da imagem sob o cursor: <img>, <picture>, <canvas>, <svg> ou background-image. */
  function imageAtClick() {
    const stack = document.elementsFromPoint(last.x, last.y);
    if (last.target && last.target.nodeType === 1) stack.unshift(last.target);
    for (const el of stack) {
      if (el.tagName === "IMG" && (el.currentSrc || el.src)) return { src: el.currentSrc || el.src };
      if (el.tagName === "CANVAS") {
        try { return { dataUrl: el.toDataURL("image/png") }; } catch (_) {}
      }
      if (el.tagName === "VIDEO" && el.poster) return { src: el.poster };
      if (el instanceof SVGElement) {
        const svg = el.closest("svg");
        if (svg) return { svg: new XMLSerializer().serializeToString(svg) };
      }
      const bg = getComputedStyle(el).backgroundImage;
      const m = bg && bg.match(/url\(["']?(.*?)["']?\)/);
      if (m) return { src: new URL(m[1], location.href).href };
    }
    return null;
  }

  /** Insere um texto inteiro no campo focado sem disparar o evento "paste". */
  function forceInsert(text) {
    const el = deepActive();
    const editable =
      el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
        (el.tagName === "INPUT" && /^(text|search|email|url|tel|password|number)$/i.test(el.type || "text")));
    if (!editable || !document.hasFocus()) return { ok: false, reason: "no-field" };
    if (el.isContentEditable) {
      const sel = document.getSelection();
      if (!sel.rangeCount || !el.contains(sel.getRangeAt(0).startContainer)) {
        if (getComputedStyle(el).userSelect === "none") el.style.setProperty("user-select", "text", "important");
        const r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    }
    let ok = false;
    try { ok = document.execCommand("insertText", false, text); } catch (_) {}
    if (!ok) {
      el.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertFromPaste", data: text, bubbles: true, cancelable: true }));
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
        const proto = el.tagName === "INPUT" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        const set = Object.getOwnPropertyDescriptor(proto, "value").set;
        const s = el.selectionStart ?? el.value.length, f = el.selectionEnd ?? s;
        set.call(el, el.value.slice(0, s) + text + el.value.slice(f));
        try { el.setSelectionRange(s + text.length, s + text.length); } catch (_) {}
      } else {
        const sel = document.getSelection();
        if (sel.rangeCount) {
          const r = sel.getRangeAt(0);
          r.deleteContents();
          const frag = document.createDocumentFragment();
          text.split("\n").forEach((line, i) => {
            if (i) frag.appendChild(document.createElement("br"));
            frag.appendChild(document.createTextNode(line));
          });
          const lastNode = frag.lastChild;
          r.insertNode(frag);
          if (lastNode) { r.setStartAfter(lastNode); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
        }
      }
      el.dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste", data: text, bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true };
  }

  async function writeImage(dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    return true;
  }

  function toast(msg, ok = true) {
    if (window !== window.top) return;
    const el = document.createElement("dp-toast");
    el.textContent = msg;
    el.style.cssText =
      "all:initial;position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483647;" +
      `font:13px system-ui,sans-serif;color:#fff;background:${ok ? "#111827" : "#991b1b"};` +
      "padding:8px 14px;border-radius:8px;box-shadow:0 6px 20px #0005;transition:opacity .3s;";
    (document.body || document.documentElement).appendChild(el);
    setTimeout(() => (el.style.opacity = "0"), 1800);
    setTimeout(() => el.remove(), 2200);
  }

  window.__dpProbe = { last, textAtClick, imageAtClick, selectionText, forceInsert, writeImage, toast };
})();
