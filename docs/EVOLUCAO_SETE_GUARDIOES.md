# Evolução dos sete Guardiões

Rodada de desenvolvimento de 05/12/2026 em `claude/conclusao-integral`, a partir de `fee302f6f9b20a056cd16fa8b4ab1bb9272a5515`. A implementação continua sobre a arquitetura e os registros do Documento Mestre. A classificação das referências está em [Aproveitamento open-source dos Guardiões](APROVEITAMENTO_OPEN_SOURCE_GUARDIOES.md).

## Memória, feedback e conhecimento aprovado

- Em `/memoria`, cada pessoa pesquisa, registra, corrige e exclui notas na sua própria conta e em uma sala permitida. A ficha mostra a origem e o tipo da nota. Preferência, correção, estratégia confirmada pela pessoa, rejeição, lembrete e hipótese têm rótulos distintos. Duas notas conflitantes sobre o mesmo assunto explícito pedem correção humana da nota vigente.
- A busca usa FTS5 e BM25, com acentos, flexões comuns e pontuação baseada em categoria. Em um turno, são recuperadas até quatro notas pertinentes e duas recentes. Uma operação de correção exige a versão atual. Ao apagar ou corrigir, o índice é sincronizado na própria transação e o contexto anterior da sala deixa de ser recuperado. O histórico original continua acessível à pessoa nos termos vigentes.
- `lembrar` exige pedido explícito da pessoa. A fonte do texto é a mensagem dela. O servidor rejeita padrões de ordens, credenciais e dados pessoais conhecidos. A formulação que o modelo propunha gravar deixa de ser fonte de verdade.
- Metas ativas e orientações de comunicação aprovadas são projetadas das fontes vigentes, somente para escopos autorizados. Os procedimentos, as regras e as decisões permanecem nas telas canônicas de Configurações, Metas e Central. Notas privadas não alimentam esse conhecimento. O modelo roteirizado recebe os recortes novos em testes. Memórias privadas e resumos entre conversas não entram automaticamente no contexto do provedor remoto.
- O mesmo turno pode recuperar os quatro pares recentes e um resumo extrativo das perguntas anteriores. O resumo é calculado sob demanda e a aplicação descarta a recuperação de turnos anteriores ao corte de exclusão. A recuperação entre conversas seleciona perguntas relevantes dentre as 60 mais recentes da mesma pessoa e do mesmo Guardião.

## Conselho, consultas e Tábula

- O executor permite apenas leitura e cálculo numa consulta delegada. A consulta usa a identidade e as permissões vigentes da mesma pessoa, no máximo duas por turno e sem encadeamento. O especialista recebe a pergunta da pessoa, com máscara de dados, sem resultados de ferramentas do solicitante. Parecer, solicitante, destino, estado e tipos de fonte aparecem no histórico privado. O rastro de ferramenta guarda metadados, sem argumentos brutos.
- O autor pode retomar uma resposta da sala quando a fila esgota tentativas com o turno ainda pendente. O servidor usa a mesma tarefa, mensagem e identidade do efeito. Aprovações antigas continuam vinculadas à versão que a pessoa efetivamente decidiu.
- Em `/tabula`, é possível escolher um especialista, sugerir até dois pela pauta ou convocar os sete quando o perfil permitir. O servidor verifica a participação e guarda uma conversa idempotente para cada etapa e tentativa. Ao retomar, consulta os pareceres já gravados e reenfileira apenas a etapa interrompida. Cada especialista recebe a pauta. A ata mostra as fontes dos pareceres e aponta para a Central quando há proposta encaminhada. O Sábio recebe os pareceres de forma compactada na síntese opcional, em modo de leitura. A síntese pede concordâncias, divergências com autoria, riscos, oportunidades, lacunas e ações sugeridas.
- Ao finalizar uma fala, a fila agenda a continuação no mesmo lote do resultado. Ela pode concluir a rodada com a página fechada. Quando uma etapa falha, o histórico permanece disponível e a retomada reprocessa apenas a fala que faltou.
- Na Central, o detalhe da proposta informa as consultas concluídas antes que o Guardião a encaminhasse. Motivo, dependências, cálculos, riscos, antes/depois, versão e permissão de correção continuam no fluxo existente. O Guardião pode encaminhar uma proposta. A decisão cabe à proprietária.

## Sinais empresariais e eficiência

O Conselho reúne sinais determinísticos de custos, prazos financeiros, estoque e validade, atendimentos e recompra, campanhas e publicações, metas e compromissos. A consulta ocorre quando a pessoa abre a seção e retorna contagens e atalhos por permissão. As rotinas de alertas existentes continuam responsáveis pela deduplicação. A seção não aciona o provedor de IA.

As consultas autorizadas numa mesma rodada do modelo seguem agrupadas. O executor evita repetir ferramentas equivalentes no mesmo turno, limita contexto e chamadas e mantém o teto gratuito existente. O reaproveitamento de pareceres fica no mesmo turno, com a mesma identidade, destino, objetivo e perfil e janela de 15 minutos. A base operacional continua com cálculos determinísticos.

## Validação e limites

- As migrações aditivas `0035`, `0036` e `0037` foram exercitadas em D1 local. Os testes usam dados fictícios e modelo roteirizado. A avaliação de qualidade das respostas e da síntese com um modelo real permanece na fase final.
- O conhecimento compartilhado consulta fontes oficiais existentes. Uma taxonomia empresarial livre com promoção de hipóteses e expiração de documentos por escopo ainda não existe. Nenhuma memória privada é promovida automaticamente.
- Os sinais disponíveis são baseados em dados e regras vigentes. Previsões de margem, risco de caixa e risco de metas com novas premissas dependem das regras e dos parâmetros correspondentes.
- IA real, validação remota, pesquisa externa, bateria completa e auditoria independente permanecem para suas autorizações e etapas próprias. [Decisões e materiais pendentes](DECISOES_PENDENTES_PROPRIETARIA.md)


## Evidências de verificação

| Recorte | Verificação direcionada |
|---|---|
| Guardiões, consultas, notas, fila D1, precificação, fechamentos e campanhas | 65 testes no grupo principal de integração, incluindo os geradores dos inventários |
| D04 e histórico editorial | Testes de métricas dirigidos em `conteudo-metas.test.ts`, com evidências e correção imutável |
| Permissões e dados protegidos | 27 testes N4/N6 e 12 testes de privacidade |
| Interface | Central, Conselho, Tábula, Memória, histórico de preços, Atendimento, Inventário e Fechamentos. Inclui as verificações estáticas e os testes de acessibilidade existentes dessas telas |
| Contratos e código | Documento Mestre validado pelo schema, 67 páginas, sete Guardiões e 81 regras. Typecheck dos pacotes e lint dos arquivos TypeScript alterados |

Commits de código: `b96f872` (D01–D16) e `837a838` (Guardiões). Os arquivos modificados podem ser conferidos no diff desses commits. A Fase 8 ainda não foi executada.
