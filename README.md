<p align="center">
  <img src="docs/icon.png" width="96" alt="Digitador+">
</p>

<h1 align="center">Digitador+</h1>

<p align="center">
  <a href="https://github.com/spaxh/digitador-plus/actions/workflows/ci.yml"><img src="https://github.com/spaxh/digitador-plus/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/spaxh/digitador-plus/releases"><img src="https://img.shields.io/github/v/release/spaxh/digitador-plus?label=release" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Manifest-V3-blue" alt="Manifest V3">
  <img src="https://img.shields.io/badge/idiomas-51-orange" alt="51 idiomas">
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-bem--vindos-brightgreen" alt="PRs bem-vindos"></a>
  <a href="https://github.com/spaxh/digitador-plus/stargazers"><img src="https://img.shields.io/github/stars/spaxh/digitador-plus?style=social" alt="Stars"></a>
</p>

<p align="center">
  Extensão para <b>Chrome / Edge / Brave / Opera</b> (Manifest V3) que libera <b>copiar, colar, selecionar e clique direito</b> em sites protegidos,
  <b>cola à força</b> em campos que bloqueiam o Ctrl+V, <b>digita textos letra por letra</b> como uma pessoa e envia textos e capturas de tela para <b>chats de IA</b>.
</p>

<p align="center">
  100% gratuito · sem limites diários · sem servidores · sem rastreamento · código aberto (MIT)
</p>

> **🇬🇧 English:** Digitador+ is a free, open-source **Chrome / Edge / Brave / Opera extension** (Manifest V3) that **re-enables copy, paste, text selection and right-click** on protected websites, **force-pastes** into fields that block Ctrl+V, works as an **auto typer** that types text letter by letter like a human (typos + corrections, native `isTrusted` keystrokes), and sends text or screenshots to **AI chats** (ChatGPT, Claude, Gemini, DeepSeek, Copilot, Perplexity…). An open alternative to "Allow Copy", "Enable Right Click" and auto-typer extensions — no daily limits, no servers, no tracking. UI in **51 languages**, picked automatically from your browser.

<p align="center"><a href="#-instalação-modo-desenvolvedor"><b>⬇️ Instalar</b></a> · <a href="#-recursos"><b>✨ Recursos</b></a> · <a href="#-idiomas"><b>🌍 Idiomas</b></a> · <a href="CONTRIBUTING.md"><b>🤝 Contribuir</b></a></p>

---

## ✨ Recursos

### 🔓 Desbloqueio de cópia
- Libera **selecionar, copiar, recortar, colar, arrastar e clique direito** em sites que bloqueiam isso.
- Sobrescreve `user-select: none` e handlers como `oncopy="return false"`.
- **Por site** (padrão) ou **em todos os sites** com exceções. As regras valem para subdomínios e são sincronizadas entre seus navegadores (`chrome.storage.sync`).
- **Modo agressivo** para sites teimosos: roda no mundo da própria página, anula `preventDefault()` em eventos de cópia, remove atributos inline e impede que o site limpe sua seleção em loop.
- Liga e desliga **sem recarregar** a página. O ícone mostra `ON` / `MAX` em cada aba, e uma bolinha de status na página é opcional.

### ⌨️ Digitador (o original, bem melhorado)
- Digita qualquer texto **letra por letra** no campo focado, para sites que não aceitam colar.
- Funciona em `input`, `textarea`, `contenteditable`, editores ricos e campos dentro de **iframes** e **shadow DOM**.
- **Velocidades**: lenta, normal, rápida, instantânea ou personalizada (intervalo mínimo e máximo).
- **Humanização**: pausas naturais depois de pontuação e espaços, e "pausas para pensar" de vez em quando.
- **Erros de digitação realistas**: aperta uma tecla vizinha (QWERTY/ABNT2) e corrige com Backspace.
- **Contagem regressiva** para dar tempo de clicar no campo.
- **Painel de progresso** na página, com porcentagem, tempo restante, **pausar/continuar** e **parar** (ou `Esc`).
- **Quebra de linha** configurável: Enter, Shift+Enter (para chats que enviam com Enter) ou ignorar.
- **Ignorar indentação** para editores de código que indentam sozinhos (Monaco, CodeMirror, Ace).
- **Motor nativo** (opcional): usa o protocolo de depuração do Chrome para gerar **teclas reais (`isTrusted = true`)** e passar por verificações anti-bot.
- **Digitar a área de transferência** com um atalho, como um "colar digitando".
- **Snippets**: biblioteca de textos com busca e variáveis `{{data}}`, `{{hora}}`, `{{datahora}}` e `{{clipboard}}`, acessível pelo popup e pelo menu de contexto.

### 📋 Colar à força
- Cola em campos que **bloqueiam colar** (inputs, editores ricos, Monaco/CodeMirror/Ace, Google Docs, iframes) sem disparar o evento `paste` que o site intercepta.
- Atalho `Alt+Shift+V` ou clique direito → **Colar à força**. **Sem limite diário.**

### 🖱️ Menu de contexto
- **📄 Copiar texto**: copia o texto do elemento clicado, mesmo protegido, sem injetar scripts que quebram o site.
- **🖼️ Copiar imagem**: copia imagens protegidas, inclusive atrás de camadas transparentes, de `background-image`, `<canvas>` e `<svg>`.
- **⌨️ Digitar**: texto atual, área de transferência ou qualquer snippet.
- **💾 Salvar seleção como snippet.**
- **Liberar cópia neste site** (caixa de seleção).
- Cada item pode ser ligado ou desligado, e o menu continua disponível com a função principal desligada (se você quiser).

### 🤖 IA
- **Perguntar à IA**: envia o texto selecionado para ChatGPT, Claude, Gemini, Copilot, DeepSeek, Google AI Studio, Grok, Kimi, NotebookLM, Perplexity, Qwen ou Z.ai. A extensão preenche a caixa de mensagem e, se você quiser, já envia.
- **Prompts rápidos** editáveis e reordenáveis, que envolvem o texto com `{text}`: resposta rápida, corrigir e profissionalizar, traduzir e explicar, explicar como se eu tivesse 5 anos, resumir…
- **📸 Captura para IA**: selecione uma área da tela. Ela é copiada como imagem e enviada para o chat escolhido.
- **🎯 Última aba de IA**: detecta o chat que você usou por último e o coloca no topo do menu.
- **⚡ Repetir última ação**: refaz a última combinação de IA + prompt (ou o último colar à força).
- Escolha quais chats aparecem e em que ordem, e se a extensão deve reaproveitar uma aba já aberta.

### ⚙️ Extras
- Interface em **51 idiomas** (veja abaixo), com tema claro/escuro automático e suporte a idiomas da direita para a esquerda.
- **Backup**: exporte e importe configurações, sites, snippets e prompts em JSON.
- **Estatísticas** de uso (só locais).

## 🌍 Idiomas

Todos os idiomas já vêm **dentro da extensão**: assim que ela é instalada, o navegador escolhe o seu idioma na hora, sem download e funcionando offline. A página de boas-vindas abre traduzida e você pode trocar o idioma da interface a qualquer momento em **Opções → Geral → Idioma**.

አማርኛ · العربية · Български · বাংলা · Català · Čeština · Dansk · Deutsch · Ελληνικά · English · Español · Eesti · فارسی · Suomi · Filipino · Français · ગુજરાતી · עברית · हिन्दी · Hrvatski · Magyar · Bahasa Indonesia · Italiano · 日本語 · ಕನ್ನಡ · 한국어 · Lietuvių · Latviešu · മലയാളം · मराठी · Bahasa Melayu · Nederlands · Norsk · Polski · Português (Brasil) · Português (Portugal) · Română · Русский · Slovenčina · Slovenščina · Српски · Svenska · Kiswahili · தமிழ் · తెలుగు · ไทย · Türkçe · Українська · Tiếng Việt · 简体中文 · 繁體中文

As traduções foram feitas sem serviço de tradução automática e podem ter imprecisões. **Falante nativo? Sua revisão é muito bem-vinda:** veja [como traduzir](CONTRIBUTING.md#-traduções).

## ⌨️ Atalhos padrão

| Ação | Atalho |
|---|---|
| Digitar o texto atual no campo focado | `Ctrl+Shift+Y` (`⌘+Shift+Y` no Mac) |
| Colar à força | `Alt+Shift+V` |
| Digitar a área de transferência | `Alt+Shift+T` |
| Liberar/bloquear cópia no site | `Alt+Shift+C` |
| Captura para IA · Enviar para a última IA · Repetir última ação · Parar digitação | defina em `chrome://extensions/shortcuts` |
| Parar a digitação | `Esc` |

## 📦 Instalação (modo desenvolvedor)

1. Baixe o `.zip` da página de [Releases](../../releases) e extraia, ou clone este repositório.
2. Abra `chrome://extensions` (ou `edge://extensions`).
3. Ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e selecione a pasta `extension/`.

## 🚀 Como usar

1. **Liberar cópia**: abra o popup no site e ative **Liberar cópia**. Se o site continuar bloqueando, ative o **Modo agressivo** e recarregue.
2. **Digitar**: clique no campo do site, abra o popup, cole o texto e clique em **Digitar** (ou use `Ctrl+Shift+Y` com o texto já salvo).
3. **Colar à força**: copie algo, clique no campo e aperte `Alt+Shift+V`.
4. **IA**: selecione um texto → clique direito → **Perguntar à IA** → escolha o chat e o prompt.

## 🖼️ Capturas

| Popup | Opções |
|---|---|
| <img src="docs/popup.png" width="300"> | <img src="docs/options.png" width="420"> |

## 🛠️ Desenvolvimento

O código é JavaScript puro, sem etapa de build. Só a pasta `extension/` vai para a loja.

```
extension/
├── manifest.json
├── background.js          # service worker: registro por site, digitação, menus, IA, atalhos
├── lib/
│   ├── shared.js          # configurações, armazenamento, lista de IAs, prompts padrão
│   ├── plan.js            # roteiro de digitação humanizada (atrasos, erros + correção)
│   └── ui.css
├── content/
│   ├── probe.js           # sempre presente e passivo: último clique direito, copiar/colar à força
│   ├── unlock.js          # desbloqueio (mundo isolado), registrado só nos sites liberados
│   ├── unlock-main.js     # modo agressivo (mundo MAIN)
│   ├── typer.js           # motor de digitação + painel de progresso
│   ├── capture.js         # seleção de área da tela
│   └── ai-fill.js         # preenche e envia a mensagem no chat de IA
├── offscreen/             # leitura/escrita da área de transferência
├── popup/  options/
└── _locales/<idioma>/     # 51 idiomas, gerados por scripts/locales.py a partir de scripts/i18n/
```

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
npm test
```

```bash
npm run build
```

`npm test` carrega a extensão num Chromium real e testa a digitação (textarea, input controlado, contenteditable, erros corrigidos, `Esc`), o desbloqueio normal, ao vivo e agressivo, o colar à força, a digitação da área de transferência, o copiar texto, os menus e a renderização do popup e das opções. `npm run build` gera o `.zip` da loja em `dist/`.

Os textos da interface ficam em `scripts/i18n/<idioma>.txt` (uma mensagem por linha, na ordem de `scripts/i18n/keys.txt`). Depois de editar, rode `npm run locales` para validar e gerar `_locales/`.

### Permissões e por quê

| Permissão | Uso |
|---|---|
| `<all_urls>`, `scripting` | injetar o desbloqueio nos sites liberados e o digitador no campo focado |
| `storage` | configurações, sites, snippets e prompts |
| `contextMenus` | menu do clique direito |
| `tabs`, `activeTab` | saber o site atual, a última aba de IA e capturar a tela |
| `offscreen`, `clipboardRead`, `clipboardWrite` | colar à força, digitar a área de transferência e copiar texto/imagem |
| `debugger` (**opcional**, pedida só se você ativar o motor nativo) | gerar teclas reais |

Nada sai do seu navegador: a extensão não tem servidor, analytics nem telemetria.

## 🗺️ Próximos passos

- [ ] OCR: extrair texto de imagens (Tesseract.js empacotado, offline)
- [ ] Versão para Firefox
- [ ] Publicação na Chrome Web Store / Edge Add-ons

## 🤝 Contribuindo

Contribuições são muito bem-vindas, de correções de digitação a novos recursos:

- 🐛 [Relatar um bug](../../issues/new?template=bug_report.yml) — de preferência com o site em que aconteceu.
- 💡 [Sugerir um recurso](../../issues/new?template=feature_request.yml)
- 🌍 [Melhorar uma tradução](../../issues/new?template=translation.yml) ou abrir um PR direto em `scripts/i18n/`.
- 🔧 Procure issues marcadas como [`good first issue`](../../issues?q=is%3Aopen+label%3A%22good+first+issue%22) e [`help wanted`](../../issues?q=is%3Aopen+label%3A%22help+wanted%22).

Leia o [guia de contribuição](CONTRIBUTING.md) e o [código de conduta](CODE_OF_CONDUCT.md). Se o projeto te ajudou, deixe uma ⭐ — isso ajuda outras pessoas a encontrá-lo.

## ⚖️ Aviso

Use com responsabilidade. Respeite os direitos autorais e as regras das plataformas e instituições que você usa.

## 📄 Licença

[MIT](LICENSE) — use, modifique e redistribua à vontade.

<sub>Palavras-chave: allow copy, enable copy, enable right click, disable right click blocker, unlock copy paste, force paste, paste blocker bypass, auto typer, autotyper, typing simulator, human typing, type clipboard, chrome extension, edge extension, manifest v3, chatgpt, ai assistant, liberar cópia, colar à força, digitador automático, digitar texto letra por letra.</sub>
