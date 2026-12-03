// Gera o "roteiro" de digitação: uma lista de ações com atrasos humanizados.
// Usado tanto na página (motor DOM) quanto no service worker (motor nativo).
(function (g) {
  if (g.DPPlan) return;

  // Teclas vizinhas no layout QWERTY/ABNT2, para simular erros de digitação.
  const NEIGHBORS = {
    q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl", p: "oç",
    a: "qsz", s: "awdx", d: "sefc", f: "drgv", g: "fthb", h: "gyjn", j: "hukm", k: "jil", l: "kop", "ç": "lp",
    z: "asx", x: "zsdc", c: "xdfv", v: "cfgb", b: "vghn", n: "bhjm", m: "njk",
  };

  function rand(min, max) {
    return min + Math.random() * Math.max(0, max - min);
  }

  function normalize(text, opts) {
    let s = String(text).replace(/\r\n?/g, "\n");
    if (opts.stripIndent) s = s.replace(/\n[ \t]+/g, "\n");
    return s;
  }

  /**
   * @returns {Array<{t:"char", ch:string, wait:number} | {t:"back", wait:number}>}
   *   wait = atraso (ms) ANTES de executar a ação.
   */
  function build(text, opts) {
    const min = Math.max(0, Number(opts.minDelay) || 0);
    const max = Math.max(min, Number(opts.maxDelay) || 0);
    const humanize = !!opts.humanize && max > 0;
    const typoRate = Math.min(20, Math.max(0, Number(opts.typoRate) || 0)) / 100;
    const chars = Array.from(normalize(text, opts));
    const out = [];
    let prev = "";

    for (const ch of chars) {
      let wait = rand(min, max);
      if (humanize) {
        if (/[.!?;:]/.test(prev)) wait += rand(max * 2, max * 5);
        else if (prev === "," ) wait += rand(max, max * 2.5);
        else if (prev === " " || prev === "\n") wait += rand(0, max * 0.8);
        if (Math.random() < 0.012) wait += rand(400, 1100); // "pensando"
      }

      const lower = ch.toLowerCase();
      if (typoRate > 0 && NEIGHBORS[lower] && Math.random() < typoRate) {
        const opts2 = NEIGHBORS[lower];
        let wrong = opts2[Math.floor(Math.random() * opts2.length)];
        if (ch !== lower) wrong = wrong.toUpperCase();
        out.push({ t: "char", ch: wrong, wait });
        out.push({ t: "back", wait: rand(Math.max(120, max * 2), Math.max(300, max * 5)) });
        wait = rand(min, max) + rand(40, 120);
      }

      out.push({ t: "char", ch, wait });
      prev = ch;
    }
    if (out.length) out[0].wait = 0;
    return out;
  }

  function estimateMs(plan) {
    return plan.reduce((acc, a) => acc + a.wait, 0);
  }

  g.DPPlan = { build, estimateMs, normalize };
})(globalThis);
