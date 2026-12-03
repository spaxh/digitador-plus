// Service worker do Digitador+.
importScripts("lib/shared.js", "lib/plan.js", "content/ai-fill.js");

const { t } = DP;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// =====================================================================
// Desbloqueio: registro dinâmico dos content scripts por site
// =====================================================================
async function syncRegistrations() {
  const [settings, sites] = await Promise.all([DP.getSettings(), DP.getSites()]);
  const existing = await chrome.scripting.getRegisteredContentScripts();
  const ids = existing.map((s) => s.id).filter((id) => id.startsWith("dp-"));
  if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
  if (!settings.unlockMaster) return;

  const entries = Object.entries(sites);
  const pats = (hosts) => hosts.flatMap(DP.matchPatterns);
  const on = entries.filter(([, s]) => s.unlock === true || (s.aggressive && s.unlock !== false)).map(([h]) => h);
  const off = entries.filter(([, s]) => s.unlock === false).map(([h]) => h);
  const aggr = entries.filter(([, s]) => s.aggressive && s.unlock !== false).map(([h]) => h);

  const common = { runAt: "document_start", allFrames: true, persistAcrossSessions: true };
  const scripts = [];
  if (settings.unlockMode === "global") {
    scripts.push({ id: "dp-unlock", matches: ["<all_urls>"], excludeMatches: pats(off), js: ["content/unlock.js"], ...common });
  } else if (on.length) {
    scripts.push({ id: "dp-unlock", matches: pats(on), js: ["content/unlock.js"], ...common });
  }
  if (aggr.length) {
    scripts.push({ id: "dp-aggr", matches: pats(aggr), js: ["content/unlock-main.js"], world: "MAIN", ...common });
  }
  for (const s of scripts) {
    try {
      await chrome.scripting.registerContentScripts([s]);
    } catch (e) {
      console.warn("Digitador+: falha ao registrar", s.id, e);
    }
  }
}

async function stateForTab(tab) {
  const [settings, sites] = await Promise.all([DP.getSettings(), DP.getSites()]);
  const host = DP.hostOf(tab?.url || "");
  const st = settings.unlockMaster ? DP.siteState(host, sites, settings) : { unlock: false, aggressive: false };
  return { host, ...st, settings };
}

/** Aplica/remove o desbloqueio na aba sem precisar recarregar. */
async function applyLive(tab) {
  if (!tab?.id) return;
  const st = await stateForTab(tab);
  const target = { tabId: tab.id, allFrames: true };
  try {
    if (st.unlock) {
      await chrome.scripting.executeScript({ target, files: ["content/unlock.js"] });
      if (st.aggressive) await chrome.scripting.executeScript({ target, files: ["content/unlock-main.js"], world: "MAIN" });
    } else {
      await chrome.scripting.executeScript({ target, func: () => window.__dpUnlock && window.__dpUnlock.disable() });
    }
  } catch (_) {}
  await updateBadge(tab);
}

async function updateBadge(tab) {
  if (!tab?.id) return;
  const st = await stateForTab(tab);
  const text = !st.host ? "" : st.aggressive ? "MAX" : st.unlock ? "ON" : "";
  chrome.action.setBadgeText({ tabId: tab.id, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: st.aggressive ? "#dc2626" : "#16a34a" }).catch(() => {});
  chrome.contextMenus.update("dp-unlock", { checked: !!st.unlock }).catch(() => {});
}

async function toggleSite(tab, field = "unlock") {
  const st = await stateForTab(tab);
  if (!st.host) return toast(tab.id, t("errNotSupported"), false);
  if (field === "aggressive") {
    await DP.setSite(st.host, { aggressive: !st.aggressive, unlock: true });
  } else {
    await DP.setSite(st.rule || st.host, { unlock: !st.unlock, ...(st.unlock ? { aggressive: false } : {}) });
  }
  await syncRegistrations();
  await applyLive(tab);
  const now = await stateForTab(tab);
  toast(tab.id, now.unlock ? t("toastUnlocked", [st.host]) : t("toastLocked", [st.host]));
}

// =====================================================================
// Área de transferência (documento offscreen)
// =====================================================================
async function ensureOffscreen() {
  const has = await chrome.offscreen.hasDocument?.();
  if (has) return;
  try {
    await chrome.offscreen.createDocument({
      url: "offscreen/offscreen.html",
      reasons: ["CLIPBOARD"],
      justification: "Ler e escrever a área de transferência para colar à força e copiar texto.",
    });
  } catch (e) {
    if (!String(e).includes("single offscreen")) throw e;
  }
}

async function readClipboard() {
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ target: "offscreen", type: "read" });
  return r?.text || "";
}

async function writeClipboard(text) {
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ target: "offscreen", type: "write", text });
  return !!r?.ok;
}

// =====================================================================
// Utilidades de abas/frames
// =====================================================================
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function toast(tabId, msg, ok = true) {
  if (tabId == null) return;
  // (msg já vem traduzido por t(), que respeita o idioma escolhido)
  chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: (m, o) => window.__dpProbe && window.__dpProbe.toast(m, o),
    args: [msg, ok],
  }).catch(() => {});
}

async function ensureProbe(tabId) {
  // A página pode ter sido aberta antes da instalação: injeta o probe se faltar.
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content/probe.js"] }).catch(() => {});
}

async function selectedText(tabId) {
  await ensureProbe(tabId);
  const res = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => (window.__dpProbe ? window.__dpProbe.selectionText() : String(getSelection() || "")),
  }).catch(() => []);
  return (res.find((r) => r.result && r.result.trim()) || {}).result || "";
}

async function bumpStat(key, n = 1) {
  const { stats } = await DP.getLocal();
  const next = { ...DP.DEFAULT_LOCAL.stats, ...stats };
  if (!next.since) next.since = Date.now();
  next[key] = (next[key] || 0) + n;
  await chrome.storage.local.set({ stats: next });
}

// =====================================================================
// Digitação
// =====================================================================
const native = { active: false, stop: false, paused: false, tabId: null };

async function typeText(tabId, text, extra = {}) {
  if (!text) return toast(tabId, t("errEmpty"), false);
  const settings = await DP.getSettings();
  await DP.initI18n();
  const opts = { ...settings, ...extra, labels: overlayLabels() };
  const frameTarget = extra.frameId != null ? { tabId, frameIds: [extra.frameId] } : { tabId, allFrames: true };

  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["lib/plan.js", "content/typer.js"] });
  } catch (e) {
    return; // página protegida (chrome://, loja etc.)
  }

  if (opts.engine === "native" && (await chrome.permissions.contains({ permissions: ["debugger"] }))) {
    return nativeType(tabId, frameTarget, text, opts);
  }

  const results = await chrome.scripting.executeScript({
    target: frameTarget,
    func: (txt, o) => window.__dpTyper.start(txt, o),
    args: [text, opts],
  }).catch(() => []);
  const ok = results.some((r) => r.result && r.result.ok);
  if (!ok) {
    const busy = results.some((r) => r.result && r.result.reason === "busy");
    toast(tabId, busy ? t("errBusy") : t("errNoField"), false);
  } else {
    bumpStat("runs");
  }
}

async function stopTyping(tabId) {
  native.stop = true;
  if (tabId == null) return;
  chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => window.__dpTyper && window.__dpTyper.stop(),
  }).catch(() => {});
}

function overlayLabels() {
  const k = ["overlayPause", "overlayResume", "overlayStop", "overlayCountdown", "captureHint", "captureCopyOnly"];
  return Object.fromEntries(k.map((x) => [x, t(x)]));
}

// Motor nativo: eventos de teclado confiáveis (isTrusted = true) via chrome.debugger.
function vkFor(ch) {
  if (/^[a-z]$/i.test(ch)) return { code: "Key" + ch.toUpperCase(), vk: ch.toUpperCase().charCodeAt(0) };
  if (/^[0-9]$/.test(ch)) return { code: "Digit" + ch, vk: ch.charCodeAt(0) };
  if (ch === " ") return { code: "Space", vk: 32 };
  return { code: "", vk: 0 };
}

async function nativeType(tabId, frameTarget, text, opts) {
  if (native.active) return toast(tabId, t("errBusy"), false);
  // 1) contagem + descobrir em que frame está o campo focado
  const probes = await chrome.scripting.executeScript({
    target: frameTarget,
    func: async (o) => { const r = await window.__dpTyper.probe(o); return { ok: r.ok }; },
    args: [opts],
  }).catch(() => []);
  const hit = probes.find((r) => r.result && r.result.ok);
  if (!hit) return toast(tabId, t("errNoField"), false);
  const frameId = hit.frameId;

  const debuggee = { tabId };
  hookDetach();
  try {
    await chrome.debugger.attach(debuggee, "1.3");
  } catch (e) {
    return toast(tabId, t("errDebugger"), false);
  }
  Object.assign(native, { active: true, stop: false, paused: false, tabId });
  const send = (msg) => chrome.tabs.sendMessage(tabId, msg, { frameId }).catch(() => {});
  const cmd = (method, params) => chrome.debugger.sendCommand(debuggee, method, params);
  send({ dp: "native-begin", labels: opts.labels });
  bumpStat("runs");

  const plan = DPPlan.build(text, opts);
  const total = plan.filter((a) => a.t === "char").length;
  let remaining = DPPlan.estimateMs(plan);
  let done = 0;
  const mods = opts.newline === "shift-enter" ? 8 : 0;
  try {
    for (const a of plan) {
      const end = Date.now() + a.wait;
      while (Date.now() < end && !native.stop) await sleep(Math.min(40, end - Date.now()));
      while (native.paused && !native.stop) await sleep(100);
      if (native.stop) break;
      remaining -= a.wait;

      if (a.t === "back") {
        const p = { key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8 };
        await cmd("Input.dispatchKeyEvent", { type: "rawKeyDown", ...p });
        await cmd("Input.dispatchKeyEvent", { type: "keyUp", ...p });
        continue;
      }
      const ch = a.ch;
      if (ch === "\n") {
        if (opts.newline !== "skip") {
          const p = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers: mods };
          await cmd("Input.dispatchKeyEvent", { type: "rawKeyDown", ...p });
          await cmd("Input.dispatchKeyEvent", { type: "char", text: "\r", unmodifiedText: "\r", ...p });
          await cmd("Input.dispatchKeyEvent", { type: "keyUp", ...p });
        }
      } else if (ch.codePointAt(0) > 0xffff) {
        await cmd("Input.insertText", { text: ch });
      } else {
        const { code, vk } = vkFor(ch);
        const p = { key: ch, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
        await cmd("Input.dispatchKeyEvent", { type: "keyDown", text: ch, unmodifiedText: ch, ...p });
        await cmd("Input.dispatchKeyEvent", { type: "keyUp", ...p });
      }
      done++;
      if (opts.showOverlay !== false && (done % 3 === 0 || done === total)) {
        send({ dp: "native-progress", done, total, eta: remaining, paused: native.paused });
      }
    }
  } catch (e) {
    console.warn("Digitador+ (nativo):", e);
  } finally {
    await chrome.debugger.detach(debuggee).catch(() => {});
    send({ dp: "native-end" });
    native.active = false;
    bumpStat("chars", done);
  }
}

// =====================================================================
// Colar à força / copiar texto / copiar imagem
// =====================================================================
async function forcePaste(tabId, frameId) {
  const text = await readClipboard();
  if (!text) return toast(tabId, t("errClipboardEmpty"), false);
  await ensureProbe(tabId);
  const target = frameId != null ? { tabId, frameIds: [frameId] } : { tabId, allFrames: true };
  const res = await chrome.scripting.executeScript({
    target,
    func: (txt) => (window.__dpProbe ? window.__dpProbe.forceInsert(txt) : { ok: false }),
    args: [text],
  }).catch(() => []);
  if (res.some((r) => r.result && r.result.ok)) {
    bumpStat("pastes");
    await setLastAction({ kind: "paste" });
  } else {
    toast(tabId, t("errNoField"), false);
  }
}

async function copyTextAt(tabId, frameId) {
  await ensureProbe(tabId);
  const [r] = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId ?? 0] },
    func: () => (window.__dpProbe ? window.__dpProbe.textAtClick() : ""),
  }).catch(() => [{}]);
  const text = r?.result || "";
  if (!text) return toast(tabId, t("errNothingToCopy"), false);
  await writeClipboard(text);
  bumpStat("copies");
  toast(tabId, t("toastCopied", [String(text.length)]));
}

async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return `data:${blob.type || "image/png"};base64,${btoa(bin)}`;
}

async function toPngDataUrl(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  canvas.getContext("2d").drawImage(bmp, 0, 0);
  return blobToDataUrl(await canvas.convertToBlob({ type: "image/png" }));
}

async function copyImageAt(tabId, frameId, srcUrl) {
  await ensureProbe(tabId);
  const target = { tabId, frameIds: [frameId ?? 0] };
  let info = srcUrl ? { src: srcUrl } : null;
  if (!info) {
    const [r] = await chrome.scripting.executeScript({
      target, func: () => (window.__dpProbe ? window.__dpProbe.imageAtClick() : null),
    }).catch(() => [{}]);
    info = r?.result;
  }
  if (!info) return toast(tabId, t("errNoImage"), false);
  try {
    let dataUrl = info.dataUrl;
    if (info.src) dataUrl = await toPngDataUrl(await (await fetch(info.src)).blob());
    const [w] = await chrome.scripting.executeScript({
      target,
      func: async (d, svg) => {
        try {
          if (svg) {
            const img = new Image();
            img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
            await img.decode();
            const c = document.createElement("canvas");
            c.width = img.naturalWidth || 512; c.height = img.naturalHeight || 512;
            c.getContext("2d").drawImage(img, 0, 0);
            d = c.toDataURL("image/png");
          }
          await window.__dpProbe.writeImage(d);
          return true;
        } catch (e) { return String(e); }
      },
      args: [dataUrl || null, info.svg || null],
    });
    if (w?.result === true) { bumpStat("copies"); toast(tabId, t("toastImageCopied")); }
    else toast(tabId, t("errCopyImage"), false);
  } catch (e) {
    toast(tabId, t("errCopyImage"), false);
  }
}

// =====================================================================
// IA: perguntar com prompts, captura de área, última aba
// =====================================================================
async function rememberAiTab(tab) {
  const ai = tab?.url && DP.aiForUrl(tab.url);
  if (!ai) return;
  await chrome.storage.session.set({ lastAi: { tabId: tab.id, aiId: ai.id } });
  scheduleMenus();
}

async function lastAiTab() {
  const { lastAi } = await chrome.storage.session.get("lastAi");
  if (!lastAi) return null;
  try {
    const tab = await chrome.tabs.get(lastAi.tabId);
    const ai = DP.aiForUrl(tab.url);
    return ai ? { tab, ai } : null;
  } catch (_) {
    return null;
  }
}

function waitTabComplete(tabId, timeout = 20000) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(fn); clearTimeout(timer); resolve(); };
    const fn = (id, info) => id === tabId && info.status === "complete" && done();
    const timer = setTimeout(done, timeout);
    chrome.tabs.onUpdated.addListener(fn);
    chrome.tabs.get(tabId).then((tab) => tab.status === "complete" && done()).catch(done);
  });
}

async function applyPrompt(promptId, text) {
  if (!promptId || promptId === "raw") return text;
  const { prompts } = await DP.getLocal();
  const p = prompts.find((x) => x.id === promptId);
  if (!p) return text;
  return p.text.includes("{text}") ? p.text.replaceAll("{text}", text) : `${p.text}\n\n${text}`;
}

/** aiId pode ser "last" (última aba de IA usada). */
async function askAi(aiId, { text = "", image = null, promptId = null, fromTab = null } = {}) {
  const settings = await DP.getSettings();
  let tab = null;
  let ai = null;
  if (aiId === "last") {
    const last = await lastAiTab();
    if (!last) {
      ai = DP.enabledAis(settings)[0] || DP.AIS[0];
    } else {
      ({ tab, ai } = last);
    }
  } else {
    ai = DP.aiById(aiId);
    if (!ai) return;
    if (settings.aiReuseTab) {
      const tabs = await chrome.tabs.query({ url: ai.hosts.map((h) => `*://${h}/*`) });
      tab = tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null;
    }
  }

  const finalText = await applyPrompt(promptId, text);
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  } else {
    tab = await chrome.tabs.create({ url: ai.url, index: fromTab ? fromTab.index + 1 : undefined });
    await waitTabComplete(tab.id);
  }
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: dpFillAi,
    args: [{ text: finalText, image, autoSend: settings.aiAutoSend }],
  }).catch(() => [{}]);
  if (!r?.result?.ok) {
    // não achou a caixa: deixa o texto na área de transferência
    if (finalText) await writeClipboard(finalText);
    toast(tab.id, t("errAiBox"), false);
  }
  bumpStat("asks");
  await setLastAction({ kind: "ask", aiId, promptId });
  rememberAiTab(tab);
}

async function captureArea(tab) {
  if (!tab?.id) return;
  const settings = await DP.getSettings();
  const last = await lastAiTab();
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ["content/capture.js"] });
  } catch (_) {
    return;
  }
  await ensureProbe(tab.id);
  await DP.initI18n();
  const ais = {
    labels: overlayLabels(),
    list: DP.enabledAis(settings).map(({ id, name }) => ({ id, name })),
    last: last ? { name: `${t("menuLastAi")} (${last.ai.name})` } : null,
  };
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    func: (a) => window.__dpCapture.select(a),
    args: [ais],
  }).catch(() => [{}]);
  const sel = r?.result;
  if (!sel) return;

  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  const bmp = await createImageBitmap(await (await fetch(shot)).blob());
  const k = sel.dpr || 1;
  const w = Math.round(sel.rect.w * k), h = Math.round(sel.rect.h * k);
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d").drawImage(bmp, Math.round(sel.rect.x * k), Math.round(sel.rect.y * k), w, h, 0, 0, w, h);
  const dataUrl = await blobToDataUrl(await canvas.convertToBlob({ type: "image/png" }));

  // sempre copia para a área de transferência (a página ainda está focada)
  await chrome.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [0] },
    func: (d) => window.__dpProbe.writeImage(d).catch(() => false),
    args: [dataUrl],
  }).catch(() => {});

  if (sel.target === "copy") return toast(tab.id, t("toastImageCopied"));
  await askAi(sel.target === "last" ? "last" : sel.target, { image: dataUrl, fromTab: tab });
}

// =====================================================================
// Última ação
// =====================================================================
async function setLastAction(action) {
  await chrome.storage.local.set({ lastAction: { ...action, at: Date.now() } });
  scheduleMenus();
}

async function repeatLast(tab, info = {}) {
  const { lastAction } = await DP.getLocal();
  if (!lastAction) return;
  if (lastAction.kind === "paste") return forcePaste(tab.id, info.frameId);
  if (lastAction.kind === "ask") {
    const text = info.selectionText || (await selectedText(tab.id));
    if (!text) return toast(tab.id, t("errNoSelection"), false);
    return askAi(lastAction.aiId, { text, promptId: lastAction.promptId, fromTab: tab });
  }
}

// =====================================================================
// Menu de contexto
// =====================================================================
let menuTimer;
function scheduleMenus() {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(buildMenus, 150);
}

async function buildMenus() {
  await DP.initI18n();
  const [settings, local, last] = await Promise.all([DP.getSettings(), DP.getLocal(), lastAiTab()]);
  await chrome.contextMenus.removeAll();
  const add = (props) => chrome.contextMenus.create(props, () => void chrome.runtime.lastError);
  const ALL = ["page", "selection", "link", "image", "editable", "frame", "video", "audio"];
  const features = settings.unlockMaster || settings.menuWhenOff;

  if (features && settings.menuCopyText) add({ id: "dp-copy-text", title: t("menuCopyText"), contexts: ALL });
  if (features && settings.menuCopyImage) add({ id: "dp-copy-image", title: t("menuCopyImage"), contexts: ["image", "page", "frame", "link", "video"] });
  if (features && settings.menuForcePaste) add({ id: "dp-force-paste", title: t("menuForcePaste"), contexts: ["editable"] });

  if (features && settings.menuType) {
    add({ id: "dp-type", title: t("menuType"), contexts: ["editable"] });
    add({ id: "dp-type-draft", parentId: "dp-type", title: t("menuTypeDraft"), contexts: ["editable"] });
    add({ id: "dp-type-clip", parentId: "dp-type", title: t("menuTypeClipboard"), contexts: ["editable"] });
    if (local.snippets.length) {
      add({ id: "dp-type-sep", parentId: "dp-type", type: "separator", contexts: ["editable"] });
      local.snippets.slice(0, 30).forEach((s) =>
        add({ id: "dp-snip:" + s.id, parentId: "dp-type", title: s.name || s.text.slice(0, 40), contexts: ["editable"] })
      );
    }
  }

  if (features && settings.menuAskAi) {
    const prompts = local.prompts || [];
    add({ id: "dp-ask", title: t("menuAskAi"), contexts: ["selection"] });
    const promptItems = (parentId) => {
      add({ id: `${parentId}|raw`, parentId, title: t("menuJustText"), contexts: ["selection"] });
      if (prompts.length) add({ id: `${parentId}|sep`, parentId, type: "separator", contexts: ["selection"] });
      prompts.forEach((p) => add({ id: `${parentId}|${p.id}`, parentId, title: `${p.icon || "•"} ${p.name}`, contexts: ["selection"] }));
    };
    if (last) {
      add({ id: "dp-ask:last", parentId: "dp-ask", title: `🎯 ${t("menuLastAi")} (${last.ai.name})`, contexts: ["selection"] });
      promptItems("dp-ask:last");
      add({ id: "dp-ask-sep", parentId: "dp-ask", type: "separator", contexts: ["selection"] });
    }
    DP.enabledAis(settings).forEach((ai) => {
      add({ id: "dp-ask:" + ai.id, parentId: "dp-ask", title: ai.name, contexts: ["selection"] });
      promptItems("dp-ask:" + ai.id);
    });
  }

  if (features && settings.menuCapture) add({ id: "dp-capture", title: t("menuCapture"), contexts: ["page", "image", "frame", "link", "video"] });

  if (features && settings.menuRepeat && local.lastAction) {
    const la = local.lastAction;
    const label = la.kind === "paste" ? t("menuForcePaste") : `${DP.aiById(la.aiId)?.name || t("menuLastAi")}`;
    add({ id: "dp-repeat", title: `⚡ ${t("menuRepeat")}: ${label}`, contexts: la.kind === "paste" ? ["editable"] : ["selection"] });
  }

  add({ id: "dp-save-snippet", title: t("menuSaveSnippet"), contexts: ["selection"] });
  add({ id: "dp-unlock", type: "checkbox", title: t("menuUnlockSite"), contexts: ["page", "frame", "image", "link"] });
  if (settings.menuSettings) add({ id: "dp-settings", title: t("menuSettings"), contexts: ["page", "frame"] });

  const tab = await activeTab();
  if (tab) updateBadge(tab);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  const tabId = tab?.id;
  if (id === "dp-settings") return chrome.runtime.openOptionsPage();
  if (tabId == null) return;

  if (id === "dp-copy-text") return copyTextAt(tabId, info.frameId);
  if (id === "dp-copy-image") return copyImageAt(tabId, info.frameId, info.mediaType === "image" ? info.srcUrl : null);
  if (id === "dp-force-paste") return forcePaste(tabId, info.frameId);
  if (id === "dp-capture") return captureArea(tab);
  if (id === "dp-repeat") return repeatLast(tab, info);
  if (id === "dp-unlock") return toggleSite(tab);
  if (id === "dp-type-draft") {
    const { draft } = await DP.getLocal();
    return typeText(tabId, DP.expandVars(draft), { frameId: info.frameId, initialDelay: 120 });
  }
  if (id === "dp-type-clip") {
    return typeText(tabId, await readClipboard(), { frameId: info.frameId, initialDelay: 120 });
  }
  if (id.startsWith("dp-snip:")) {
    const { snippets } = await DP.getLocal();
    const s = snippets.find((x) => x.id === id.slice(8));
    if (!s) return;
    const clip = /\{\{\s*clipboard\s*\}\}/i.test(s.text) ? await readClipboard() : "";
    return typeText(tabId, DP.expandVars(s.text, clip), { frameId: info.frameId, initialDelay: 120 });
  }
  if (id === "dp-save-snippet" && info.selectionText) {
    const { snippets } = await DP.getLocal();
    const text = (await selectedText(tabId)) || info.selectionText;
    snippets.unshift({ id: DP.uid(), name: text.slice(0, 40), text, updatedAt: Date.now() });
    await chrome.storage.local.set({ snippets });
    return toast(tabId, t("toastSnippetSaved"));
  }
  if (id.startsWith("dp-ask:") && id.includes("|")) {
    const [aiPart, promptId] = id.split("|");
    const aiId = aiPart.slice(7);
    // info.selectionText perde quebras de linha; tenta pegar a seleção completa
    const text = (await selectedText(tabId)) || info.selectionText || "";
    return askAi(aiId, { text, promptId, fromTab: tab });
  }
});

// =====================================================================
// Atalhos de teclado
// =====================================================================
chrome.commands.onCommand.addListener(async (cmd, tabArg) => {
  const tab = tabArg?.id != null ? tabArg : await activeTab();
  if (!tab?.id) return;
  switch (cmd) {
    case "type-draft": {
      const { draft } = await DP.getLocal();
      return typeText(tab.id, DP.expandVars(draft), { initialDelay: 80 });
    }
    case "type-clipboard":
      return typeText(tab.id, await readClipboard(), { initialDelay: 80 });
    case "force-paste":
      return forcePaste(tab.id);
    case "toggle-unlock":
      return toggleSite(tab);
    case "capture-ai":
      return captureArea(tab);
    case "send-last-ai": {
      const text = await selectedText(tab.id);
      if (!text) return toast(tab.id, t("errNoSelection"), false);
      return askAi("last", { text, fromTab: tab });
    }
    case "repeat-last":
      return repeatLast(tab);
    case "stop-typing":
      return stopTyping(tab.id);
  }
});

// =====================================================================
// Mensagens (popup, opções, scripts de conteúdo)
// =====================================================================
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.dp) return;
  const tabId = sender.tab?.id;
  (async () => {
    switch (msg.dp) {
      case "type": {
        const tab = msg.tabId ? await chrome.tabs.get(msg.tabId) : await activeTab();
        let text = msg.text;
        if (msg.source === "clipboard") text = await readClipboard();
        const clip = !msg.source && /\{\{\s*clipboard\s*\}\}/i.test(text || "") ? await readClipboard() : "";
        await typeText(tab.id, DP.expandVars(text || "", clip), msg.opts || {});
        return { ok: true };
      }
      case "stop":
        await stopTyping(msg.tabId ?? (await activeTab())?.id);
        return { ok: true };
      case "toggle-site": {
        const tab = await chrome.tabs.get(msg.tabId);
        await toggleSite(tab, msg.field);
        return stateForTab(tab);
      }
      case "apply-tab": {
        const tab = await chrome.tabs.get(msg.tabId);
        await syncRegistrations();
        await applyLive(tab);
        return stateForTab(tab);
      }
      case "state": {
        const tab = await chrome.tabs.get(msg.tabId);
        return { ...(await stateForTab(tab)), native: native.active };
      }
      case "capture":
        await captureArea(await chrome.tabs.get(msg.tabId));
        return { ok: true };
      case "force-paste":
        await forcePaste(msg.tabId);
        return { ok: true };
      case "read-clipboard":
        return { text: await readClipboard() };
      case "done":
        if (msg.chars) await bumpStat("chars", msg.chars);
        return { ok: true };
      case "native-stop":
        native.stop = true;
        return { ok: true };
      case "native-pause":
        native.paused = !native.paused;
        if (native.tabId != null) {
          chrome.tabs.sendMessage(native.tabId, { dp: "native-progress", done: 0, total: 0, eta: 0, paused: native.paused, showOverlay: false }).catch(() => {});
        }
        return { ok: true };
    }
  })().then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true;
});

// =====================================================================
// Ciclo de vida
// =====================================================================
chrome.runtime.onInstalled.addListener(async (details) => {
  // completa configurações novas sem apagar as do usuário
  const settings = await DP.getSettings();
  const missing = DP.DEFAULT_SETTINGS.aiOrder.filter((id) => !settings.aiOrder.includes(id));
  await chrome.storage.sync.set({ settings: { ...settings, aiOrder: [...settings.aiOrder, ...missing] } });
  const local = await chrome.storage.local.get(null);
  if (!local.stats) await chrome.storage.local.set({ stats: { ...DP.DEFAULT_LOCAL.stats, since: Date.now() } });

  await syncRegistrations();
  await buildMenus();
  // injeta o probe nas abas já abertas
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  tabs.forEach((tb) => ensureProbe(tb.id));
  if (details.reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html#welcome") });
});

chrome.runtime.onStartup.addListener(() => {
  syncRegistrations();
  buildMenus();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && (changes.settings || changes.sites)) {
    syncRegistrations();
    scheduleMenus();
  }
  if (area === "local" && (changes.snippets || changes.prompts)) scheduleMenus();
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  updateBadge(tab);
  rememberAiTab(tab);
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "loading" || info.url) updateBadge(tab);
  if (info.status === "complete" && tab.active) rememberAiTab(tab);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (native.tabId === tabId) native.stop = true;
  const { lastAi } = await chrome.storage.session.get("lastAi");
  if (lastAi?.tabId === tabId) {
    await chrome.storage.session.remove("lastAi");
    scheduleMenus();
  }
});

// chrome.debugger só existe depois que o usuário concede a permissão opcional
let detachHooked = false;
function hookDetach() {
  if (detachHooked || !chrome.debugger) return;
  detachHooked = true;
  chrome.debugger.onDetach.addListener((src) => {
    if (src.tabId === native.tabId) native.stop = true;
  });
}
hookDetach();
chrome.permissions.onAdded.addListener(hookDetach);
