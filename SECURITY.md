# Política de segurança

## Versões suportadas

Apenas a versão mais recente publicada em [Releases](https://github.com/spaxh/digitador-plus/releases) recebe correções.

## Como relatar uma vulnerabilidade

**Não abra uma issue pública.** Use o relato privado do GitHub:
[Security → Report a vulnerability](https://github.com/spaxh/digitador-plus/security/advisories/new).

Inclua os passos para reproduzir, o impacto e, se possível, uma sugestão de correção. Você receberá uma resposta assim que possível, e o crédito pela descoberta será dado na nota da versão, se desejar.

## Escopo

A extensão roda inteiramente no navegador, sem servidores. São especialmente relevantes:

- formas de um site acessar dados da extensão (snippets, prompts, área de transferência);
- execução de código no contexto da extensão;
- vazamento de dados para terceiros.
