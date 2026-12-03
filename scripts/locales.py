#!/usr/bin/env python3
"""Gera extension/_locales/<idioma>/messages.json a partir de scripts/i18n/.

  keys.txt      -> uma chave por linha (ordem fixa)
  <idioma>.txt  -> uma mensagem por linha, na mesma ordem ("\\n" = quebra de linha)

Valida: número de linhas, marcadores ($1, {text}, {{...}}, <b>, <kbd>, <code>)
e limites da Chrome Web Store (nome <= 75, descrição <= 132 caracteres).
Uso: python3 scripts/locales.py
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
I18N = os.path.join(HERE, "i18n")
OUT = os.path.join(HERE, "..", "extension", "_locales")
TOKENS = re.compile(r"\$\d|\{text\}|<\/?(?:b|kbd|code)>")

def unesc(s):
    return re.sub(r"\\(.)", lambda m: "\n" if m.group(1) == "n" else m.group(1), s)

keys = open(os.path.join(I18N, "keys.txt"), encoding="utf-8").read().splitlines()
en = None
errors = []
locales = sorted(f[:-4] for f in os.listdir(I18N) if f.endswith(".txt") and f != "keys.txt")
for loc in ["en"] + [l for l in locales if l != "en"]:
    lines = open(os.path.join(I18N, loc + ".txt"), encoding="utf-8").read().splitlines()
    if len(lines) != len(keys):
        errors.append(f"{loc}: {len(lines)} linhas, esperado {len(keys)}")
        continue
    msgs = dict(zip(keys, map(unesc, lines)))
    if en is None:
        en = msgs
    for k in keys:
        a, b = sorted(TOKENS.findall(en[k])), sorted(TOKENS.findall(msgs[k]))
        if a != b:
            errors.append(f"{loc}:{k}: marcadores {b} != {a}")
        if not msgs[k].strip():
            errors.append(f"{loc}:{k}: vazio")
    if len(msgs["extName"]) > 75:
        errors.append(f"{loc}: extName com {len(msgs['extName'])} > 75")
    if len(msgs["extDesc"]) > 132:
        errors.append(f"{loc}: extDesc com {len(msgs['extDesc'])} > 132")
    os.makedirs(os.path.join(OUT, loc), exist_ok=True)
    with open(os.path.join(OUT, loc, "messages.json"), "w", encoding="utf-8") as f:
        json.dump({k: {"message": msgs[k]} for k in keys}, f, ensure_ascii=False, indent=1)
        f.write("\n")

# lista de idiomas para o seletor nas opções
with open(os.path.join(OUT, "..", "lib", "languages.js"), "w", encoding="utf-8") as f:
    f.write("// Gerado por scripts/locales.py — não edite à mão.\n")
    f.write("globalThis.DP_LOCALES = " + json.dumps(locales) + ";\n")

if errors:
    print("\n".join(errors))
    sys.exit(1)
print(f"{len(locales)} idiomas, {len(keys)} mensagens")
