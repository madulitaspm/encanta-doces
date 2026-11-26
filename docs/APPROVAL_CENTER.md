# Central de Aprovações — decisão Q10
Aprovada pela proprietária em 26/11/2026. As seis decisões: três níveis de autonomia; Central única acessível pelo Planner e Conselho; estados de decisão separados de execução; agrupamento por origem; memória versionada por correções aprovadas; aprovação em lote com validação de dependências. Referências: Documento Mestre pp. 8, 16, 19, 28–29, RF-07–11, T-11/T-12. Detalhes técnicos abaixo são proposta de implementação a validar na Fase 02.

## Autonomia
1. Automático: leitura autorizada, cálculo determinístico, análise, alertas, relatórios, preparação de propostas, comunicação interna. Não altera fatos empresariais confirmados.
2. Aprovação: cadastro/alteração de receitas, custos, preços, compras, lançamentos, estoque, produção, pedidos, campanhas e memória. Exigir evidência quando se confirma fato real (pagamento, entrega, produção); intenção ou previsão não é fato.
3. Sensível: compra externa, publicação, envio a clientes, desconto excepcional, pagamento ou reembolso. Exige autorização explícita específica, permissão, condições e integração habilitada; aprovação interna não autoriza ação externa por si só. Integrações externas permanecem desabilitadas. Nenhum guardião escreve diretamente fatos confirmados.

## Estados Q10
Decisão: pendente, em_revisao, aprovada, rejeitada, adiada, invalidada, expirada.
Execução: nao_iniciada, executando, concluida, parcial, falhou.
Proposta de transições: pendente pode entrar em revisão, ser aprovada, rejeitada ou adiada; adiada retorna à revisão/pendente por ação explícita; correção gera nova revisão versionada e invalida a anterior não executada. Invalidar/expirar propostas obsoletas antes de executar. Rejeitada/invalidada/expirada não executam. Somente decisão aprovada permite iniciar execução. Revalidar versões e bloqueios no mesmo lote de gravação; se a aprovação ficou obsoleta antes da execução, invalidar com histórico. Depois de efeitos confirmados, não reescrever a decisão histórica: nova proposta corretiva/estorno e reconciliação dos efeitos parciais. Retomada de parcial/falhou usa a mesma chave idempotente por efeito; nunca repete efeito concluído. Não marcar concluída antes de todos os efeitos obrigatórios confirmados.
 
## Agrupamento e controle
Uma rota e API canônicas, acessíveis pelos dois ambientes. Agrupar por evento/correlação de origem; mostrar fonte, antes/depois, impacto, faltantes, evidências, qualidade, versões, bloqueios e dependências. Ações: aprovar, corrigir/recalcular, manter preço (sem mudar preço; preservar demais efeitos compatíveis), rejeitar, adiar. Aprovação individual quando independente; efeitos dependentes inseparáveis devem ser aprovados e gravados atomicamente quando possível. Lote somente sem bloqueios, com permissões e versões válidas, dependências completas e escopo explícito; não aprovar ações sensíveis por lote genérico. Validação no servidor, não só UI. Alertas urgentes não esperam aprovação; bloquear oferta de alimento vencido independentemente de proposta.
 
## Memória
Entrada única preservada com fonte, autoria, data e identidade. Informação desconhecida não vira zero. Correção aprovada cria nova versão, recalcula dependências e invalida propostas desatualizadas. Não retreina modelo; aprendizagem é persistência e recuperação de dados/regras aprovados. Auditoria registra autor, origem, decisão, antes/depois, justificativa e execução. Hash é indício de reenvio, não identidade econômica. Sem dados reais no GitHub.
 
## Aceite mínimo
Testar transições permitidas/proibidas, 401/403, versão obsoleta/inexistente, concorrência, clique duplo, lote bloqueado/dependências, rollback, retomada, correção sem sobrescrever histórico, manter preço, adiamento, rejeição, ausência de evidência, separação decisão/execução, guardiões sem escrita direta e leitura sem IA. Atualizar rastreabilidade e apresentar evidências. Nenhum deploy ou IA real autorizado.

## Complemento aprovado — Auditoria 005
Recálculo automático de fichas derivadas após alterações aprovadas, com origem e versões; primeira ficha integra a aprovação da receita. Nenhum recálculo altera preço de venda. Mudança de preço exige decisão individual explícita e não pode ser aprovada em lote genérico. Propostas não expiram por idade padrão: expira_em é opcional e exige prazo específico justificado; obsolescência invalida, não expira. Revalidar dependências, versões e bloqueios na decisão e atomicamente na execução/retomada. Em revisão também pode invalidar/expirar quando cabível, antes de efeitos. Efeitos inseparáveis devem ser atômicos; parcial/retomada se aplica a etapas separáveis, sem duplicação. Ver condicionantes da Auditoria 005 em AUDIT.md.
