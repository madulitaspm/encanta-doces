# Matriz de capacidades dos Guardiões

As frentes G01–G11 são capacidades transversais. Os IDs G-01 a G-07 identificam os Guardiões do Documento Mestre. Evidência local com modelo roteirizado comprova fluxo e controles, sem validar a qualidade de um modelo real.

| Frente | Já existente | Implementado ou aprimorado na rodada | Estado e limite |
|---|---|---|---|
| G01 · Memória | Notas pessoais, histórico de conversas e memória empresarial de domínio | FTS5 português, ranking e importância, deduplicação, origem, assunto, correções versionadas, exclusão do índice e corte de recuperação. Projeção seletiva de metas e orientações aprovadas | Aprimorada. Taxonomia empresarial livre e comparação semântica de contradições seguem parciais. Uso de memórias privadas num provedor externo exige decisão específica. |
| G02 · Colaboração | Consulta direta com limite de duas e interseção de escopo | Bloqueio no executor de escrita e recursão, contexto mínimo, parecer persistente por execução e visualização no Conselho | Aprimorada, pendente de validação final. |
| G03 · Tábula | Rodadas, Guardiões selecionados, síntese opcional e histórico | Seleção sugerida de um ou dois, convocação dos sete, retomada pelo primeiro parecer faltante e fontes separadas na síntese | Aprimorada. A fila agenda o próximo parecer mesmo com a página fechada. Qualidade da síntese depende de validação final. |
| G04 · Continuidade | Sessões, fila D1, lease, idempotência e respostas finais persistentes | Checkpoints por etapa e tentativa, reenvio idempotente, retomada de tarefa interrompida e compactação extrativa da conversa | Aprimorada, pendente de validação final. |
| G05 · Aprovações | Central única, revisão de versões, decisões justificadas, efeitos com guardas e dependências | Consultas registradas antes do envio aparecem no detalhe. Benefícios, riscos e cálculos continuam nos campos que a proposta conhece | Aprimorada. Pareceres e propostas seguem sujeitos à aprovação humana. |
| G06 · Governança | RBAC, catálogo de ferramentas, máscara, cotas, outbox e trilha | Executor bloqueia ferramentas indevidas no subturno, revalidação de sala, metadados no rastro, isolamento de pareceres e notas | Aprimorada, pendente de auditoria independente. |
| G07 · Especialização | Sete personalidades, 81 regras e ferramentas por perfil | Encaminhamento por tema, sinais específicos e instrução para apresentar fonte, risco, lacuna e próximo passo | Aprimorada, pendente de avaliação de respostas reais. |
| G08 · Feedback | Aprendizado por registro aprovado e notas a pedido | Feedback explícito e tipado na tela, conflito por assunto, correção de versão e esquecimento | Implementado para notas privadas. Resultados oficiais continuam nas fontes aprovadas. |
| G09 · Proatividade | Cron e alertas deduplicados de domínio | Painel com sinais autorizados para os sete Guardiões, sem IA | Parcial. Previsões e recomendações automáticas que demandem novas regras dependem de definições empresariais. |
| G10 · Eficiência | Cota gratuita, cálculos fora da IA e chamadas agrupadas | Recuperação seletiva, contexto compacto, seleção de participantes e reaproveitamento restrito ao turno | Aprimorada. Consumo médio e qualidade permanecem pendentes de validação real. Tavily depende da proprietária. |
| G11 · Interfaces | Conselho, Central e identidade visual original | Fluxos de Memória, Sinais, pareceres, acompanhamento e retomada da Tábula e da sala, proveniência na Central | Implementado localmente. Validação visual final e ativos oficiais permanecem pendentes. |

## Aplicação individual

| Guardião | Capacidade e ligação à operação | Evidência e limite |
|---|---|---|
| G-01 · Alquimista do Lucro | Aumentos de custo pelo cálculo Q7 e histórico de compras por fornecedor dentro de Precificação | Mantém indisponíveis parâmetros ausentes. Ranking histórico distingue custo ausente. |
| G-02 · Protetor do Tesouro | Alertas de vencimento e pareceres rastreáveis sobre caixa, competência e fechamentos | Lucro líquido depende dos parâmetros e da validação das fórmulas. |
| G-03 · Mestre das Receitas | Estoque e validade, notas sobre procedimentos, pareceres sobre capacidade sob seus escopos | Usa a regra aprovada para oferta. O perfil Produção só tem acesso à sua sala. |
| G-04 · Mensageiro dos Encantos | Atendimentos abertos e referências de recompra, com histórico autorizado | Sem envio de mensagem ou exposição de notas privadas. |
| G-05 · Feiticeiro da Criatividade | Campanhas previstas, publicações em atraso, métricas com evidência e sinais de estoque quando permitidos | A publicação continua registrada manualmente pela proprietária. |
| G-06 · Estrategista das Conquistas | Conferência de metas no prazo e de campanhas, dentro das permissões financeiras | A conferência de campanhas não atribui vendas. Lê também a inteligência comercial (`ver_inteligencia_comercial`, aprovada em 08/12/2026), separando comprovado, estimativa e correlação. |
| G-07 · Sábio do Tempo e da Memória | Compromissos atrasados, síntese e retomada da reunião e consulta de registros vigentes | A síntese aponta divergências e precisa de validação com o modelo real. |

A prova de IA real e a validação do D1 remoto são dependentes da infraestrutura autorizada para a etapa final. Os recursos novos foram executados com Miniflare local.
