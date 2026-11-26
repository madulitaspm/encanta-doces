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

## Auditoria 005 — planejamento da Fase 02A (2026-11-26)
Plano técnico apresentado pelo Claude em modo leitura, baseado na main c9611ee. Aprovação condicionada aos ajustes abaixo; nenhuma implementação 02A auditada ainda.
- Identidade de receita: nome normalizado, assinatura de ingredientes/rendimento e hash são candidatos de comparação, nunca identidade conclusiva. Comparar preparo, rendimento, produto, origem e versões. Ambiguidade exige confirmação humana antes de vincular, criar ou revisar; não mesclar automaticamente. Reenvio confirmado de uma mesma entrada deve ser idempotente; ocorrências legítimas distintas não devem ser descartadas por hash.
- Isolamento: empresa e identidade derivadas do contexto autenticado/servidor, não de payload confiável; usuário ativo e perfil autorizado no banco, não perfil DEV informado livremente. Restringir todas as consultas, escritas, joins, referências, tarefas e eventos ao escopo da empresa; FKs/UNIQUE compostas quando necessárias. Testar IDs cruzados e cabeçalhos forjados sem vazamento/efeitos. Manter DEV local e produção fail-closed.
- Dependências: aprovar e aplicar conjuntos inseparáveis em lote atômico D1, incluindo guardas, versão vigente, efeitos, auditoria e outbox. Não deixar receita vigente com ingredientes obrigatórios ausentes. Revalidar versões de todos os objetos e dependências no mesmo lote de execução, inclusive retomadas; detectar ciclos e referências cruzadas. Enfileirar execução atomicamente com decisão ou usar outbox recuperável. Retomada parcial só para efeitos separáveis, com idempotência e lease; não repetir fatos confirmados. Excluir efeito só quando explicitamente permitido (manter preço separável), nunca requisito obrigatório.
- Versionamento: conteúdo de versões, itens, preços, fichas e decisões imutável; permitir transições legítimas de estado sem sobrescrever conteúdo. Nova versão e ponteiro vigente, substituição da anterior e invalidação de dependências antigas consistentes. Testar uma única vigente por receita e rejeição de alterações indevidas.
- Estados: permitir invalidação/expiração justificada também em revisão se sem efeitos; sem expiração padrão. Não alterar decisão histórica após efeitos confirmados. Repetição de decisão deve conferir identidade, versão e mesmo conteúdo/escopo da ação, não somente o verbo. Controle de efeito e de acesso não depende de UI.
- Recálculo derivado automático aprovado; primeira ficha acompanha receita, preço nunca muda automaticamente. Preço individual explícito, não em lote genérico. Ficha no máximo provisória enquanto Q7 não decidida; faltantes nunca zero.
- Branch nova a partir da main atualizada, preservar branch anterior e histórico. Não iniciar 02B/02C, não mergear nem implantar.
- Aceite adicional: testes de isolamento entre empresas e referências, usuário inativo/perfil forjado, receitas semelhantes mas distintas (mesmos itens/preparos diferentes), reenvio e revisão confirmados, dependências inseparáveis/rollback, ciclos, aprovação obsoleta entre decisão e execução, transições legítimas/impossíveis e uma única versão vigente, preço em lote recusado, recálculo sem alteração de preço, ausência de expiração padrão, recuperação da fila e regressão dos 177 testes da Fase 01. Atualizar rastreabilidade sem declarar multimodal ou V1 completa.
As quatro decisões foram confirmadas pela proprietária. Autorização de implementação 02A preparada; execução ainda não iniciada pelo auditor. P1 de IA real, D1 remoto/T-15, autenticação produtiva e Q7/Q9 continuam pendentes nos seus respectivos gates.

## Fase 02A — entrega para a Auditoria 006 (2026-11-26)
Implementação local na branch `claude/fase-02a-memoria-receitas`, cobrindo as condicionantes da Auditoria 005 (ver ADR 0006 e RASTREABILIDADE.md).

Defeitos encontrados pelos próprios testes durante a implementação e corrigidos antes do commit:
- CHECK de justificativa de expiração que aceitava NULL;
- ordem dos efeitos no lote (violação de chave estrangeira);
- conclusão de proposta sem efeitos pendentes ("manter preço").

Dois testes da Fase 01 tiveram ajuste **somente no apoio**, sem mudança de asserções:
- `api.test.ts`: o auxiliar `como()` agora usa usuários fictícios cadastrados, porque o perfil passou a vir do banco;
- `auditoria-003.test.ts`: lista de rotas enumeradas atualizada; a verificação de 503 em host remoto vale para todas as 19 rotas.

## Auditoria 006 — correções pontuais da 02A (2026-11-26)
Correções nos pontos 1–5, na mesma branch, sem alterar o catálogo nem as regras dos guardiões. Ver ADR 0006 (revisão), `MAPEAMENTO_FERRAMENTAS_02A.md` e `apps/api/test/auditoria-006.test.ts`.

Defeitos encontrados pelos testes durante a correção e corrigidos:
- parâmetros numerados (`?1`) dentro das guardas, deslocados pelo rótulo;
- assinatura ausente no efeito de criação;
- motivo de falha não atualizado quando a proposta já estava em "falhou".

## Auditoria 007 — validação das correções 02A (2026-11-26)
**Resultado: aprovada com ressalvas para desenvolvimento local.** Proprietária autorizou registro e integração à main condicionada à conferência final do CI. Commit auditado 413c6d3b4a433a13f3ef483c3c74e0425612a39f; oito commits à frente da main 8bfb6ae, sem divergência, 54 arquivos envolvidos. CI #7 confirmado por consulta dos jobs: https://github.com/madulitaspm/encanta-doces/actions/runs/45879362452 (todos os passos concluídos com sucesso). Revisão seletiva do diff e arquivos críticos: identidade compartilhada, guardas de consistência da ficha, executor da Central, migração 0005 e mapeamento semântico; 18 arquivos nas correções, sem alterações nas regras dos sete guardiões. 247 testes (233 anteriores + 14 novos), cobertura 98,07% linhas e 90,25% ramos, domínio 99,89% linhas/96,3% ramos: números relatados pelo Claude, não reproduzidos independentemente. Não houve revisão exaustiva de todos os arquivos.
Ressalvas: contenção pode aguardar lease por até 60 s; versões anteriores à 0005 sem assinatura exigem tratamento/backfill verificável antes de dados reais (guarda atômica por composição não as cobre); acompanhar execução multietapas, retomada e estados de falha nos fluxos integrados posteriores, inclusive confirmação de todos os efeitos obrigatórios. Q7/Q9, parâmetros provisórios, D1 remoto, backup/restauração T-15, autenticação produtiva, equivalência visual e P1 de IA real da Auditoria 004 permanecem pendentes. Não autoriza produção, dados reais, IA real, gastos nem programação da 02B. Merge somente após CI final e confirmação de refs sem mudanças não auditadas; preservar histórico e branches.
