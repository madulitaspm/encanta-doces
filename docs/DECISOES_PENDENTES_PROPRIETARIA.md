# Decisões e materiais que dependem da proprietária (03/12/2026)

Esta lista reúne decisões, dados e materiais que precisam da proprietária. A verificação técnica e as lacunas de implementação aparecem na [matriz de conclusão](MATRIZ_CONCLUSAO.md) e na [matriz dos Guardiões](MATRIZ_CAPACIDADES_GUARDIOES.md).

## 1. D14 — metas dentro do fechamento

**Decisão aprovada pela proprietária em 03/12/2026.**

As quatro regras foram aprovadas. **Implementado localmente em 03/12/2026** (migração 0034, `metas/servico.ts metasParaFechamento`, tela do detalhe do fechamento); falta apenas a verificação da bateria final e da auditoria.

| Tema | Decisão aprovada |
|---|---|
| Quais metas entram? | Todas as metas ativas no período, com possibilidade de excluir uma meta específica. |
| Data de corte | Último dia do período, no fuso da empresa, usando o mesmo corte do fechamento. |
| Resultado alterado depois | O fechamento aprovado nunca muda; a correção gera uma nova revisão com novo registro das metas. |
| Metas encerradas/canceladas no período | Entram no snapshot, com a situação registrada. |

Garantias obrigatórias: snapshot aprovado é imutável; retificação = novo registro; dado ausente nunca vira zero; nenhuma meta é apurada sem resultado registrado.

## 2. D15 / Q7 — valores e regras que só a proprietária pode informar

**Decisões já aprovadas em 03/12/2026:** (1) lucro líquido gerencial por competência, com caixa demonstrado separadamente; (2) os três métodos de rateio (por unidade, por hora e percentual da receita), selecionados por despesa, sem aplicar mais de um método à mesma despesa. Não reabrir essas escolhas como pendentes. A implementação depende dos parâmetros e bases abaixo.

O motor financeiro já possui cálculos determinísticos por produto. Sem os parâmetros necessários, o sistema deve mostrar **"não configurado"** ou **"indisponível"**, nunca zero. As alterações de parâmetros devem ser propostas pelo **Informar**, aprovadas pela proprietária e versionadas.

| Grupo | O que informar/decidir | Efeito enquanto faltar |
|---|---|---|
| Valor da hora de trabalho | **Adiado pela proprietária:** definir posteriormente com apoio dos Guardiões. | Permanece não configurado; mão de obra não é estimada e a margem fica marcada como incompleta. |
| Taxas de pagamento | Percentual por venda e/ou tarifa fixa por venda, discriminadas por meio de pagamento (cartão, Pix etc.). | Resultado sem a taxa correspondente. |
| Impostos | Percentual sobre a venda ou declaração explícita de "sem imposto", conforme o regime aplicável. | Lucro sem imposto; resultado incompleto. |
| Despesas fixas | Lista com nome, valor mensal e indicação se já está incluída em outro custo. | Rateio indisponível. |
| Critério de rateio | **Aprovado: os três métodos** (por unidade, por hora e por percentual da receita), escolhidos individualmente para cada despesa fixa. Cada despesa entra uma única vez; sem base para o método escolhido, fica indisponível. | Rateio por despesa implementado. Faltam as bases mensais. |
| Alerta de variação de custo | Já aprovado: 5%. Só alterar se a proprietária solicitar. | — |
| Lucro líquido do período | **Aprovado: regime de competência**, mantendo o demonstrativo de caixa separado. Despesas pessoais não entram (B1); faturamento gerencial segue reconhecimento na entrega confirmada (Q9). | A regra está definida; o valor continua indisponível enquanto faltarem parâmetros ou dados necessários. |
| Ponto de equilíbrio | **Implementado nas duas modalidades** (por produto, hipotético; e empresarial por mix, com o mix do histórico de vendas ou cenário informado). Falta apenas a proprietária escolher qual usar como referência. | Indisponível enquanto faltarem os parâmetros acima. |

Decisões já registradas e que não devem ser reabertas como pendentes: custo médio ponderado do estoque como referência principal; custo de reposição como complemento; custo histórico preservado nas vendas; ingredientes, embalagens, mão de obra, taxas, impostos e despesas fixas separados; parâmetros desconhecidos nunca viram zero. Consultar também a decisão Q9 sobre reconhecimento gerencial na entrega confirmada e B1 sobre razão exclusivamente empresarial.

## 3. D12 — pesquisa externa (proposta de quem pode pesquisar)

Tavily continua **desligado**; `GUARDIOES_COM_PESQUISA` está **vazio**. Proposta para você aprovar (ou alterar):

| Guardião | Pode pesquisar? | Motivo |
|---|---|---|
| Estrategista das Conquistas (Vendas) | **Sim (1ª etapa)** | tendências, datas sazonais, referências de mercado — sem dado de clientes |
| Feiticeiro da Criatividade (Conteúdo) | **Sim (1ª etapa)** | ideias, formatos e tendências de redes sociais |
| Alquimista do Lucro (Precificação) | Sim, depois (2ª etapa) | faixas de preço de mercado e insumos, sempre como referência, nunca como preço |
| Sábio do Tempo e da Memória (Planner) | Opcional | datas comemorativas e feriados |
| Protetor do Tesouro (Financeiro) | **Não** | lida com dados financeiros sensíveis |
| Mensageiro dos Encantos (Atendimento) | **Não** | lida com dados pessoais de clientes |
| Mestre das Receitas (Produção) | Não por enquanto | receitas e segurança de alimentos podem ser consultadas com ressalva, em etapa futura |

Para ligar, além da sua aprovação: `PESQUISA_EXTERNA=ligada`, `PESQUISA_CONFIRMA_PLANO_GRATUITO=1` e o segredo `TAVILY_API_KEY` (cadastrado só no ambiente seguro, nunca no código). Já prontos: filtro de dados privados, cota mensal, cache de 7 dias, registro de fontes.

## 4. IA real — o que impede conectar os sete Guardiões ao provedor

Sem chamada real nesta etapa. A integração existe e foi exercitada em teste com dados fictícios; produção continua **bloqueada por regra do código** (`AI_PROVIDER=workers-ai` só aceito em desenvolvimento/teste e no ambiente remoto de testes). Para ligar for real, é preciso:

1. **Sua autorização expressa** para uso com dados reais e para liberar `workers-ai` em produção (hoje a configuração recusa).
2. Conta Cloudflare com **Workers AI** e o binding `[ai]` no Worker do ambiente escolhido.
3. Variáveis (não secretas): `AI_PROVIDER=workers-ai`, `IA_MODELO=@cf/openai/gpt-oss-120b`, `IA_CONFIRMA_PLANO_GRATUITO=1`, `IA_LIMITE_NEURONS_DIA` (hoje 8.000), `IA_LIMITE_CHAMADAS_DIA`, `IA_NEURONS_ENTRADA_POR_MILHAO=31818`, `IA_NEURONS_SAIDA_POR_MILHAO=68182`, `IA_FORMATO=chat`, `LIMITE_CONSULTAS_D1`.
4. **Credencial** da API Cloudflare (token com permissão de Workers AI) como segredo do ambiente — só para testes remotos; não é usada em produção quando o binding existe.
5. Revisão humana das conversas gravadas e **auditoria independente** (pendentes por desenho).
6. Decisão sobre o **teto de consumo**: hoje 8.000 neurons por janela de 24h (franquia gratuita 10.000).

## 5. D16 — arte e identidade: o que falta enviar

Aplicado: tema do **universo medieval do Conselho** (Conselho e Tábula), tema do Planner separado, e **lugares reservados** para a arte (aparecem como "Arte pendente" com o nome do item). Nada foi desenhado nem substituído. Faltam os arquivos individuais (nomes sugeridos em `docs/MATERIAIS_VISUAIS_NECESSARIOS.md`):

- **Logos:** principal horizontal e vertical, monocromática, selo circular, ícone do app (512×512).
- **Mascotes parados** (fundo transparente, 1024×1024): Potinho e Coxinha (+ confirmar o **nome definitivo** da Coxinha e a linha de salgados). Os GIFs existentes são estudos não oficiais.
- **Sete Guardiões**, um arquivo cada: Alquimista do Lucro, Protetor do Tesouro, Mestre das Receitas, Mensageiro dos Encantos, Feiticeiro da Criatividade, Estrategista das Conquistas, Sábio do Tempo e da Memória.
- **Emblema do Planner**, **emblema do Conselho**, **brasão do Conselho** e **Tábula Redonda** (SVG ou PNG transparente).
- **Fonte** do lettering da marca com a licença; imagem de compartilhamento 1200×630 (opcional); ilustrações de estado vazio/erro (opcional).
- **Sua aprovação** de que as 7 referências em WebP correspondem aos originais e qual define a hierarquia final dos logotipos.

Quando chegarem: colocar em `assets/brand/...`, preencher `ativos.json` e entregar capturas para aprovação.


**Orientação da proprietária (03/12/2026):** os valores dos parâmetros financeiros não serão definidos agora. A proprietária pretende retomá-los com os Guardiões. Até lá, todos permanecem não configurados/indisponíveis, sem valores presumidos ou conversão de ausências em zero. Os Guardiões poderão preparar análises e propostas, mas qualquer alteração seguirá pelo Informar, com aprovação explícita da proprietária e versionamento.

## D15 — repositórios Open-Source (03/12/2026)
- Qual modalidade do ponto de equilíbrio usar como referência (por produto ou pelo mix; as duas já estão implementadas).
- Sub-receitas já cadastráveis (migração 0038 e formulário "Receita composta"); permanece a decisão abaixo sobre receita 100% composta.
- Parâmetros ainda por informar: valor da hora, taxas, impostos, despesas fixas e base de cada rateio.


## Atualização de 05/12/2026

- **D03/D16:** confirmar o acervo oficial, as artes individuais e a hierarquia dos logotipos. Se quiser que a biblioteca também armazene arquivos ou exija um briefing estruturado, definir campos e fluxo antes de ampliar o catálogo atual de referências, originais e hashes.
- **D11:** definir alguma tolerância expressa para divergências quando desejada. A contagem atual encaminha divergências à Central.
- **D13:** decidir se produção, estoque e compras devem integrar o snapshot aprovado. A consulta operacional ao vivo já existe. Esta decisão é independente de D14, cujas metas já integram o snapshot.
- **D15/Q7:** a orientação de adiar valores continua vigente. Para avançar no recorte financeiro condicionado, informar os valores, definir qual modalidade de equilíbrio usar, escolher a modalidade de referência do equilíbrio (por produto ou mix). O cadastro de sub-receitas já foi implementado. A decisão de competência e os critérios de rateio por despesa já foram aprovados.
- **G01/G08:** notas e feedback ficam no D1. Se a proprietária desejar uma taxonomia aberta de conhecimento compartilhado, deve definir quem publica e quais categorias e prazos valem além das fontes empresariais já aprovadas. Uma autorização distinta é necessária para qualquer transferência de memória privada a um provedor.
- **G09:** políticas novas de risco de caixa, queda de margem, desvio de vendas, metas em risco e notificações devem indicar as bases e limiares a usar. O Conselho já reúne os sinais calculáveis a partir dos registros vigentes.
- **Etapa final:** IA real, Tavily, D1 remoto, produção e auditoria seguem seus próprios critérios e autorizações. A decisão sobre Tavily continua limitada aos Guardiões autorizados, ao plano gratuito e à configuração segura.

## D15 — o que a proprietária ainda precisa informar (06/12/2026)
Pelo menu Informar → "Parâmetros financeiros": valor da hora de mão de obra, impostos, taxas, despesas fixas do mês e o critério de rateio de cada despesa. Enquanto isso não for feito, o lucro e o ponto de equilíbrio da empresa aparecem como "indisponível" com a lista do que falta. Para o equilíbrio por mix, escolha: usar as vendas reais do período ou informar uma proporção (cenário).

## Receita composta exige insumo próprio (verificado em 06/12/2026)
Hoje o formulário e o contrato recusam uma receita composta que tenha **somente** sub-receitas: é exigido pelo menos 1 insumo próprio (`ReceitaEntrada.itens`, mínimo 1). Isso não é regra de negócio aprovada, é uma limitação técnica herdada. **Decisão da proprietária:** permitir receita 100% composta (ex.: combo só de sub-receitas)? Enquanto não decidir, a regra permanece como está e nada foi alterado no código.

## Meta/redes sociais (M01–M14) — situação e decisões pendentes
**Implementado localmente (modo simulado, dados fictícios):** contas, agendamento, publicação automática de conteúdo aprovado (uma única tentativa, sem duplicidade), reconciliação de resultado incerto, caixa unificada com busca, calendário editorial (mês/semana/dia), métricas (só de origem real contam), copy estruturada, sugestões automáticas e leitura pelos Guardiões. Calendário: FullCalendar (MIT, versão gratuita) adotado.
**Pendente de autorização específica (nada foi conectado):** contas e permissões Meta (Instagram, Facebook, WhatsApp Business); segredo de assinatura de webhook e modo real (hoje recusado pela configuração); confirmação da versão da Graph API na documentação oficial; Tavily e Workers AI reais; qualquer chamada externa. Aprovadora das publicações: a proprietária, pela Central existente.

## Dependências de ativação (incorporação de código aberto, 06/12/2026)
Nada abaixo foi feito; cada item exige autorização específica: criar o app Meta e conceder permissões; segredos do Worker (`WHATSAPP_APP_SECRET`, token do número, `R2_CONTA_ID`, `R2_CHAVE_ACESSO`, `R2_CHAVE_SECRETA`, `R2_BUCKET`); criar bucket R2 (pode gerar cobrança); cadastrar e aprovar modelos de mensagem do WhatsApp; confirmar a versão da Graph API na documentação oficial; liberar o webhook público; aprovar os textos de consentimento de mensagens.

## Decisões e dependências novas (R01–R09, 06/12/2026)
- **Inteligência comercial para os Guardiões:** hoje só a proprietária vê `/comercial` (permissão `financeiro:ler`). Para o Estrategista consultar esses números é preciso decidir uma ferramenta/permissão; nada foi ampliado sem sua decisão.
- **Atribuição de vendas a campanhas:** sem registrar a origem no pedido, o sistema só mostra coincidência de datas (nunca vendas "atribuídas"). Decidir se o pedido passa a guardar a origem/campanha.
- **Ativação (nada feito):** app Meta e permissões, segredos (`WHATSAPP_APP_SECRET`, `WHATSAPP_TARIFADAS_AUTORIZADAS`, `R2_*`), bucket R2 (pode haver cobrança), aprovação de modelos do WhatsApp, confirmação dos contratos Graph/WhatsApp e das tarifas atuais na documentação oficial, decisão sobre a rota pública do webhook.

## F04–F06 (2026-12-08)
- Autorizar (ou não) a ativação do webhook público do WhatsApp (`WHATSAPP_WEBHOOK_ATIVO`, empresa/conta fixas, segredo, token de verificação). Hoje desligado.
- ~~Aprovar a ferramenta de leitura `ver_inteligencia_comercial` para o Estrategista~~ — **aprovada em 08/12/2026** (ver `CONTRATO_LEITURA_COMERCIAL.md`).
- Aprovar a ferramenta de leitura `ver_rotinas` para o Sábio (preparada, fora do catálogo; ver `DECISIONS.md`).
- Definir os limites das sugestões automáticas (mensagem sem resposta, em horas; conteúdo sem agenda, em dias) pelo formulário do Informar; enquanto não definidos, ficam desligadas.
- Validar o recorte real de imagens em um navegador (etapa final, com a proprietária).
- Definir frequências e limiares para lembretes recorrentes, recompra e metas próximas do prazo (nada foi inventado).

## Rodada final (2026-12-08)
- Sugestões automáticas por limiar (cliente sem resposta, recompra, meta próxima do prazo, conteúdo sem data): quais limiares usar? Nada foi inventado.
- Ativar o armazenamento privado de mídias (R2) quando for o momento: hoje o envio fica só simulado.
