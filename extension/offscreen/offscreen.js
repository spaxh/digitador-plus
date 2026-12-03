// Documento offscreen: leitura/escrita da área de transferência (o service
// worker não tem acesso direto ao clipboard).
const buf = document.getElementById("buf");

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.target !== "offscreen") return;
  if (msg.type === "read") {
    buf.value = "";
    buf.focus();
    document.execCommand("paste");
    reply({ text: buf.value });
  } else if (msg.type === "write") {
    buf.value = msg.text;
    buf.select();
    const ok = document.execCommand("copy");
    reply({ ok });
  }
});
