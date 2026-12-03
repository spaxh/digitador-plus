// Seleção de área da tela para "Captura para IA".
// window.__dpCapture.select(ais) -> Promise<{rect, dpr, target} | null>
(function () {
  if (window.__dpCapture) return;
  let labels = {};
  const t = (k) => labels[k] || (() => { try { return chrome.i18n.getMessage(k) || k; } catch (_) { return k; } })();

  function select(ais) {
    if (ais.labels) labels = ais.labels;
    return new Promise((resolve) => {
      const host = document.createElement("dp-capture");
      host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;";
      const root = host.attachShadow({ mode: "closed" });
      root.innerHTML = `
        <style>
          .layer{position:fixed;inset:0;cursor:crosshair;background:#0005}
          .sel{position:fixed;border:2px solid #22d3ee;box-shadow:0 0 0 9999px #0007;background:transparent;display:none}
          .hint{position:fixed;top:14px;left:50%;transform:translateX(-50%);font:13px system-ui,sans-serif;
                color:#fff;background:#111827;padding:7px 12px;border-radius:8px}
          .menu{position:fixed;display:none;flex-wrap:wrap;gap:6px;max-width:420px;font:12px system-ui,sans-serif}
          .menu button{font:inherit;color:#fff;background:#111827;border:1px solid #374151;border-radius:6px;padding:6px 10px;cursor:pointer}
          .menu button:hover{background:#374151}
          .menu .copy{background:#4f46e5;border-color:#4f46e5}
        </style>
        <div class="layer" id="layer"></div>
        <div class="sel" id="sel"></div>
        <div class="hint">${t("captureHint")}</div>
        <div class="menu" id="menu"></div>`;
      const $ = (id) => root.getElementById(id);
      const layer = $("layer"), sel = $("sel"), menu = $("menu");
      let start = null, rect = null;

      const finish = (val) => {
        window.removeEventListener("keydown", onKey, true);
        host.remove();
        // espera o navegador repintar sem a camada escura antes de capturar
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => resolve(val), 30)));
      };
      const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); } };
      window.addEventListener("keydown", onKey, true);

      layer.addEventListener("mousedown", (e) => {
        start = { x: e.clientX, y: e.clientY };
        menu.style.display = "none";
        sel.style.display = "block";
      });
      layer.addEventListener("mousemove", (e) => {
        if (!start) return;
        const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
        const w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
        rect = { x, y, w, h };
        Object.assign(sel.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
      });
      layer.addEventListener("mouseup", () => {
        start = null;
        if (!rect || rect.w < 6 || rect.h < 6) { sel.style.display = "none"; return; }
        layer.style.background = "transparent";
        menu.innerHTML = "";
        const add = (label, target, cls) => {
          const b = document.createElement("button");
          b.textContent = label;
          if (cls) b.className = cls;
          b.addEventListener("click", () => finish({ rect, dpr: devicePixelRatio, target }));
          menu.appendChild(b);
        };
        add("📋 " + t("captureCopyOnly"), "copy", "copy");
        if (ais.last) add("🎯 " + ais.last.name, "last");
        ais.list.forEach((a) => add(a.name, a.id));
        menu.style.display = "flex";
        const below = rect.y + rect.h + 8;
        menu.style.left = Math.max(8, Math.min(rect.x, innerWidth - 430)) + "px";
        menu.style.top = (below + 40 < innerHeight ? below : Math.max(8, rect.y - 44)) + "px";
      });

      (document.body || document.documentElement).appendChild(host);
    });
  }

  window.__dpCapture = { select };
})();
