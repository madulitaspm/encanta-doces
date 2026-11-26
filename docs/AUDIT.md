# Protocolo de auditoria
P0 segurança/perda/corrupção; P1 função essencial incorreta; P2 ajuste relevante; P3 melhoria. Revisar diffs, requisitos, cálculos, D1, migrações, permissões, eventos, duplicidades, segurança, testes, visual e documentação. Registrar commit, evidência, impacto, correção e status. Não aprovar com P0/P1 abertos. Testes não executados devem ser declarados.
Nenhuma auditoria de implementação realizada ainda.

## Registro
- **Auditoria 001 (análise):** retorno com 13 ajustes, respondidos na proposta revisada.
- **Auditoria 002:** arquitetura mínima aprovada com condicionantes 1–6; Fase 01 autorizada.
- **Fase 01:** entregue para auditoria independente. Evidências em docs/RASTREABILIDADE.md e no relatório da Fase 01. Nenhum P0/P1 conhecido em aberto; limitações listadas em PROJECT_STATUS.md.

## Equivalência PDF × JSON (registro da análise da Fase 00)
- **Textual: verificada.** Para as 67 páginas, a multiset de palavras de `texto_original_extraido` é idêntica à camada de texto do PDF compactado (pdftotext). As pp. 51–67 (Anexo C) são imagens com camada OCR; o texto delas vem de OCR.
- **Visual: PENDENTE.** O `fonte.sha256` do JSON se refere ao PDF original, que não está no repositório; o SHA-256 do PDF compactado é `aa1998105bb1c9b8f603960c502688b1fd1acc6171f4fae27468dd66e2a4def2`. O campo `equivalencia_pdf_github` permanece `nao_verificada`; o Documento Mestre não foi alterado.
- **Schema:** `documento_mestre.json` valida contra `documento_mestre.schema.json` (Draft 2020-12, 0 erros).

## Auditoria 003 — correções pontuais da Fase 01
- **1–2:** orçamento por limite máximo verificável; falha do fornecedor separada de falha de liquidação; reconciliação idempotente (ADR 0005). Testes: `packages/ai/src/ai.test.ts`, `apps/api/test/api.test.ts` (orçamento).
- **3:** orçamentos validados com `Number.isSafeInteger`, diário ≤ mensal, fuso IANA validado. Testes: `apps/api/test/auditoria-003.test.ts`.
- **4:** identidade DEV exige host local no middleware **e** em `resolverIdentidade`. Todas as rotas da API, enumeradas automaticamente, respondem 503 em host remoto, mesmo com `Host` ou `X-Forwarded-Host` forjados. O ambiente padrão do `wrangler.toml` não tem variáveis; `[env.local]` usa um D1 inexistente. Testes: `apps/api/test/auditoria-003.test.ts`.
- **5:** o CI do GitHub Actions rodou no commit `39ebbf1` e **falhou** em `pnpm install --frozen-lockfile`: lockfile desatualizado depois da remoção de uma dependência de `packages/ai`. Corrigido, e `pnpm run verificar` agora começa pelo mesmo `install --frozen-lockfile`.

## Auditoria 004 — revisão independente da Fase 01 (2026-11-26)
**Resultado:** aprovação da fundação local, com ressalvas e bloqueios explícitos para ativação de IA real e produção. Não constitui aprovação de deploy, merge ou Fase 02.
- Commit auditado: `3e99c33f0c96a6d1b3313aaf6a22593ea20bbbdb`, branch `claude/brave-dirac-0h6yka`. Comparação de commits e leitura direta de arquivos críticos confirmaram correções de reserva máxima, separação de falhas, liquidação idempotente, configuração e identidade DEV. Diff preservou guardiões, Documento Mestre, spike e rastreabilidade.
- Evidência independente do CI: [GitHub Actions #2](https://github.com/madulitaspm/encanta-doces/actions/runs/45859565585), commit acima, concluído com sucesso em 1min10s; status verificado na aba autenticada do GitHub. A execução anterior #1 falhou por lockfile desatualizado.
- 177/177 testes locais, 99,47% de cobertura de linhas e 95,49% de ramos são resultados relatados pelo Claude; o auditor não reproduziu os testes nem inspecionou todos os arquivos. O CI aprovado é evidência adicional, não substitui teste remoto.
- Pendências bloqueantes antes de ativar IA real: persistir e reconciliar violações de limite mesmo após falha de gravação/interrupção; preservar custo efetivo quando uma reserva já foi liquidada por expiração; definir revisão humana auditável e limite efetivamente imposto pelo fornecedor. Manter API real bloqueada até testes específicos. Classificação P1 para ativação da integração real, não para a fundação local com IA real desabilitada.
- D1 remoto e backup/restauração (T-15) não verificados; autenticação de produção não implementada; equivalência visual do PDF pendente. Nenhum deploy ou gasto autorizado. Validar antes de produção e dados reais.
- Próximo gate: autorização explícita da proprietária para integração à main; definir Q10 (estados de decisão e execução) antes da Fase 02. Q7, Q9 e demais parâmetros continuam pendentes conforme suas dependências. Não iniciar próxima fase automaticamente.
