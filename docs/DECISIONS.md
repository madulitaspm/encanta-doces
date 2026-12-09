# Decisões
- Sete guardiões, sem oitavo agente; responsabilidades adicionais incorporadas.
- Entrada única, memória compartilhada, automações e supervisão pelo Planner.
- Dois ambientes visuais na mesma aplicação.
- GitHub privado; Cloudflare D1 em substituição ao Supabase; Workers/R2 e automações Cloudflare propostos.
- Controle de prazos, vencimentos e validade incluído no escopo.
- Claude Code desenvolve; ChatGPT revisa sob solicitação; proprietária aprova. Não iniciar programação antes da análise e aprovação.
Pendências: autenticação, modelo/API, esquema definitivo, custos de infraestrutura, detalhes de integrações e critérios técnicos finais. Registrar novas decisões com data, motivo e aprovação.

## Registro de decisões — Fase 01 (2026-11-26)
- **Auditoria 002, B1 (aprovada pela proprietária):** a V1 inclui compras, ingredientes, embalagens, estoque básico, produção realizada, lotes, validade, vendas com baixa por venda e alertas de vencimento. Isso altera o roadmap de p.30, por decisão explícita.
- **B2 (aprovada):** spike do D1 apenas local. D1 remoto de staging exige solicitação separada.
- **B3 (aprovada):** arquitetura mínima com Worker único, Hono, D1, Cron, React/Vite e pnpm. Queues, Workflows e R2 só com necessidade comprovada (ADR 0001).
- **B4 (aprovada):** instalação de dependências open source e commits na branch de desenvolvimento.
- **Técnicas, propostas para auditoria:** ADR 0002 (guardas de lote), ADR 0003 (identidade de ocorrências), ADR 0004 (domínios de alerta), ADR 0005 (IA simulada e consumo).
- **Parâmetros PROVISÓRIOS, a confirmar pela proprietária:**
  - política de arredondamento (`POLITICA_PROVISORIA`: meio para cima; preço mínimo para cima);
  - antecedências de alerta (validade 2 dias, financeiro 7, compromissos 2);
  - oferta no dia da validade (padrão: **não**);
  - orçamento de IA (padrão 0).
- **Ainda pendentes:** autenticação de produção, fornecedor de IA, política de custo (Q7), reconhecimento do faturamento (Q9), estados de aprovação (Q10), D1 remoto.

## Central de Aprovações — Q10 (2026-11-26)
A proprietária aprovou explicitamente os três níveis de autonomia, a Central única acessível pelo Planner e Conselho (Q11), a separação entre estados de decisão e execução (Q10), agrupamento por origem, aprendizado permanente por correções aprovadas e aprovação em lote com validação de dependências. Consultar APPROVAL_CENTER.md. Q10 está resolvida; os detalhes técnicos de transição devem ser validados na proposta 02A. A aprovação não autoriza integração externa, IA real, recursos remotos, gastos ou início de programação da Fase 02. Q7/Q9 e demais parâmetros pendentes não foram decididos.

## Auditoria 005 — decisões aprovadas (2026-11-26)
A proprietária aprovou: (1) recálculo automático de fichas derivadas após alterações aprovadas; primeira ficha acompanha a aprovação da receita, sem alterar preço automaticamente; (2) alteração de preço exige aprovação individual explícita, proibida em lote genérico; (3) sem expiração padrão por idade, com revalidação de versões, dependências e bloqueios antes da execução; prazo específico justificado continua possível; (4) nova branch a partir da main atualizada, sem reset/force-push da branch anterior. As decisões prevalecem sobre propostas divergentes do plano do Claude. Q7/Q9 continuam pendentes. Preparada autorização restrita à implementação 02A, conforme AUDIT.md e PHASE_02_PLAN.md; não abrange merge, deploy ou IA real.

## Auditoria 008 — decisões aprovadas (2026-11-26)
A proprietária autorizou duas ferramentas específicas de proposta: `propor_compra` exclusivamente para Financeiro (G-02) e `propor_fornecedor` para Produção (G-03) e Precificação (G-01). Não autorizou ferramentas de compra externa, contratação, pagamento, escrita direta ou novos escopos de leitura. Preservar as 81 regras literais, os sete guardiões e as demais permissões; alterar apenas o catálogo, listas de ferramentas e testes estritamente necessários.
Política conservadora de validade alimentar aprovada: bloquear consumo, reserva para uso alimentar e oferta/venda no dia do vencimento e depois, ou quando a validade obrigatória estiver desconhecida/não confirmada; avaliar pelo dia local da empresa. Para itens sem validade aplicável, como embalagens devidamente classificadas, não inventar data: registrar aplicabilidade explícita e respeitar demais bloqueios de segurança. Conservação inadequada, estado inseguro ou dados de segurança obrigatórios não confirmados impedem liberação. Não prorrogar validade por inferência. Esta decisão substitui a condição provisória de oferta no dia da validade da Fase 01; demais parâmetros provisórios e Q7/Q9 continuam pendentes. Autorização de implementação limitada à 02B, conforme AUDIT.md e PHASE_02_PLAN.md; sem merge, produção ou IA real.

## Fase 02C — decisões aprovadas (2026-11-26)
Q9: faturamento gerencial reconhecido na entrega efetivamente confirmada, quantidade entregue × preço acordado; caixa somente por recebimento confirmado, inclusive antecipado/parcial, sem duplicação. Não é definição fiscal/contábil automática. Separação pessoal e empresarial: aportes e retiradas explícitos, não classificados como faturamento ou despesa operacional por padrão; transferências próprias neutras. Escopo de razão pessoal (B1), nascimento de título (B2), tratamento de entrega divergente (B3) e fechamento (B4) ainda aguardam decisão na Auditoria 011. Q7 pendente. Ver PHASE_02C_PLAN.md. Sem autorização de implementação.

## Auditoria 011 — decisões aprovadas (2026-11-26)
A proprietária aprovou B1–B4: B1, somente razão financeiro empresarial, sem cadastro de contas ou despesas pessoais; aportes, retiradas e contraparte identificados. B2, compromisso a receber nasce na confirmação do pedido, sem reconhecer faturamento; pagamentos antecipados/parciais independentes. B3, registrar ocorrência de entrega real relatada com divergência de estoque, sem inventar lote, solicitar regularização e sinalizar indicadores/fechamento incompletos enquanto pendente. O fato relatado preserva a data efetiva; confirmação operacional e reconhecimento definitivo seguem o conjunto atômico de entrega/baixa após regularização. B4, incluir fechamento semanal e mensal gerencial com snapshot aprovado e histórico versionado. Q9 já resolvida; Q7 permanece pendente. Não autoriza ampliar ferramentas dos guardiões, operar dinheiro real, realizar deploy ou merge. Autorização restrita à implementação local 02C preparada conforme AUDIT.md e PHASE_02C_PLAN.md.

## Decisões da proprietária — etapa de estabilização (2026-11-30)
- **C1:** acesso de Produção aos custos **estritamente necessários à ficha técnica**, sem informação financeira indevida; exceção **específica por operação** (`ficha_tecnica`), sem autorização genérica para outros guardiões ou escopos. Implementada como única entrada de `EXCECOES_DE_OPERACAO`.
- **Atendimento:** restrições atuais mantidas temporariamente. **C10:** bloqueado. **Leitura de terceiros:** bloqueada até aprovação independente. **Portões de segurança** fechados para dados reais. **IA real** desativada.
- **Fase 03F:** não definida nos documentos originais; adiada para depois da primeira versão funcional.
- **Pendente de decisão:** exceção adicional para a Precificação resolver o produto no cardápio ao processar receita de Produção (hoje o produto fica sem vínculo e a proprietária confirma); manter ou não o histórico de preços de insumo na rota `GET /api/memoria/insumos/:id` para Produção; desenho dos formulários de pedido, compra, produção realizada, entrega e recebimento.

## Decisões da proprietária — conclusão operacional e inteligência real (2026-11-30)
- **Mantidos:** C1 estrito; exceção **apenas** `ficha_tecnica`; Produção sem acesso ao cardápio; vinculação do produto pela proprietária na Central; C10, leitura de terceiros e portões de dados reais **bloqueados**; Fase 03F adiada.
- **Restringido:** o histórico de preços de insumos deixa de ser entregue a Produção (`GET /api/memoria/insumos/:id`); só a proprietária o recebe. As leituras de custo da ficha técnica seguem dentro do servidor, pela operação `ficha_tecnica`.
- **Autorizados:** formulários de pedido, compra, produção, entrega e recebimento (e os cadastros indispensáveis: receita/produto e fornecedor), reutilizando Informar e a Central; sem novas permissões.
- **Requisito obrigatório — inteligência real dos sete Guardiões:** agentes generativos reais (personalidade, especialidade, instruções, memória persistente, ferramentas autorizadas, linguagem natural), modelo compartilhável entre eles; **prioridade a modelos gratuitos (Cloudflare Workers AI)**; **orçamento R$ 0,00**, sem cobrança excedente, sem migração para pago; ao atingir o limite gratuito, informar a indisponibilidade **sem respostas gravadas**; cálculos e operações seguem determinísticos no backend; C1–C11, negação por padrão, permissões e aprovação humana preservados; pesquisa externa substituível (indisponível se não houver alternativa gratuita adequada); qualidade validada pela auditoria independente **e** pela proprietária. Detalhes e estado em `docs/IA_GUARDIOES.md`.
- **Infraestrutura (verificada por outro ChatGPT, informada pela proprietária):** conta Workers Free; D1 de teste criado e **sem migração remota**; Workers AI disponível; cota diária identificada de 10.000 neurons; nenhum Worker da Encanta Doces criado; modelo Llama 3.3 **recomendado preliminarmente, não aprovado**. Esta implementação não usou nenhum recurso remoto.
- **Pendente:** escolha do modelo (comparação real), taxas de neurons conferidas na documentação, provedor de pesquisa externa, autenticação de produção, D1 remoto.


## Integração IA 002 — decisões e estado (2026-11-30)
- **Modelo candidato (decisão da proprietária):** Workers AI `@cf/openai/gpt-oss-120b`, plano Workers Free, **custo extra R$ 0,00**; **GPT-OSS 20B e qualquer modelo alternativo NÃO autorizados**. Taxas conferidas na documentação: 31.818 / 68.182 neurons por milhão de tokens (entrada/saída); franquia 10.000 neurons/dia, reinício 00:00 UTC; acima do limite, a operação falha no plano gratuito.
- **Limite interno:** 8.000 neurons/dia, **global** (todas as empresas, dia UTC), com reserva atômica antes da chamada e bloqueio quando o orçamento não pode ser verificado.
- **Cálculos oficiais continuam no backend;** o modelo interpreta e explica. Números citados são conferidos contra os resultados das ferramentas; sem prova, são exibidos como estimados.
- **Pesquisa externa:** avaliada em `docs/PESQUISA_EXTERNA.md`; **não contratada nem integrada**.
- **Ambiente remoto de testes:** planejado em `docs/AMBIENTE_REMOTO_TESTES.md`; **nada publicado**.
- **Não concluída:** nenhuma chamada generativa real foi comprovada (a credencial salva é rejeitada pela Cloudflare: erro 6111, formato inválido do cabeçalho Authorization). A integração **não** é declarada concluída.
- **Próxima autorização/ação da proprietária:** criar novo token de API da Cloudflare com permissão de Workers AI e salvá-lo **apenas como o texto do token** (sem "Bearer", aspas, espaços ou quebra de linha); depois, autorizar a bateria real limitada (≤ 8.000 neurons). Deploy/migração remota exigem autorização separada.

## Ambiente remoto — decisão D1 e autenticação alternativa (2026-12-01)
- **D1: a proprietária NÃO autoriza cadastro de cartão ou qualquer forma de pagamento.** Cloudflare Zero Trust/Access (que exige dados de pagamento mesmo no plano gratuito) fica **descartado**.
- **Análise e plano técnico** da autenticação própria sem cartão (recomendação: passkey WebAuthn + sessão em D1, via convite de uso único; reserva: login com GitHub) em `docs/AUTENTICACAO_REMOTA_ALTERNATIVAS.md`. **Sem implementação autorizada** nesta etapa; decisões D6–D10 pendentes.
- Mantidos: sem deploy, migração remota, serviço pago, ampliação de permissões ou dado real; **validação real dos Guardiões agendada (02/12 00:20 UTC) inalterada**.

## Autenticação remota 001 — decisões da proprietária (2026-12-01)
- **D1:** sem cadastro de cartão ou forma de pagamento. **D6:** autenticação por **passkey** com **convite individual de uso único**. **D7:** a compatibilidade dos aparelhos será confirmada pela proprietária. **D8:** cadastro inicial de **dois aparelhos** (tablet e celular). **D9:** GitHub apenas como alternativa futura, **não implementado**. **D10:** código do Cloudflare Access **preservado e desativado** (`AUTH_MODE=access` exige `ACCESS_LEGADO_HABILITADO=1`).
- **Implementado localmente** (sem deploy, migração remota ou serviço pago): núcleo de sessões, convites, WebAuthn (`@simplewebauthn/*`, versões fixadas), migração aditiva **0017**, telas, revogação, cabeçalhos de segurança, ferramenta do operador e roteiro de publicação. Detalhes em `docs/AUTENTICACAO_REMOTA.md`.
- Mantidos: validação real dos Guardiões **agendada e inalterada** (02/12 00:20 UTC, branch `claude/integracao-ia-004`); sem merge, deploy, migração remota, ampliação de permissões ou dado real.

## Publicação do ambiente remoto de testes — D7, D11 e mudança de planejamento (2026-12-01)
- **D7 (confirmada):** tablet e celular têm bloqueio de tela e navegador atualizado (passkey com verificação do usuário).
- **D11:** manter a **conta atual da Cloudflare** (plano gratuito, sem cartão); **preservar** o banco D1 `encanta-doces-test` (ID `05c31b44-c748-426e-a47a-3d6591482aaa`, conta `217e9660ddf1641ce5d3c495ac9b0ecf`) e o Worker exclusivo `encanta-doces-teste`; os demais projetos da conta não são tocados.
- **Mudança de planejamento (decisão da proprietária):** a **bateria de validação real dos Guardiões agendada para 02/12 00:20 UTC foi CANCELADA** (gatilho desativado). A validação prática passa a ser feita pela proprietária na própria plataforma, durante o uso; problemas serão corrigidos depois. **Auditoria independente e bateria complementar ficam para a etapa final.** Testes automatizados e controles de segurança permanecem.
- **Publicação:** script `scripts/publicacao/publicar.mjs` (fases `verificar`, B, C, D, `convite`, E, `desativar`), com alvo fixo (conta, Worker e D1 acordados), simulação por padrão, autorização explícita por fase, log sem segredos e sem listar outros recursos. Detalhes em `docs/AMBIENTE_REMOTO_TESTES.md` §8. Front-end embutido no Worker (o envio de ativos da Cloudflare usa um JWT próprio que o ambiente não consegue repassar).
- **IA remota (fase E):** só a partir de **03/12 UTC**, após **sonda** de disponibilidade da franquia gratuita; interrompe no primeiro erro de limite do provedor; sem consumo pago. A franquia da conta é compartilhada e não é legível pelo token.
- **Depois da publicação:** concluir a pesquisa externa e a identidade visual da Encanta Doces. Orçamento adicional **R$ 0,00**; sem cartão, serviços pagos, dados reais ou alterações nos demais projetos.

## Decisões da proprietária — 03/12/2026 (conclusão integral)
- **`propor_cliente`** autorizada **exclusivamente** ao Mensageiro dos Encantos: ferramenta de PROPOSTA (Central de Aprovações), sem escrita direta, sem novos escopos de leitura e sem exposição indevida de dados pessoais. Catálogo: 41 → 42 ferramentas; 81 regras e sete guardiões inalterados.
- **Push** dos commits (existentes e futuros) autorizado **somente** para `claude/conclusao-integral`; sem merge na main, deploy ou publicação.
- Pesquisa externa (Tavily) segue **desativada** até autorização específica. Lista de ativos visuais ausentes será apresentada ao final.

## Q7 — política de custo dos insumos: decisão de 02/12/2026 registrada aqui (correção B04)
- **Decisão (origem: registro da proprietária de 02/12/2026, anotado em `docs/CRONOGRAMA_CONCLUSAO_ENCANTA_DOCES.md`, "Decisões tomadas"):** custo **médio ponderado** do estoque como referência principal; custo de **reposição** (preço de referência mais recente) como complemento; custo **histórico preservado** nas vendas; ingredientes, embalagens, mão de obra, taxas, impostos e despesas fixas **separados**; parâmetro desconhecido **nunca vira zero** (o resultado fica "indisponível").
- **Faltava registrar nesta lista**; as menções antigas a "Q7 pendente" neste arquivo (linhas de 2026-11/12 anteriores) referem-se ao estado **antes** de 02/12/2026 e não valem mais para o custo por produto.
- **Continua PENDENTE (decisão da proprietária; nada foi inventado):** (a) os **valores** dos parâmetros (valor da hora, taxas, imposto, despesas fixas e critério de rateio); (b) a regra de apuração do **lucro líquido da empresa no período** (o sistema devolve "indisponível"/`Q7_PENDENTE`); (c) confirmação formal, na auditoria independente, de que as fórmulas implementadas em `packages/domain/src/lucro.ts` (contribuição, lucro estimado, margem sobre a venda, markup sobre o custo) correspondem ao que a proprietária aprovou.
- **Instruções dos Guardiões (`persona.ts` e prompt do servidor em `turno.ts`)** passam a: citar `ver_lucro_produtos` como única fonte de margem/lucro **por produto**; tratar "indisponível" como falta de dado (nunca zero); informar a referência de custo usada (médio do estoque ou reposição, sem trocar uma pela outra); dizer com franqueza que o lucro líquido da empresa no período ainda não é apurado. As 81 regras do Documento Mestre (`regras.gerado.ts`, arquivo gerado) **não foram alteradas**.

## Decisões PENDENTES da proprietária registradas na rodada B01–B07 (03/12/2026)
- **Pesquisa externa (Tavily): quais Guardiões podem pesquisar na internet?** Sem decisão, a ferramenta fica indisponível para os sete; Tavily segue desligado.
- **Q7:** valores dos parâmetros (valor da hora, taxas, imposto, despesas fixas, critério de rateio), apuração do lucro líquido da empresa no período e conferência das fórmulas de `packages/domain/src/lucro.ts`.
- **Identidade visual:** aprovar (ou não) cada referência como ativo oficial, confirmar que correspondem aos originais, decidir sobre os GIFs de estudo e entregar os arquivos finais (`docs/AUDITORIA_ATIVOS_VISUAIS.md` §4).
- **Publicação remota:** configurar revisores obrigatórios no ambiente `ambiente-teste` do GitHub e fornecer o token como segredo (ações da proprietária; nenhuma conta foi alterada).


## Registro 03/12/2026 — aproveitamento open-source e D07
- Nenhum código de terceiros é incorporado sem ler o LICENSE do arquivo exato e a implementação; até agora nada foi incorporado.
- Reembolso de pedido: limitado ao excedente já descontados reembolsos anteriores; vínculo imutável `reembolsos_pedido` (migração 0028). Sem nova regra de negócio nem nova permissão.

## Registro 03/12/2026 — D10
- Configuração da empresa em três domínios descritivos novos (identificação, horários, comunicação), sem campos financeiros nem regras; financeiro permanece em `parametros_custo`. Prioridade: sem novas pesquisas de repositórios (instrução da proprietária de 03/12/2026).
- Pendente (proprietária): critério do ponto de equilíbrio (mix de produtos).


## D14 — metas no snapshot do fechamento (aprovação da proprietária, 2026-12-03)
- Todas as metas ativas no período entram no snapshot, com possibilidade de excluir uma meta específica.
- A data de corte é o último dia do período, no fuso da empresa, usando o mesmo corte do fechamento.
- O snapshot aprovado é imutável. Se o resultado de uma meta mudar depois, a correção gera uma nova revisão com novo registro das metas.
- Metas encerradas ou canceladas no período entram, com a situação registrada.
- Dado ausente nunca vira zero; nenhuma meta é apurada sem resultado registrado.
- **Estado (03/12/2026, implementado localmente):** metas entram no snapshot (`snapshot.metas`) com corte no último dia do período e fuso da empresa; meta marcada `fora_do_fechamento` (migração 0034, campo no formulário de meta) não entra; sem resultado registrado = `progresso: null` (nunca zero); mudança de definição ou de resultado de meta gera nova revisão (a anterior permanece intacta; guarda `fechamento_metas_identicas` impede aprovar snapshot com metas já alteradas). Períodos sem metas mantêm a identificação anterior (nenhuma revisão espúria). Testes: `fluxos-02c3.test.ts`, `fechamentos.test.tsx`. Verificação final fica para a bateria/auditoria.


## D15 — apuração gerencial do lucro líquido do período (aprovação da proprietária, 2026-12-03)
- O lucro líquido gerencial do período será apurado pelo **regime de competência**: receitas e despesas pertencem ao período em que forem reconhecidas/incorridas segundo as regras gerenciais aprovadas, independentemente da data do recebimento ou pagamento.
- O **caixa permanece separado**, demonstrado pelos recebimentos e pagamentos efetivamente confirmados. Não confundir lucro por competência com variação de caixa ou saldo disponível.
- Mantêm-se B1 (razão exclusivamente empresarial, sem despesas pessoais) e Q9 (faturamento gerencial reconhecido na entrega efetivamente confirmada). A decisão não altera critérios fiscais/contábeis legais.
- **Estado:** regra de apuração aprovada. A implementação do demonstrativo de lucro líquido por período continua condicionada à configuração dos parâmetros de custo, taxas, impostos e despesas fixas, e à validação das fórmulas; enquanto houver dados necessários ausentes, o resultado permanece indisponível, nunca zero.


## D15 — critérios combinados de rateio das despesas fixas (aprovação da proprietária, 2026-12-03)
- A empresa poderá utilizar os **três critérios** de rateio: por unidade produzida, por hora de produção e por percentual da receita.
- O critério será escolhido **para cada despesa fixa**, conforme a natureza e o direcionador mais representativo daquela despesa; não se aplicam os três critérios simultaneamente à mesma despesa.
- Cada despesa será alocada uma única vez. Despesas já incluídas no custo direto ou de produção ficam excluídas do rateio para evitar dupla contagem.
- Se faltar a base necessária do critério escolhido (unidades/mês, horas produtivas/tempo do produto ou receita), a parcela correspondente fica indisponível e sinalizada; nunca é substituída por zero nem redistribuída silenciosamente pelos outros critérios.
- **Estado:** regra de negócio aprovada. A implementação atual de ratearDespesasFixas recebe um critério por chamada; precisa ser ampliada para ratear despesas individualmente e consolidar os resultados sem duplicidade.


## D15 — configuração dos parâmetros financeiros adiada (orientação da proprietária, 2026-12-03)
- A proprietária decidiu **não definir os valores financeiros nesta etapa**. Pretende retomá-los posteriormente em conjunto com os Guardiões.
- Até essa revisão, valor da hora, taxas, impostos, despesas fixas e bases mensais de rateio permanecem **não configurados/indisponíveis**. Nenhum valor padrão será presumido e nenhum campo ausente será tratado como zero.
- Quando a proprietária retomar o assunto com os Guardiões, eles poderão ajudar a analisar e preparar propostas. A alteração continuará seguindo o fluxo existente de Informar, aprovação explícita da proprietária e versionamento; os Guardiões não efetivam parâmetros por conta própria.


## Evolução dos sete Guardiões — decisões técnicas de 05/12/2026

- A proprietária autorizou a leitura dos cinco repositórios listados na [revisão open-source](APROVEITAMENTO_OPEN_SOURCE_GUARDIOES.md). A implementação usa código próprio e não adiciona dependências, serviços, permissões ou um oitavo Guardião.
- A busca de notas usa FTS5 em D1. Correção ou exclusão retira o conteúdo dos índices pesquisáveis e avança o corte da recuperação conversacional na mesma sala. O histórico privado original segue as regras de guarda vigentes. Estratégias anotadas e hipóteses privadas não se tornam fatos empresariais.
- A Tábula usa a fila D1 e guarda as etapas por rodada, ordem e tentativa. A síntese é de leitura. A Central segue como o único fluxo de decisão. As consultas delegadas usam a mesma identidade e o executor aceita só leitura e cálculo.
- D14 usa a mesma consulta de metas no preparo e na guarda. O fechamento pode conter apenas metas, com resultado ausente em nulo. Q7 usa rateio por despesa, implementado em `433ab3a`–`90edf39`. Lucro líquido por competência continua condicionado aos dados e parâmetros já registrados como pendentes.
- As migrações foram exercitadas localmente. Produção, IA real, Tavily, migração remota, custos e auditoria final seguem fora desta rodada.

## D15 — conclusão local (06/12/2026)

- Sub-receita = receita vigente usada como componente de outra (migração aditiva 0038, imutável por versão). Quantidade em milésimos da unidade de rendimento; ciclos e autorreferência são recusados na proposta e na guarda de efeito; sub sem ficha vigente deixa o custo da receita-pai desconhecido (nunca zero).
- Dois equilíbrios distintos e rotulados: hipotético por produto e empresarial por mix. O mix vem do histórico de entregas do período ou de cenário informado; nada é presumido e as despesas fixas entram uma única vez.
- A simulação do mix é `POST` de leitura pura, acrescentada à lista fechada de envios do cliente web; não grava nada.
- Parâmetros Q7 continuam não configurados; o painel apenas mostra o que falta. Nenhuma permissão de Guardião foi ampliada.


## Continuação M01–M14 (06/12/2026)
Autorizado: desenvolvimento local com adaptadores simulados e dados fictícios; FullCalendar gratuito; Central de Aprovações existente com a proprietária como aprovadora; publicação automática de conteúdo aprovado preparada. Mantido desativado: toda integração externa (Meta, WhatsApp, Tavily, Workers AI). `SOCIAL_MODO` aceita apenas `desativado` (padrão) ou `simulado`. Q7 segue pendente. Pendente de decisão: receita composta 100% de sub-receitas (hoje exige ≥1 insumo próprio).

## Rodada final funcional (08/12/2026)

- **Aprovada pela proprietária:** `ver_inteligencia_comercial`, só para o Estrategista (`vendas`). Catálogo autorizado: 39 → 40 ferramentas. Nenhum escopo novo; as 81 regras e os sete Guardiões não mudaram.
- **Preparada e NÃO autorizada:** `ver_rotinas` para o Sábio (`planner`), em `FERRAMENTA_PREPARADA_ROTINAS`, fora de `FERRAMENTAS`; nenhum Guardião a recebe (teste prova). Autorizar exige decisão expressa registrada aqui.
- **Limites das sugestões automáticas:** passam a ser configurados pela proprietária pela Central (entrada `limite_automacao`, migração aditiva 0047). Sem limite, a sugestão fica inativa; nenhum valor padrão de negócio foi inventado. Os alertas de prazo existentes mantêm as antecedências provisórias já rotuladas como tais (decisão separada).
- **Segue pendente de decisão da proprietária:** receita composta 100% de sub-receitas; ativação do R2 e do webhook público do WhatsApp; Q7.
- **Falha preexistente registrada:** o teste B03 de isolamento (`avaliacao-ia-veredito.test.ts`) falhava em `precificacao/ver_fechamentos` porque comparava só o escopo e ignorava `soGuardioes` (restrição intencional da ferramenta). Não era falha de segurança do servidor: o teste foi corrigido para respeitar `soGuardioes`.
- **Validação em navegador real pendente:** o recorte real de imagens (canvas) não roda em jsdom; deve ser validado em navegador na etapa final com a proprietária.

## D16 — Incorporação do front-end (identidade visual aprovada)
- **Mesmo front-end:** a identidade (v4/v5) foi incorporada ao app React existente (`apps/web`), por tokens (`tokens.json` → CSS gerado), sem alterar rotas, contratos, permissões ou backend. Nenhum botão funcional removido.
- **C1 — Conselho:** tema próprio (esmeralda, ouro envelhecido, pergaminho, títulos Cinzel), distinto do Planner.
- **Carta do Guardião:** um único componente (`CartaGuardiao`) para os sete. Estado vem do servidor (resposta pendente → Analisando; respondida → Concluído; falhou/indisponível → Falha; IA não configurada → Pendente de configuração). Nada é simulado. Capacidades mostradas = catálogo do servidor (teste de deriva `d16-capacidades-guardioes.test.ts`); `ver_rotinas` fora e `ver_inteligencia_comercial` só do Estrategista.
- **Tábula:** cena aprovada com sete assentos; identificação por foco/toque/mouse. "Consultando outro Guardião" e "Apresentando parecer" NÃO são exibidos porque o servidor não informa esses momentos (não inventados).
- **Movimento reduzido:** respeitado (sistema ou Preferências); o estado continua escrito em texto.
- **Pendências:** captura de gráficos (rótulo de contraste) e revisão fina de FullCalendar seguem na etapa de polimento/auditoria; fora do escopo: merge, deploy, Meta/WhatsApp/Tavily/R2/IA real.

## Rodada final de conclusão (09/12/2026) — decisões desta etapa
- **Ateliê dos Encantos:** `/atelie` (konva 10.13.0, react-konva 19.0.10, use-image 1.1.4; MIT; um só motor gráfico). Tudo no aparelho, sem gravação no servidor; exporta PNG/JPEG em 1:1, 4:5 e 9:16. Encaminhar direto à Central/agendamento e salvar modelos próprios ficam pendentes (dependem de mídia no R2 desligado). Reaproveitada a regra existente de URLs de terceiros no build: allowlist limitada a textos de documentação embutidos pelo Konva (sem requisição de rede).
- **Caderneta (lembretes):** `GET /api/caderneta/lembretes` é só PRÉVIA (decisão `decidirLembrete` no servidor; contato nunca sai). Envio DESATIVADO: nenhum envio tarifado autorizado e WhatsApp Cloud API oficial sem credenciais.
- **Bateria:** o prompt do Estrategista voltou a < 9.000 caracteres sem remover regras (descrições encurtadas); o teste do aviso de orçamento do D1 foi recalibrado (o turno gasta 19 consultas antes do 1º passo); o teste do `wrangler.toml` passou a exigir a IA DESLIGADA do endurecimento do Codex (548b3de).
- **Acessibilidade:** varredura axe (WCAG A/AA, inclui contraste) em 26 rotas a 1366 px e nas principais a 390/768/320 px: sem violações de contraste e sem rolagem horizontal; corrigido o nome acessível do botão "Minha conta" no celular.
- **Credenciais Cloudflare:** o formulário seguro não pôde ser salvo nesta sessão; procedimento manual em `docs/ENTREGA_ACESSO_PROPRIETARIA.md`.

- **Acesso por e-mail e senha na V1 (aprovado pela proprietária):** migração aditiva 0048 (`credenciais_senha`, `sessoes_senha`, visão `sessoes_todas`; `sessoes_web` não foi reconstruída para preservar a regra de migrações aditivas). Primeiro acesso: código de ativação do painel da Cloudflare + e-mail + senha, só para a única proprietária ativa sem credencial; o perfil vem do servidor. Passkey continua opcional. Sem cadastro público, sem senha padrão, sem e-mail de verificação (adiado, ver `AUTENTICACAO_MELHORIAS_PRE_PRODUCAO.md`).

## D17 — IA real (Workers AI, plano gratuito) no ambiente privado de validação (09/12/2026)
Decisão da proprietária: ativar os sete Guardiões com `@cf/openai/gpt-oss-120b`, teto interno 8.000 neurons/dia e 150 chamadas/dia, sem cartão e sem cobrança. Condições: orçamento atômico e bloqueio antes do teto; sem respostas simuladas; dados fictícios nos primeiros testes; acompanhamento em Configurações; a publicação recusa qualquer IA fora deste acordo. O consumo de outros sistemas da conta não é visível pela aplicação. Autenticação, permissões e ferramentas dos Guardiões permanecem inalterados.
