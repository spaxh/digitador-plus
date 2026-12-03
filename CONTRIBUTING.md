# 🤝 Contribuindo com o Digitador+

Obrigado pelo interesse! Toda ajuda conta: relatar um bug, revisar uma tradução, melhorar a documentação ou escrever código.

> 🇬🇧 **English speakers are welcome too.** Issues and pull requests can be written in English or Portuguese.

## Primeiros passos

1. Faça um fork e clone o repositório.
2. Instale as dependências de desenvolvimento:

   ```bash
   npm install
   ```

   ```bash
   npx playwright install chromium
   ```

3. Carregue a pasta `extension/` em `chrome://extensions` (Modo do desenvolvedor → **Carregar sem compactação**). Depois de cada mudança, clique em ↻ no cartão da extensão.
4. Rode os testes antes de abrir o PR:

   ```bash
   npm test
   ```

Não há etapa de build: o código é JavaScript puro, sem frameworks. A estrutura está descrita no [README](README.md#️-desenvolvimento).

## 🐛 Bugs

Abra uma issue com o modelo **Bug** e informe:

- navegador e versão;
- o **site** (URL) onde o problema acontece, se puder;
- o que você esperava e o que aconteceu;
- se o **modo agressivo** ou o **motor nativo** estavam ligados.

Sites que continuam bloqueando a cópia mesmo no modo agressivo são ótimos relatos: eles nos ajudam a melhorar o desbloqueio.

## 🌍 Traduções

Todas as traduções ficam em `scripts/i18n/`:

- `keys.txt` — lista das chaves, uma por linha;
- `<idioma>.txt` — uma mensagem por linha, **na mesma ordem** de `keys.txt` (ex.: `de.txt`, `pt_BR.txt`).

Regras:

- Mantenha `Digitador+`, nomes de IAs (ChatGPT, Claude…) e emojis.
- Não traduza `{text}`, `$1`, `{{date}}`, `{{time}}`, `{{datetime}}`, `{{clipboard}}`, nem as tags `<b>`, `<kbd>` e `<code>`.
- Quebras de linha dentro de uma mensagem são escritas como `\n`.
- O nome da extensão (linha 1) tem no máximo 75 caracteres e a descrição (linha 3), 132 (limites da Chrome Web Store).

Depois de editar, valide e gere os arquivos:

```bash
npm run locales
```

O script aponta linhas faltando, marcadores alterados e textos longos demais.

**Novo idioma:** copie `en.txt` para `<código>.txt` (use um [código aceito pelo Chrome](https://developer.chrome.com/docs/extensions/reference/api/i18n#locales)), traduza e rode `npm run locales`. Ele aparece sozinho no seletor de idiomas.

**Nova mensagem na interface:** adicione a chave no fim de `keys.txt` e uma linha correspondente no fim de **todos** os arquivos de idioma (em inglês, se você não souber traduzir; alguém revisa depois).

## 🔧 Código

- Abra uma issue antes de mudanças grandes, para alinharmos a ideia.
- Um assunto por pull request.
- Siga o estilo existente (2 espaços, ponto e vírgula, sem dependências em tempo de execução).
- Toda permissão nova precisa de justificativa no PR e na tabela de permissões do README.
- Adicione ou ajuste testes em `tests/e2e.mjs` quando fizer sentido.
- Nada de telemetria, analytics ou requisições para servidores externos.

## Commits

Mensagens curtas no imperativo, em português ou inglês. Exemplos: `Corrige colar à força no Monaco`, `Add Hungarian translation`.

## Código de conduta

Ao participar, você concorda com o [Código de Conduta](CODE_OF_CONDUCT.md).
