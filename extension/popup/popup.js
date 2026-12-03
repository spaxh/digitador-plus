const $ = (id) => document.getElementById(id);
const { t } = DP;

let tab = null;
let settings = null;
let snippets = [];
let editingId = null;

// ---------------- Inicialização ----------------
(async function init() {
  await DP.initI18n();
  DP.localize();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  settings = await DP.getSettings();
  const local = await DP.getLocal();
  snippets = local.snippets;
  $("draft").value = local.draft;
  loadTypingControls();
  updateCount();
  renderSnippets();
  await refreshSite();
})();

async function refreshSite() {
  const host = DP.hostOf(tab?.url || "");
  $("host").textContent = host || t("popupNoSite");
  const usable = !!host;
  ["unlock", "aggressive", "forcePaste", "capture", "type", "typeClip"].forEach((id) => ($(id).disabled = !usable));
  if (!usable) { setBadge(null); return; }
  const st = await chrome.runtime.sendMessage({ dp: "state", tabId: tab.id });
  $("unlock").checked = !!st.unlock;
  $("aggressive").checked = !!st.aggressive;
  $("unlock").disabled = $("aggressive").disabled = !settings.unlockMaster;
  $("masterOff").hidden = settings.unlockMaster;
  setBadge(st);
}

function setBadge(st) {
  const b = $("badge");
  b.className = "pill";
  if (!st) { b.textContent = "—"; return; }
  if (st.aggressive) { b.textContent = t("statusMax"); b.classList.add("max"); }
  else if (st.unlock) { b.textContent = t("statusOn"); b.classList.add("on"); }
  else b.textContent = t("statusOff");
}

// ---------------- Site ----------------
$("unlock").addEventListener("change", async () => {
  const st = await chrome.runtime.sendMessage({ dp: "toggle-site", tabId: tab.id, field: "unlock" });
  $("unlock").checked = !!st.unlock;
  $("aggressive").checked = !!st.aggressive;
  setBadge(st);
  if (!st.unlock) $("reload").hidden = false;
});

$("aggressive").addEventListener("change", async () => {
  const st = await chrome.runtime.sendMessage({ dp: "toggle-site", tabId: tab.id, field: "aggressive" });
  $("unlock").checked = !!st.unlock;
  $("aggressive").checked = !!st.aggressive;
  setBadge(st);
  $("reload").hidden = false;
});

$("reloadBtn").addEventListener("click", () => {
  chrome.tabs.reload(tab.id);
  window.close();
});

$("openOptions").addEventListener("click", () => chrome.runtime.openOptionsPage());

$("forcePaste").addEventListener("click", () => {
  // fecha o popup para o foco voltar ao campo da página
  chrome.runtime.sendMessage({ dp: "force-paste", tabId: tab.id });
  setTimeout(() => window.close(), 50);
});

$("capture").addEventListener("click", () => {
  chrome.runtime.sendMessage({ dp: "capture", tabId: tab.id });
  window.close();
});

// ---------------- Abas ----------------
document.querySelectorAll(".tab").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    $("tab-type").hidden = btn.dataset.tab !== "type";
    $("tab-snippets").hidden = btn.dataset.tab !== "snippets";
  })
);

// ---------------- Digitação ----------------
function presetFor(min, max) {
  for (const [k, [a, b]] of Object.entries(DP.SPEED_PRESETS)) if (a === min && b === max) return k;
  return "custom";
}

function loadTypingControls() {
  $("min").value = settings.minDelay;
  $("max").value = settings.maxDelay;
  $("humanize").checked = settings.humanize;
  $("typoRate").value = String(settings.typoRate);
  if (!$("typoRate").value) $("typoRate").value = "0";
  $("countdown").value = String(settings.countdown);
  if (!$("countdown").value) $("countdown").value = "0";
  $("newline").value = settings.newline;
  markSpeed(presetFor(settings.minDelay, settings.maxDelay));
}

function markSpeed(key) {
  document.querySelectorAll("#speed button").forEach((b) => b.classList.toggle("active", b.dataset.speed === key));
  $("custom").hidden = key !== "custom";
}

async function saveTyping(patch) {
  settings = await DP.setSettings(patch);
  updateCount();
}

document.querySelectorAll("#speed button").forEach((b) =>
  b.addEventListener("click", () => {
    const key = b.dataset.speed;
    markSpeed(key);
    if (key !== "custom") {
      const [minDelay, maxDelay] = DP.SPEED_PRESETS[key];
      $("min").value = minDelay;
      $("max").value = maxDelay;
      saveTyping({ minDelay, maxDelay });
    }
  })
);

["min", "max"].forEach((id) =>
  $(id).addEventListener("input", () => {
    const minDelay = Math.max(0, Number($("min").value) || 0);
    const maxDelay = Math.max(minDelay, Number($("max").value) || 0);
    saveTyping({ minDelay, maxDelay });
  })
);
$("humanize").addEventListener("change", () => saveTyping({ humanize: $("humanize").checked }));
$("typoRate").addEventListener("change", () => saveTyping({ typoRate: Number($("typoRate").value) }));
$("countdown").addEventListener("change", () => saveTyping({ countdown: Number($("countdown").value) }));
$("newline").addEventListener("change", () => saveTyping({ newline: $("newline").value }));

let draftTimer;
$("draft").addEventListener("input", () => {
  updateCount();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => chrome.storage.local.set({ draft: $("draft").value }), 200);
});

function fmtTime(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `~${s}s`;
  return `~${Math.floor(s / 60)}min ${s % 60}s`;
}

function updateCount() {
  const text = $("draft").value;
  $("count").textContent = Array.from(text).length;
  const plan = DPPlan.build(text, settings || DP.DEFAULT_SETTINGS);
  $("eta").textContent = fmtTime(DPPlan.estimateMs(plan) + (settings?.countdown || 0) * 1000);
}

async function startTyping(source) {
  const text = $("draft").value;
  if (!source && !text) {
    $("status").textContent = t("errEmpty");
    return;
  }
  await chrome.storage.local.set({ draft: text });
  chrome.runtime.sendMessage({ dp: "type", tabId: tab.id, text, source });
  // fecha o popup para o foco voltar ao campo que estava selecionado
  setTimeout(() => window.close(), 60);
}

$("type").addEventListener("click", () => startTyping(null));
$("typeClip").addEventListener("click", () => startTyping("clipboard"));
$("stop").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ dp: "stop", tabId: tab.id });
  $("status").textContent = t("statusStopped");
});

// Ctrl+Enter no texto = digitar
$("draft").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); startTyping(null); }
});

// ---------------- Snippets ----------------
function renderSnippets() {
  const q = $("search").value.trim().toLowerCase();
  const list = $("snippets");
  list.innerHTML = "";
  const items = snippets.filter((s) => !q || s.name.toLowerCase().includes(q) || s.text.toLowerCase().includes(q));
  $("emptySnippets").hidden = items.length > 0;
  for (const s of items) {
    const li = document.createElement("li");
    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = s.name || t("popupUntitled");
    const prev = document.createElement("div");
    prev.className = "prev";
    prev.textContent = s.text.replace(/\s+/g, " ").slice(0, 80);
    info.append(name, prev);

    const mk = (label, title, fn) => {
      const b = document.createElement("button");
      b.className = "icon-btn";
      b.textContent = label;
      b.title = title;
      b.addEventListener("click", fn);
      return b;
    };
    li.append(
      info,
      mk("⌨️", t("popupType"), () => {
        chrome.runtime.sendMessage({ dp: "type", tabId: tab.id, text: s.text });
        setTimeout(() => window.close(), 60);
      }),
      mk("📝", t("popupUseAsDraft"), async () => {
        $("draft").value = s.text;
        await chrome.storage.local.set({ draft: s.text });
        updateCount();
        document.querySelector('.tab[data-tab="type"]').click();
      }),
      mk("✏️", t("edit"), () => openEditor(s)),
      mk("🗑️", t("delete"), async () => {
        if (!confirm(t("confirmDelete"))) return;
        snippets = snippets.filter((x) => x.id !== s.id);
        await chrome.storage.local.set({ snippets });
        renderSnippets();
      })
    );
    list.appendChild(li);
  }
}

function openEditor(s) {
  editingId = s ? s.id : null;
  $("snipName").value = s ? s.name : "";
  $("snipText").value = s ? s.text : $("draft").value;
  $("editor").hidden = false;
  $("snipName").focus();
}

$("newSnippet").addEventListener("click", () => openEditor(null));
$("cancelEdit").addEventListener("click", () => ($("editor").hidden = true));
$("search").addEventListener("input", renderSnippets);
$("editor").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = { name: $("snipName").value.trim(), text: $("snipText").value, updatedAt: Date.now() };
  if (editingId) snippets = snippets.map((s) => (s.id === editingId ? { ...s, ...data } : s));
  else snippets.unshift({ id: DP.uid(), ...data });
  await chrome.storage.local.set({ snippets });
  $("editor").hidden = true;
  renderSnippets();
});
