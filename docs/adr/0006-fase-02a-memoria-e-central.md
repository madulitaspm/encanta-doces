# ADR 0006 — Fase 02A: memória empresarial, receitas e núcleo da Central

- **Data:** 2026-11-26 · **Status:** implementada localmente, aguardando a Auditoria 006
- **Base:** Q10 e as seis decisões da Central (APPROVAL_CENTER.md); Auditoria 005 (decisões 1–4 e condicionantes); PHASE_02_PLAN.md (recorte 02A).

## Decisões técnicas
1. **Isolamento.** Todas as tabelas novas têm `empresa_id`. As referências usam chaves estrangeiras **compostas** `(id, empresa_id)`, então o próprio D1 recusa vínculos entre empresas. Empresa, usuário e perfil vêm do banco (usuário **ativo**). Um perfil informado no cabeçalho DEV que diverge do cadastro é tratado como forjado (401). Tarefas, eventos e auditoria também carregam `empresa_id`. IDs de outra empresa respondem 404, sem revelar que existem.
2. **Identidade de receita.** Nome normalizado, assinatura de itens por unidade de rendimento e hash da entrada são **candidatos de comparação**, nunca identidade. Havendo candidatos, a proposta fica **bloqueada** (`IDENTIDADE_A_CONFIRMAR`) até a proprietária corrigir, informando `identidade: nova | revisar`. A mesma chave de idempotência devolve a mesma entrada; hash igual só sinaliza um possível reenvio.
3. **Versionamento.** O conteúdo de versões, itens, preços de insumo, preços de produto, fichas, aliases, decisões e propostas é imutável (triggers). Só são permitidas as transições `receita_versoes` vigente → substituída e `parametros_custo` vigente → não vigente. Um índice UNIQUE parcial garante uma única versão vigente por receita. Valor desconhecido é `NULL` com qualidade `a_confirmar` (CHECK), nunca zero.
4. **Central (Q10).**
   - As tabelas `_transicoes_decisao` e `_transicoes_execucao` e os triggers repetem a máquina do domínio (`packages/domain/src/aprovacao.ts`); um teste compara os 49 pares de decisão e os 20 de execução.
   - A decisão histórica não muda depois de efeitos confirmados.
   - **Sem expiração padrão:** `expira_em` só com justificativa (CHECK).
   - Preço é `individual`: proibido em lote.
   - "Manter preço" exclui só o efeito excluível.
   - Repetir uma decisão confere usuário, ação, escopo, motivo e versão (`impressao`), não só a ação.
5. **Atomicidade.**
   - A aprovação grava decisão, auditoria e tarefa de execução **no mesmo lote**.
   - Cada componente inseparável é executado em **um lote por etapa**: guardas de versão e ponteiro vigente, efeitos em ordem topológica, contagem de itens, invalidação de propostas obsoletas, auditoria e outbox.
   - A revalidação (versões, dependências, bloqueios) roda na decisão e antes de cada lote de execução ou retomada.
   - Etapas distintas são separáveis e retomáveis com as mesmas chaves.
6. **Guardiões.**
   - **Produção (G-03):** receitas, versões e insumos.
   - **Precificação (G-01):** ficha, custos, parâmetros, produto do cardápio e preço.
   - **Planner (G-07):** consolida o grupo e faz no máximo 3 perguntas.
   - Um `ContextoGuardiao` aplica em tempo de execução a lista de ferramentas e os escopos de leitura de cada guardião sobre a **memória compartilhada**. Guardiões só entregam rascunhos; quem grava é o motor da Central.
   - Os outros quatro guardiões seguem configurados e recebem o roteamento de eventos (auditado), sem ação automática na 02A.
   - O orquestrador é código, não um oitavo agente.
7. **Recálculo.** Depois de `receita.aprovada`, `correcao.confirmada` ou `custo.atualizado`, a Precificação grava uma **nova** ficha derivada (origem `recalculo`, com causa). Se a impressão dos dados for idêntica, nenhuma ficha nova é criada. O preço nunca é alterado. Enquanto Q7 estiver pendente, a ficha é no máximo `provisoria`, com a premissa registrada.

## Mapeamento de ferramentas (sem alterar o catálogo dos guardiões)
- **Produto do cardápio e custo de insumo** usam `propor_ficha_tecnica` ("ficha técnica e alteração de preço"), da Precificação, que é quem lê o cardápio e os custos.
- **Cadastro de insumo** usa `propor_receita_versao`, da Produção.

O catálogo pode ganhar ferramentas mais específicas em fase futura, com aprovação.

## Limitações
- **D1 apenas local.**
- **Entrada de texto** só com IA **simulada** (fixture); com IA desativada, o texto falha e a entrada estruturada continua funcionando.
- **Interface** fica para a Fase 03.
- **Fornecedores** ficam como texto livre até a 02B.
- **Alergênicos** ficam sempre `a_confirmar`.
- **Guarda de execução falha por corrida:** é tratada como perda de lease, e a nova tentativa revalida e então invalida. Isso pode atrasar em até um lease (60 s).

## Revisão — Auditoria 006 (2026-11-26)
1. **Identidade.** A busca de candidatos (`memoria/identidade.ts`) é a **mesma** na proposta e na revalidação: nome, composição e origem, contra todas as receitas vigentes da empresa.
   - Na execução, uma guarda **atômica** no lote recusa candidatos surgidos depois da revalidação de leitura. Para isso, a assinatura da composição é gravada na versão (migração 0005).
   - A confirmação "nova" vale apenas para os candidatos conhecidos naquele momento; um candidato novo exige reconfirmação.
   - Nada é mesclado.
2. **Fichas.** O cálculo registra o preço usado por insumo. A gravação (recálculo ou aprovação) inclui guardas de versão vigente, parâmetros vigentes e preço mais recente de cada insumo.
   - Na execução de uma aprovação, a ficha é recalculada com os dados atuais (nível 1, Auditoria 005, decisão 1) e a premissa fica registrada.
   - A "ficha atual" é a mais recente por `calculada_em` e `rowid`.
3. **Execução.**
   - Revalidação antes de **cada** etapa.
   - Guarda no lote de que o conjunto inseparável está completo e aprovado.
   - Membro do conjunto invalidado faz os demais serem invalidados, nunca executados sozinhos.
   - Transições de falha, invalidação, cascata e correção são guardadas e auditadas no mesmo lote, sem auditoria quando nada muda.
   - Invalidações em massa por nova versão são auditadas por `INSERT … SELECT` só das linhas alteradas.
   - O fechamento é guardado contra efeitos pendentes.
4. **Ferramentas.** Ver `docs/MAPEAMENTO_FERRAMENTAS_02A.md`.
