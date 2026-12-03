# Revisão das integrações D01–D16 (03/12/2026)

Método: leitura do código e das rotas existentes, sem bateria completa. Situação: **Integrado** (dado flui entre os módulos, com teste), **Parcial** (existe, com limite declarado), **Isolado/Pendente** (depende de decisão ou material).

| Integração pedida | Situação | Onde está / limite |
|---|---|---|
| CRM ↔ Pedidos | Integrado | histórico por cliente (`/api/clientes/:id/historico`), RFM/ticket por pedidos vigentes; sem fusão automática por nome |
| Clientes ↔ Atendimento ↔ Mensageiro | Integrado | `ver_historico_cliente`, `listar_clientes`, respostas rápidas; dados pessoais mascarados para a IA (D08) |
| Canais ↔ mensagens | Integrado | respostas rápidas usam horário do canal e dados da empresa; **nada é enviado** (sem integração externa autorizada) |
| Conteúdo ↔ Produtos/Estoque | Integrado (novo) | calendário avisa "Produto sem estoque disponível" (só para quem tem `estoque:ler`) |
| Campanhas ↔ Metas | Integrado | `meta_id`, progresso da meta, conferência D09 (`/api/campanhas/conferencia`); sem atribuir vendas |
| Compras ↔ Estoque ↔ Produção ↔ Fichas ↔ Precificação | Integrado | lotes/rastreio, consumo por produção, custo médio ponderado, simulador; valores Q7 pendentes |
| ↔ Financeiro ↔ Fechamentos | Integrado | fechamento aprovado + complemento operacional; comparação de fechamentos (tela nova) |
| Metas ↔ Fechamentos | **Pendente de decisão** | quais metas entram, data de corte, revisão (D14) — metas atuais seguem separadas do aprovado |
| Fechamentos ↔ Conselho ↔ Tábula | Integrado | pauta pelo período, sem números inventados, confirmação antes de enviar |
| Memória ↔ 7 Guardiões | Integrado | memória por pessoa, empresa e produtos; escopos de leitura por Guardião inalterados |
| Planner ↔ Central de Aprovações | Integrado | toda ação sensível vira proposta; Guardião não aprova a própria |
| Pesquisa externa (D12) | Parcial (desligada) | cache, cota, fontes e filtros prontos; Tavily e Guardiões autorizados dependem da proprietária |
| Identidade visual (D16) | Parcial | tokens das duas identidades, contraste, movimento reduzido, toque 44px, estados vazios; **arte oficial não aplicada** (aprovação e arquivos individuais pendentes) |

## Funcionalidades ainda isoladas ou incompletas
1. ~~Alterar/desativar respostas rápidas~~ — resolvido: formulário "Criar, alterar ou desativar resposta rápida" no Informar.
2. **Ponto de equilíbrio**, lucro líquido e parâmetros Q7 (valores da hora, taxas, impostos, despesas fixas, rateio).
3. **Metas dentro do fechamento aprovado** (D14).
4. **Arte oficial** (logos, mascotes parados, emblemas): sem arquivos individuais aprovados; nenhuma imagem foi inventada.
5. **Envio real** de mensagens/publicações, IA real e Tavily: bloqueados por autorização.
