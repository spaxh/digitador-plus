// Motor de digitação (modo DOM) + painel de progresso.
// Injetado sob demanda via chrome.scripting em todos os frames da aba.
(function () {
  if (window.__dpTyper) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const TEXT_INPUT = /^(text|search|email|url|tel|password|number)$/i;
  let labels = {};
  const t = (k, s) => {
    if (labels[k]) return labels[k];
    try { return chrome.i18n.getMessage(k, s) || k; } catch (_) { return k; }
  };

  const state = {
    running: false,
    paused: false,
    stop: false,
    native: false, // digitação conduzida pelo service worker (chrome.debugger)
  };

  function deepActive(doc = document) {
    let el = doc.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function isEditable(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === "TEXTAREA") return !el.readOnly && !el.disabled;
    if (el.tagName === "INPUT") return TEXT_INPUT.test(el.type || "text") && !el.readOnly && !el.disabled;
    return false;
  }

  // ---------- Painel (shadow DOM, isolado do CSS do site) ----------
  let host, ui;
  function overlay() {
    if (ui) return ui;
    host = document.createElement("dp-typer-overlay");
    host.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>
        .box{font:12px/1.3 system-ui,sans-serif;color:#e5e7eb;background:#111827f2;border:1px solid #374151;
             border-radius:10px;padding:10px 12px;min-width:220px;box-shadow:0 8px 24px #0006;user-select:none}
        .top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
        b{font-weight:600;color:#fff}
        .bar{height:6px;background:#374151;border-radius:3px;overflow:hidden}
        .fill{height:100%;width:0;background:linear-gradient(90deg,#6366f1,#22d3ee);transition:width .15s}
        .row{display:flex;gap:6px;margin-top:8px}
        button{flex:1;font:inherit;color:#fff;background:#374151;border:0;border-radius:6px;padding:5px;cursor:pointer}
        button:hover{background:#4b5563}
        .stop{background:#b91c1c}.stop:hover{background:#dc2626}
        .muted{color:#9ca3af}
        .big{font-size:28px;text-align:center;font-weight:700;color:#fff;padding:4px 0}
      </style>
      <div class="box">
        <div class="top"><b>Digitador+</b><span class="muted" id="info"></span></div>
        <div class="big" id="count" hidden></div>
        <div class="bar" id="barw"><div class="fill" id="fill"></div></div>
        <div class="row">
          <button id="pause"></button>
          <button id="stop" class="stop"></button>
        </div>
      </div>`;
    const $ = (id) => root.getElementById(id);
    ui = { info: $("info"), fill: $("fill"), pause: $("pause"), stop: $("stop"), count: $("count"), barw: $("barw") };
    ui.pause.textContent = t("overlayPause");
    ui.stop.textContent = t("overlayStop");
    // mousedown com preventDefault: não rouba o foco do campo
    ui.pause.addEventListener("mousedown", (e) => e.preventDefault());
    ui.stop.addEventListener("mousedown", (e) => e.preventDefault());
    ui.pause.addEventListener("click", () => togglePause());
    ui.stop.addEventListener("click", () => stop());
    (document.body || document.documentElement).appendChild(host);
    return ui;
  }

  function showCountdown(n) {
    const o = overlay();
    o.count.hidden = false;
    o.barw.hidden = true;
    o.count.textContent = n;
    o.info.textContent = t("overlayCountdown");
  }

  function updateOverlay(done, total, etaMs) {
    const o = overlay();
    o.count.hidden = true;
    o.barw.hidden = false;
    o.fill.style.width = (total ? (done / total) * 100 : 0) + "%";
    const eta = etaMs > 0 ? ` · ~${Math.ceil(etaMs / 1000)}s` : "";
    o.info.textContent = `${done}/${total}${eta}`;
    o.pause.textContent = state.paused ? t("overlayResume") : t("overlayPause");
  }

  function hideOverlay() {
    if (host) host.remove();
    host = ui = null;
  }

  // ---------- Controles ----------
  function stop() {
    if (state.native) chrome.runtime.sendMessage({ dp: "native-stop" }).catch(() => {});
    state.stop = true;
    state.paused = false;
  }

  function togglePause() {
    if (state.native) {
      chrome.runtime.sendMessage({ dp: "native-pause" }).catch(() => {});
      return;
    }
    state.paused = !state.paused;
    if (ui) ui.pause.textContent = state.paused ? t("overlayResume") : t("overlayPause");
  }

  function onKey(e) {
    if (!e.isTrusted) return;
    if (e.key === "Escape" && (state.running || state.native)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stop();
    }
  }
  window.addEventListener("keydown", onKey, true);

  // ---------- Inserção de caracteres ----------
  function keyInfo(ch) {
    if (ch === "\n") return { key: "Enter", code: "Enter", keyCode: 13 };
    if (/^[a-z]$/i.test(ch)) return { key: ch, code: "Key" + ch.toUpperCase(), keyCode: ch.toUpperCase().charCodeAt(0) };
    if (/^[0-9]$/.test(ch)) return { key: ch, code: "Digit" + ch, keyCode: ch.charCodeAt(0) };
    if (ch === " ") return { key: " ", code: "Space", keyCode: 32 };
    return { key: ch, code: "", keyCode: 0 };
  }

  function fire(el, type, info, extra = {}) {
    const ev = new KeyboardEvent(type, {
      key: info.key, code: info.code, keyCode: info.keyCode, which: info.keyCode,
      bubbles: true, cancelable: true, composed: true, ...extra,
    });
    return el.dispatchEvent(ev); // false = site chamou preventDefault
  }

  function setterFor(el) {
    const proto = el.tagName === "INPUT" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    return Object.getOwnPropertyDescriptor(proto, "value").set;
  }

  function insertFallback(el, ch, isBreak) {
    const data = { inputType: isBreak ? "insertLineBreak" : "insertText", data: isBreak ? null : ch, bubbles: true, composed: true };
    if (!el.dispatchEvent(new InputEvent("beforeinput", { ...data, cancelable: true }))) return;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const v = el.value;
      let s = v.length, f = v.length;
      try { if (el.selectionStart != null) { s = el.selectionStart; f = el.selectionEnd; } } catch (_) {}
      setterFor(el).call(el, v.slice(0, s) + ch + v.slice(f));
      try { el.setSelectionRange(s + ch.length, s + ch.length); } catch (_) {}
    } else {
      const sel = el.ownerDocument.getSelection();
      if (!sel.rangeCount) return;
      const r = sel.getRangeAt(0);
      r.deleteContents();
      const node = isBreak ? document.createElement("br") : document.createTextNode(ch);
      r.insertNode(node);
      r.setStartAfter(node);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    el.dispatchEvent(new InputEvent("input", data));
  }

  // Em contenteditable dentro de "user-select: none" pode não haver cursor:
  // posiciona no fim do campo para que a inserção funcione.
  function ensureCaret(el) {
    if (!el.isContentEditable) return;
    const sel = el.ownerDocument.getSelection();
    if (sel.rangeCount && el.contains(sel.getRangeAt(0).startContainer)) return;
    if (getComputedStyle(el).userSelect === "none") el.style.setProperty("user-select", "text", "important");
    const r = el.ownerDocument.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function typeChar(el, ch, opts) {
    ensureCaret(el);
    const isBreak = ch === "\n";
    if (isBreak && (el.tagName === "INPUT" || opts.newline === "skip")) return true;
    const info = keyInfo(ch);
    const mods = isBreak && opts.newline === "shift-enter" ? { shiftKey: true } : {};
    const allowed = fire(el, "keydown", info, mods);
    if (isBreak && !allowed) {
      // o site tratou o Enter sozinho (ex.: chats); não inserimos nada
      fire(el, "keyup", info, mods);
      return true;
    }
    fire(el, "keypress", info, { ...mods, charCode: isBreak ? 13 : ch.codePointAt(0) });

    let ok = false;
    try {
      ok = isBreak
        ? el.isContentEditable
          ? document.execCommand("insertLineBreak") || document.execCommand("insertParagraph")
          : document.execCommand("insertText", false, "\n")
        : document.execCommand("insertText", false, ch);
    } catch (_) {}
    if (!ok) insertFallback(el, isBreak ? "\n" : ch, isBreak && el.isContentEditable);

    fire(el, "keyup", info, mods);
    return true;
  }

  function backspace(el) {
    const info = { key: "Backspace", code: "Backspace", keyCode: 8 };
    if (!fire(el, "keydown", info)) return fire(el, "keyup", info);
    let ok = false;
    try { ok = document.execCommand("delete"); } catch (_) {}
    if (!ok) {
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
        const s = el.selectionStart ?? el.value.length;
        const f = el.selectionEnd ?? s;
        const start = s === f ? Math.max(0, s - 1) : s;
        setterFor(el).call(el, el.value.slice(0, start) + el.value.slice(f));
        try { el.setSelectionRange(start, start); } catch (_) {}
      } else {
        const sel = el.ownerDocument.getSelection();
        if (sel.rangeCount && sel.isCollapsed && sel.modify) sel.modify("extend", "backward", "character");
        if (sel.rangeCount) sel.getRangeAt(0).deleteContents();
      }
      el.dispatchEvent(new InputEvent("input", { inputType: "deleteContentBackward", bubbles: true }));
    }
    fire(el, "keyup", info);
  }

  // ---------- Fluxo principal ----------
  async function waitFor(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (state.stop) return false;
      await sleep(Math.min(50, end - Date.now()));
    }
    while (state.paused && !state.stop) await sleep(100);
    return !state.stop;
  }

  async function countdown(seconds) {
    if (window !== window.top || seconds <= 0) return;
    for (let i = seconds; i > 0; i--) {
      showCountdown(i);
      await sleep(1000);
    }
    hideOverlay();
  }

  /** Espera a contagem e verifica se ESTE frame tem um campo editável focado. */
  async function probe(opts) {
    if (opts.labels) labels = opts.labels;
    await sleep(opts.initialDelay ?? 350);
    await countdown(opts.countdown || 0);
    if (opts.countdown && window !== window.top) await sleep(opts.countdown * 1000);
    await sleep(60);
    const el = deepActive();
    if (!document.hasFocus() || !isEditable(el)) return { ok: false, reason: "no-field" };
    return { ok: true, el };
  }

  async function start(text, opts) {
    if (opts.labels) labels = opts.labels;
    if (state.running || state.native) return { ok: false, reason: "busy" };
    const p = await probe(opts);
    if (!p.ok) return p;
    run(p.el, text, opts); // continua em segundo plano
    return { ok: true };
  }

  async function run(el, text, opts) {
    state.running = true;
    state.stop = false;
    state.paused = false;
    const plan = DPPlan.build(text, opts);
    const total = plan.filter((a) => a.t === "char").length;
    let remaining = DPPlan.estimateMs(plan);
    let done = 0;
    const withUi = opts.showOverlay !== false && plan.length > 1;
    let typed = 0;
    try {
      for (const a of plan) {
        if (a.wait && !(await waitFor(a.wait))) break;
        if (state.stop || !el.isConnected) break;
        remaining -= a.wait;
        if (deepActive() !== el) el.focus();
        if (a.t === "back") backspace(el);
        else {
          typeChar(el, a.ch, opts);
          done++;
          typed++;
        }
        if (withUi && (done % 3 === 0 || done === total)) updateOverlay(done, total, remaining);
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } finally {
      state.running = false;
      hideOverlay();
      chrome.runtime.sendMessage({ dp: "done", chars: typed, stopped: state.stop }).catch(() => {});
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || !msg.dp) return;
    switch (msg.dp) {
      case "stop": stop(); break;
      case "pause": togglePause(); break;
      case "native-begin": state.native = true; if (msg.labels) labels = msg.labels; break;
      case "native-progress":
        state.paused = !!msg.paused;
        if (msg.showOverlay !== false) updateOverlay(msg.done, msg.total, msg.eta);
        break;
      case "native-end": state.native = false; state.paused = false; hideOverlay(); break;
      case "countdown":
        if (msg.n > 0) showCountdown(msg.n); else hideOverlay();
        break;
      default: return;
    }
    reply({ ok: true });
  });

  window.__dpTyper = { start, probe, stop, togglePause, isEditable };
})();
