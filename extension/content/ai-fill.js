// Injetado na aba do chat de IA: encontra a caixa de mensagem, insere o
// texto (e/ou a imagem) e, opcionalmente, envia.
// Função autocontida (usada com chrome.scripting.executeScript({ func })).
async function dpFillAi(payload) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const SELECTORS = [
    "#prompt-textarea",
    "rich-textarea .ql-editor",
    "div.ProseMirror[contenteditable='true']",
    "textarea[placeholder]",
    "[contenteditable='true'][role='textbox']",
    "div[contenteditable='true']",
    "textarea",
  ];
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 10 && getComputedStyle(el).visibility !== "hidden";
  };
  const find = () => {
    for (const s of SELECTORS) {
      const list = [...document.querySelectorAll(s)].filter(visible);
      if (list.length) return list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
    }
    return null;
  };

  let box = null;
  for (let i = 0; i < 60 && !box; i++) {
    box = find();
    if (!box) await sleep(250);
  }
  if (!box) return { ok: false, reason: "no-box" };

  box.focus();
  await sleep(100);

  if (payload.image) {
    const blob = await (await fetch(payload.image)).blob();
    const file = new File([blob], `captura-${Date.now()}.png`, { type: blob.type || "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const pasted = !box.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })
    );
    if (!pasted) {
      // alternativa: soltar o arquivo, ou um <input type=file> da página
      const drop = new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true });
      box.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
      if (box.dispatchEvent(drop)) {
        const input = document.querySelector("input[type=file]");
        if (input) {
          input.files = dt.files;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    }
    await sleep(800);
  }

  if (payload.text) {
    let ok = false;
    try { ok = document.execCommand("insertText", false, payload.text); } catch (_) {}
    if (!ok) {
      if ("value" in box) {
        const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value").set;
        set.call(box, (box.value ? box.value + "\n" : "") + payload.text);
      } else {
        box.textContent = payload.text;
      }
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload.text }));
    }
  }

  if (payload.autoSend) {
    await sleep(payload.image ? 1500 : 400);
    const btn = [...document.querySelectorAll(
      "[data-testid='send-button'], button[aria-label*='Send' i], button[aria-label*='Enviar' i], " +
      "button[aria-label*='Submit' i], button[type='submit']"
    )].find((b) => !b.disabled && visible(b));
    if (btn) btn.click();
    else {
      const o = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
      box.dispatchEvent(new KeyboardEvent("keydown", o));
      box.dispatchEvent(new KeyboardEvent("keyup", o));
    }
  }
  return { ok: true };
}
