// Teste ponta a ponta: carrega a extensão num Chromium real e valida
// digitação, desbloqueio, colar à força e copiar texto.
// Uso: node tests/e2e.mjs   (requer o pacote "playwright")
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const extPath = path.resolve(here, "../extension");
const shots = process.env.SHOTS_DIR || path.join(os.tmpdir(), "digitador-shots");
fs.mkdirSync(shots, { recursive: true });

const html = fs.readFileSync(path.join(here, "fixture.html"));
const server = http.createServer((_req, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(html); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL_ = `http://localhost:${server.address().port}/`;

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([name, true]); console.log("✔", name); }
  catch (e) { results.push([name, false]); console.log("✘", name, "\n   ", e.message); }
}
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || "esperado"}: ${JSON.stringify(b)} — obtido ${JSON.stringify(a)}`); }

const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "dp-profile-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`, `--lang=${process.env.DP_LANG || "pt-BR"}`],
  permissions: ["clipboard-read", "clipboard-write"],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker");
const extId = new URL(sw.url()).host;
await new Promise((r) => setTimeout(r, 800)); // onInstalled

// fecha a página de opções aberta na instalação
for (const p of ctx.pages()) if (p.url().includes("options")) await p.close();

const page = await ctx.newPage();
await page.goto(URL_);
const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: u + "*" }))[0].id, URL_);
const fast = { minDelay: 0, maxDelay: 0, humanize: false, typoRate: 0, countdown: 0, initialDelay: 50, showOverlay: false };

await test("digita em textarea (com quebra de linha e acentos)", async () => {
  await page.click("#ta");
  await sw.evaluate(([id, o]) => typeText(id, "Olá, mundo! ção\nLinha 2 😀", o), [tabId, fast]);
  await page.waitForFunction(() => document.querySelector("#ta").value.endsWith("😀"), null, { timeout: 5000 });
  eq(await page.$eval("#ta", (e) => e.value), "Olá, mundo! ção\nLinha 2 😀");
});

await test("digita em input controlado (dispara eventos input)", async () => {
  await page.click("#inp");
  await sw.evaluate(([id, o]) => typeText(id, "abc 123", o), [tabId, fast]);
  await page.waitForFunction(() => window.__mirror === "abc 123", null, { timeout: 5000 });
});

await test("digita em contenteditable", async () => {
  await page.click("#ce");
  await sw.evaluate(([id, o]) => typeText(id, "rich text", o), [tabId, fast]);
  await page.waitForFunction(() => document.querySelector("#ce").innerText.replace(/\u00a0/g, " ").trim() === "rich text", null, { timeout: 5000 });
});

await test("erros de digitação são corrigidos com Backspace", async () => {
  await page.fill("#ta", "");
  await page.click("#ta");
  await sw.evaluate(([id, o]) => typeText(id, "qualquer texto aqui", { ...o, typoRate: 20 }), [tabId, fast]);
  await page.waitForFunction(() => document.querySelector("#ta").value.length >= 19, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  eq(await page.$eval("#ta", (e) => e.value), "qualquer texto aqui");
});

await test("Esc interrompe a digitação", async () => {
  await page.fill("#ta", "");
  await page.click("#ta");
  await sw.evaluate(([id, o]) => typeText(id, "x".repeat(200), { ...o, minDelay: 20, maxDelay: 20 }), [tabId, fast]);
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const n = (await page.$eval("#ta", (e) => e.value)).length;
  if (!(n > 0 && n < 200)) throw new Error("digitou " + n);
});

await test("sem campo focado mostra aviso e não digita", async () => {
  await page.click("h1");
  const before = await page.$eval("#ta", (e) => e.value);
  await sw.evaluate(([id, o]) => typeText(id, "nada", o), [tabId, fast]);
  await page.waitForSelector("dp-toast", { timeout: 3000 });
  eq(await page.$eval("#ta", (e) => e.value), before);
});

await test("sem desbloqueio, o site bloqueia cópia", async () => {
  await page.evaluate(() => document.dispatchEvent(new Event("copy", { bubbles: true })));
  eq(await page.evaluate(() => window.__copyBlocked), 1, "bloqueio do site deveria rodar");
});

await test("desbloqueio normal: cópia/menu/seleção liberados após recarregar", async () => {
  await sw.evaluate(async () => { await DP.setSite("localhost", { unlock: true }); await syncRegistrations(); });
  await page.reload();
  const r = await page.evaluate(() => {
    const p = document.getElementById("protected");
    p.dispatchEvent(new Event("copy", { bubbles: true, cancelable: true }));
    const ctx = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    p.dispatchEvent(ctx);
    p.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }));
    return { copy: window.__copyBlocked, ctxB: window.__ctxBlocked, inline: window.__inlineCtx || 0,
             sel: window.__selBlocked, prevented: ctx.defaultPrevented, us: getComputedStyle(document.body).userSelect };
  });
  eq(r.copy, 0, "copy bloqueado"); eq(r.ctxB, 0, "menu bloqueado"); eq(r.inline, 0, "handler inline rodou");
  eq(r.sel, 0, "seleção bloqueada"); eq(r.prevented, false, "defaultPrevented"); eq(r.us, "text", "user-select");
});

await test("desbloqueio ao vivo pode ser desligado sem recarregar", async () => {
  await sw.evaluate(async (id) => { await DP.setSite("localhost", { unlock: false }); await syncRegistrations(); await applyLive(await chrome.tabs.get(id)); }, tabId);
  await page.evaluate(() => document.dispatchEvent(new Event("copy", { bubbles: true })));
  eq(await page.evaluate(() => window.__copyBlocked), 1);
});

await test("modo agressivo injeta no mundo MAIN e anula preventDefault", async () => {
  await sw.evaluate(async () => { await DP.setSite("localhost", { unlock: true, aggressive: true }); await syncRegistrations(); });
  await page.reload();
  const r = await page.evaluate(() => {
    const e = new Event("copy", { bubbles: true, cancelable: true });
    e.preventDefault();
    return { agg: !!window.__dpAggressive, prevented: e.defaultPrevented, attr: document.body.hasAttribute("oncontextmenu") };
  });
  eq(r.agg, true, "script MAIN"); eq(r.prevented, false, "preventDefault anulado"); eq(r.attr, false, "atributo inline removido");
});

await test("colar à força em campo que bloqueia colar", async () => {
  await sw.evaluate(() => writeClipboard("colado à força ✓"));
  await page.click("#nopaste");
  await sw.evaluate((id) => forcePaste(id), tabId);
  eq(await page.$eval("#nopaste", (e) => e.value), "colado à força ✓");
});

await test("digitar a área de transferência", async () => {
  await page.fill("#ta", "");
  await page.click("#ta");
  await sw.evaluate(async ([id, o]) => typeText(id, await readClipboard(), o), [tabId, fast]);
  await page.waitForFunction(() => document.querySelector("#ta").value === "colado à força ✓", null, { timeout: 5000 });
});

await test("copiar texto do elemento clicado com o botão direito", async () => {
  await page.click("#protected", { button: "right" });
  await page.keyboard.press("Escape");
  await sw.evaluate((id) => copyTextAt(id, 0), tabId);
  eq(await sw.evaluate(() => readClipboard()), "Texto protegido contra cópia: a resposta é 42.");
});

await test("variáveis de snippet", async () => {
  const out = await sw.evaluate(() => DP.expandVars("Hoje {{data}} — {{clipboard}}", "X"));
  if (!/^Hoje \d{2}\/\d{2}\/\d{4} — X$/.test(out)) throw new Error(out);
});

await test("menu de contexto criado", async () => {
  const n = await sw.evaluate(() => new Promise((r) => chrome.contextMenus.removeAll(() => buildMenus().then(() => r(true)))));
  eq(n, true);
});

await test("popup e opções renderizam sem erros", async () => {
  const errors = [];
  for (const [file, w, h] of [["popup/popup.html", 384, 640], ["options/options.html", 1100, 900]]) {
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(file + ": " + e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(file + ": " + m.text()));
    await p.setViewportSize({ width: w, height: h });
    await p.goto(`chrome-extension://${extId}/${file}`);
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(shots, path.basename(file, ".html") + ".png"), fullPage: file.includes("options") });
    await p.close();
  }
  if (errors.length) throw new Error(errors.join("\n"));
});

await ctx.close();
server.close();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} testes passaram. Capturas em ${shots}`);
process.exit(failed ? 1 : 0);
