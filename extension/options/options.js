const $ = (id) => document.getElementById(id);
const { t } = DP;

let settings;
let local;

function flashSaved() {
  const el = $("saved");
  el.classList.add("show");
  clearTimeout(flashSaved.timer);
  flashSaved.timer = setTimeout(() => el.classList.remove("show"), 900);
}

async function save(patch) {
  settings = await DP.setSettings(patch);
  flashSaved();
}

// ---------------- Configurações simples (data-setting / data-radio) ----------------
function bindSettings() {
  document.querySelectorAll("[data-setting]").forEach((el) => {
    const key = el.dataset.setting;
    if (el.type === "checkbox") el.checked = !!settings[key];
    else el.value = settings[key];
    el.addEventListener("change", () => {
      let v = el.type === "checkbox" ? el.checked : el.type === "number" ? Math.max(0, Number(el.value) || 0) : el.value;
      const patch = { [key]: v };
      if (key === "minDelay" && v > settings.maxDelay) patch.maxDelay = v;
      if (key === "maxDelay" && v < settings.minDelay) patch.minDelay = v;
      save(patch).then(syncInputs);
    });
  });

  document.querySelectorAll("[data-radio]").forEach((seg) => {
    const key = seg.dataset.radio;
    const mark = () => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.value === settings[key]));
    mark();
    seg.querySelectorAll("button").forEach((b) =>
      b.addEventListener("click", async () => {
        const value = b.dataset.value;
        if (key === "engine" && value === "native") {
          const ok = await chrome.permissions.request({ permissions: ["debugger"] });
          if (!ok) return;
        }
        await save({ [key]: value });
        mark();
        if (key === "unlockMode") renderSites();
      })
    );
  });
}

function syncInputs() {
  document.querySelectorAll("[data-setting]").forEach((el) => {
    const v = settings[el.dataset.setting];
    if (el.type === "checkbox") el.checked = !!v;
    else if (document.activeElement !== el) el.value = v;
  });
}

// ---------------- Atalhos ----------------
async function renderCommands() {
  const cmds = await chrome.commands.getAll();
  const tbl = $("cmds");
  tbl.innerHTML = `<tr><th>${t("optAction")}</th><th>${t("optShortcut")}</th></tr>`;
  for (const c of cmds) {
    if (c.name === "_execute_action") c.description = t("optOpenPopup");
    const tr = document.createElement("tr");
    const a = document.createElement("td");
    a.textContent = c.description;
    const b = document.createElement("td");
    if (c.shortcut) {
      const k = document.createElement("kbd");
      k.textContent = c.shortcut;
      b.appendChild(k);
    } else {
      b.innerHTML = `<span class="muted">${t("optNotSet")}</span>`;
    }
    tr.append(a, b);
    tbl.appendChild(tr);
  }
}
$("editShortcuts").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

// ---------------- Lista ordenável (arrastar) ----------------
function makeSortable(ul, onReorder) {
  let dragged = null;
  ul.addEventListener("dragstart", (e) => {
    dragged = e.target.closest("li");
    dragged.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
  });
  ul.addEventListener("dragend", () => {
    if (!dragged) return;
    dragged.classList.remove("dragging");
    dragged = null;
    onReorder([...ul.children].map((li) => li.dataset.id));
  });
  ul.addEventListener("dragover", (e) => {
    e.preventDefault();
    const over = e.target.closest("li");
    if (!dragged || !over || over === dragged) return;
    const r = over.getBoundingClientRect();
    ul.insertBefore(dragged, e.clientY > r.top + r.height / 2 ? over.nextSibling : over);
  });
}

// ---------------- IA ----------------
function renderAis() {
  const ul = $("aiList");
  ul.innerHTML = "";
  for (const id of settings.aiOrder) {
    const ai = DP.aiById(id);
    if (!ai) continue;
    const li = document.createElement("li");
    li.dataset.id = id;
    li.draggable = true;
    li.innerHTML = `<span class="grip">⋮⋮</span><span class="grow"></span>`;
    li.querySelector(".grow").textContent = ai.name;
    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.className = "switch";
    sw.checked = settings.aiEnabled.includes(id);
    sw.addEventListener("change", () => {
      const set = new Set(settings.aiEnabled);
      sw.checked ? set.add(id) : set.delete(id);
      save({ aiEnabled: settings.aiOrder.filter((x) => set.has(x)) });
    });
    li.appendChild(sw);
    ul.appendChild(li);
  }
}
makeSortable($("aiList"), (order) => save({ aiOrder: order }));

// ---------------- Prompts ----------------
async function savePrompts() {
  await chrome.storage.local.set({ prompts: local.prompts });
  flashSaved();
}

function renderPrompts() {
  const ul = $("promptList");
  ul.innerHTML = "";
  for (const p of local.prompts) {
    const li = document.createElement("li");
    li.dataset.id = p.id;
    li.draggable = true;
    li.innerHTML = `
      <span class="grip">⋮⋮</span>
      <div class="prompt-edit">
        <div class="top">
          <input class="icon" maxlength="4">
          <input class="pname">
          <button class="icon-btn del" title="${t("delete")}">🗑️</button>
        </div>
        <textarea></textarea>
      </div>`;
    const [icon, name] = li.querySelectorAll("input");
    const text = li.querySelector("textarea");
    icon.value = p.icon || "";
    name.value = p.name;
    text.value = p.text;
    // inputs dentro de item arrastável: desativa o arrasto enquanto edita
    [icon, name, text].forEach((el) => {
      el.addEventListener("focus", () => (li.draggable = false));
      el.addEventListener("blur", () => (li.draggable = true));
      el.addEventListener("change", () => {
        Object.assign(p, { icon: icon.value, name: name.value, text: text.value });
        savePrompts();
      });
    });
    li.querySelector(".del").addEventListener("click", () => {
      if (!confirm(t("confirmDelete"))) return;
      local.prompts = local.prompts.filter((x) => x.id !== p.id);
      savePrompts().then(renderPrompts);
    });
    ul.appendChild(li);
  }
}
makeSortable($("promptList"), (order) => {
  local.prompts = order.map((id) => local.prompts.find((p) => p.id === id)).filter(Boolean);
  savePrompts();
});
$("addPrompt").addEventListener("click", () => {
  local.prompts.push({ id: DP.uid(), icon: "✨", name: t("optNewPrompt"), text: "{text}" });
  savePrompts().then(renderPrompts);
});
$("resetPrompts").addEventListener("click", () => {
  if (!confirm(t("confirmReset"))) return;
  local.prompts = DP.defaultPrompts();
  savePrompts().then(renderPrompts);
});

// ---------------- Sites ----------------
async function renderSites() {
  const sites = await DP.getSites();
  const tbl = $("siteTable");
  const hosts = Object.keys(sites).sort();
  $("noSites").hidden = hosts.length > 0;
  tbl.hidden = hosts.length === 0;
  tbl.innerHTML = `<tr><th>${t("optSite")}</th><th>${t("popupUnlock")}</th><th>${t("popupAggressive")}</th><th></th></tr>`;
  for (const h of hosts) {
    const s = sites[h];
    const tr = document.createElement("tr");
    const unlocked = s.unlock !== undefined ? s.unlock : settings.unlockMode === "global";
    tr.innerHTML = `<td></td><td><input type="checkbox" class="switch u"></td><td><input type="checkbox" class="switch a"></td><td><button class="icon-btn" title="${t("delete")}">🗑️</button></td>`;
    tr.cells[0].textContent = h;
    const u = tr.querySelector(".u"), a = tr.querySelector(".a");
    u.checked = unlocked;
    a.checked = !!s.aggressive && unlocked;
    u.addEventListener("change", async () => { await DP.setSite(h, { unlock: u.checked, ...(u.checked ? {} : { aggressive: false }) }); flashSaved(); renderSites(); });
    a.addEventListener("change", async () => { await DP.setSite(h, { aggressive: a.checked, ...(a.checked ? { unlock: true } : {}) }); flashSaved(); renderSites(); });
    tr.querySelector("button").addEventListener("click", async () => { await DP.removeSite(h); flashSaved(); renderSites(); });
    tbl.appendChild(tr);
  }
}
$("addSite").addEventListener("submit", async (e) => {
  e.preventDefault();
  let v = $("newHost").value.trim();
  const host = DP.hostOf(/^https?:\/\//.test(v) ? v : "https://" + v);
  if (!host) return;
  await DP.setSite(host, { unlock: true });
  $("newHost").value = "";
  flashSaved();
  renderSites();
});

// ---------------- Backup ----------------
$("export").addEventListener("click", async () => {
  const data = {
    app: "digitador-plus",
    version: chrome.runtime.getManifest().version,
    exportedAt: new Date().toISOString(),
    sync: await chrome.storage.sync.get(null),
    local: await chrome.storage.local.get(["snippets", "prompts", "draft"]),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `digitador-plus-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== "digitador-plus") throw new Error("formato");
    if (data.sync) await chrome.storage.sync.set(data.sync);
    if (data.local) await chrome.storage.local.set(data.local);
    alert(t("optImportOk"));
    location.reload();
  } catch (_) {
    alert(t("optImportFail"));
  }
});

$("reset").addEventListener("click", async () => {
  if (!confirm(t("confirmReset"))) return;
  await chrome.storage.sync.clear();
  await chrome.storage.local.remove("prompts");
  location.reload();
});

// ---------------- Estatísticas ----------------
function renderStats() {
  const s = { ...DP.DEFAULT_LOCAL.stats, ...local.stats };
  const n = (x) => Number(x || 0).toLocaleString();
  $("stats").innerHTML = `
    <b>${t("optStats")}</b><br>
    ⌨️ ${n(s.chars)} ${t("statChars")}<br>
    ▶ ${n(s.runs)} ${t("statRuns")}<br>
    📋 ${n(s.pastes)} ${t("statPastes")}<br>
    📄 ${n(s.copies)} ${t("statCopies")}<br>
    🤖 ${n(s.asks)} ${t("statAsks")}`;
}

// ---------------- Init ----------------
// ---------------- Idioma ----------------
function renderLanguages() {
  const sel = $("uiLanguage");
  const name = (code) => {
    const c = code.replace("_", "-");
    try {
      const own = new Intl.DisplayNames([c], { type: "language" }).of(c);
      const here = new Intl.DisplayNames([DP.lang()], { type: "language" }).of(c);
      return own === here ? own : `${own} — ${here}`;
    } catch (_) { return code; }
  };
  const opts = [["auto", t("optLanguageAuto")], ...DP_LOCALES.map((c) => [c, name(c)]).sort((a, b) => a[1].localeCompare(b[1]))];
  sel.innerHTML = "";
  for (const [v, label] of opts) sel.add(new Option(label, v, false, v === settings.uiLanguage));
  sel.addEventListener("change", async () => {
    await save({ uiLanguage: sel.value });
    location.reload();
  });
}

(async function init() {
  await DP.initI18n();
  DP.localize();
  if (location.hash === "#welcome") $("welcome").hidden = false;
  settings = await DP.getSettings();
  local = await DP.getLocal();
  bindSettings();
  renderLanguages();
  renderCommands();
  renderAis();
  renderPrompts();
  renderSites();
  renderStats();
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === "sync" && changes.sites) renderSites();
    if (area === "local" && changes.stats) { local.stats = changes.stats.newValue; renderStats(); }
  });
})();
