# Aproveitamento de repositórios open-source (D05–D16)

Atualizado em 03/12/2026. Registra as **duas pesquisas** (a primeira em `docs/REFERENCIAS_TECNICAS.md`), o que foi **verificado diretamente** e o que foi decidido. Nenhuma informação do relatório do Gemini foi aceita sem conferência. **Nenhum código foi copiado e nenhuma dependência foi adicionada** até esta data; portanto não há atribuição obrigatória pendente.

> Limite da verificação: foram lidas as páginas públicas e os `package.json`/`pyproject.toml`. **Não foram lidos** os textos dos arquivos LICENSE, o código-fonte (`src/`) nem a data do último commit. Qualquer reaproveitamento futuro de código exige antes: ler o LICENSE do arquivo exato, ler a implementação e registrar a atribuição aqui.

## 1. Segunda pesquisa — repositórios prioritários
| Repositório | Existe | Licença verificada | Stack / compatibilidade | Zod / React | Decisão |
|---|---|---|---|---|---|
| ranajahanzaib/workers-aide | Sim (4 estrelas, 9 commits) | MIT (página; texto não lido) | Workers + D1 + Durable Objects + Hono; só README lido | não verificado | **Referência de ideia** para busca no histórico de atendimento (FTS5 em D1) — futuro (D06). Projeto novo, autor único; não copiar. |
| danfry1/reflow-ts | Sim (43 estrelas, 137 commits) | MIT (package.json) | Motor de workflows em Node; adaptadores SQLite/Postgres, **sem D1**; polling | Standard Schema; zod 4 só em testes | **Descartado**: já temos fila/processamento próprio na Central e `cron`; adaptador próprio custaria mais que o ganho. Ideia (retentativa com recuperação) já coberta pelo lote atômico + `EFEITO_JA_EXECUTADO`. |
| shreyanshjain1/Vertex-POS | Sim (9 estrelas, 146 commits) | **Sem licença declarada** | Next.js + Prisma + PostgreSQL (Node) | zod 3.25, React 19 | **Descartado**: sem licença não pode ser reaproveitado; stack incompatível. |
| makerchecker/MakerChecker | URL responde, mas o conteúdo é de **smashini/MakerChecker** (badges de outro dono) — identidade não confirmada | **AGPL-3.0** (servidor/web) e Apache-2.0 (SDKs) | Fastify + Postgres (Node) | não verificado | **Descartado**: AGPL e dono incerto. Nosso mecanismo (proposta → aprovação, auditoria imutável) já existe. |
| confused-ai/personaforge | Sim (12 estrelas, 215 commits) | MIT (package.json) | Bun/Node; 100+ ferramentas incluindo shell e filesystem; dependências Node-only | zod 4 (nós usamos 3.25) | **Descartado**: superfície de risco alta, versão de zod incompatível, amplia permissões. |
| techery/zod-dynamic-schema | Sim (1 estrela, 4 commits) | MIT (package.json) | TS puro; peer `zod 3.*` (compatível com 3.25) | zod 3 | **Dispensado agora**: o padrão é uma função que devolve um schema; já fazemos isso com `superRefine` e uniões. Pode servir no futuro para formulários condicionais (D10) — sem necessidade de pacote (1 estrela, sem testes). |
| simonw/sqlite-history-json | Sim (24 estrelas) | Apache-2.0 | **Python**; técnica de triggers com `json_patch` | — | **Só como ideia.** Já temos histórico imutável por tabela (`*_historico`, `registro_historico`). Não usar. |
| Sagargupta16/Financial-Dashboard | Sim, **arquivado** em 18/10/2026 | MIT declarada (package.json sem campo license) | SPA React 19/Vite; `xlsx` instalado por URL fora do npm | React 19 | **Descartado** como código; só inspiração visual para painéis. Dependência `xlsx` fora do registro é risco. |

## 2. Comparação por frente (D05–D16)
Legenda: **S** já implementado e suficiente · **M** já implementado, pode melhorar · **P** parcial · **N** não implementado · **X** desnecessário agora.

| Frente | Situação | Observação |
|---|---|---|
| D05 clientes | S + M | Vínculo, histórico, recorrência, duplicidades em sinal. Pode melhorar: recência/frequência/valor (RFV) e ticket médio — cálculo aritmético simples, **sem biblioteca**; candidato a implementar junto da tela. |
| D06 canais | P | Configuração de canais feita. Faltam respostas rápidas/modelos de mensagem (variáveis autorizadas) e busca no histórico de atendimento. Registrado como melhoria futura (precisa de decisão de produto). |
| D07 trocas/descontos/reembolsos | S + M | Devolução comercial/física, cancelamento, estorno e reembolso (só até o excedente) já existiam; desconto = preço diferente do vigente, decisão individual. **Corrigido agora:** reembolsos sucessivos/duas propostas pendentes podiam devolver o mesmo excedente duas vezes. Troca = devolução + novo pedido (composição existente). |
| D08 proteção de dados/ferramentas | S | zod estrito, lista de ferramentas por Guardião ∩ perfil, memória isolada. |
| D09 campanhas/metas | S | Preservado. |
| D10 configuração da empresa | N | Próxima frente com D15. |
| D11 contagem guiada | N | Frente seguinte. |
| D12 pesquisa externa | P | Camada Tavily existente, **desligada**; nada ativado. |
| D13 indicadores | S + M | Proveniência/ausências já exibidas; melhorias futuras de apresentação. |
| D14 metas × fechamento | N/P | Frente pendente. |
| D15 matemática financeira | S | Núcleo determinístico preservado (`packages/domain`). Nenhum repositório trouxe fórmula nova aprovada. |
| D16 identidade visual/componentes | S | Mantém tokens, mascotes e as duas identidades. Nenhum componente externo adotado. |

## 3. Melhorias
**Implementadas nesta rodada:** reembolso sem duplicidade (migração `0028_reembolsos_pedido.sql` aditiva e imutável; desconto de reembolsos anteriores na proposta; guarda atômica na aprovação) — teste `apps/api/test/reembolso-d07.test.ts`.

**Necessárias, dentro do escopo (serão feitas com as frentes):** RFV/ticket médio (D05), exibir rastreio de lote na tela (D01/rastreio).

**Futuras (fora do escopo atual):** modelos de resposta e busca por histórico de atendimento (D06); validade de notas de memória; formulários condicionais por esquema (D10).

## 4. Atribuições obrigatórias
Nenhuma (nenhum código/arquivo de terceiros incorporado).
