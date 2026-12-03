# Decisões e materiais que dependem da proprietária (03/12/2026)

Tudo o que não está aqui está desenvolvido e **não** depende de você. Nada abaixo foi preenchido com valor inventado.

## 1. D14 — metas dentro do fechamento
Hoje o fechamento aprovado **não** inclui metas (o progresso atual aparece à parte, sem gravar). Para ligar de forma definitiva, preciso de 4 respostas:

| # | Pergunta | Opções | Recomendação |
|---|---|---|---|
| 1 | Quais metas entram? | (a) todas as metas ativas no período; (b) só as que você marcar; (c) só faturamento/vendas/produção, sem personalizadas | (a) com possibilidade de excluir uma meta específica |
| 2 | Qual a data de corte? | (a) último dia do período, fuso da empresa (mesmo corte do fechamento); (b) data escolhida por fechamento | (a) |
| 3 | E se o resultado de uma meta mudar depois? | (a) o fechamento aprovado nunca muda; a correção gera uma **nova revisão** com novo registro das metas; (b) apenas aviso, sem nova revisão | (a) — é a regra já usada para fatos retroativos |
| 4 | Metas encerradas/canceladas no período entram? | (a) entram, com a situação; (b) não entram | (a) |

Garantias já fixadas (não dependem de decisão): snapshot aprovado é imutável; retificação = novo registro; dado ausente nunca vira zero; nenhuma meta é apurada sem resultado registrado.

## 2. D15 / Q7 — valores que só você pode informar
O motor financeiro já calcula; sem estes valores ele mostra "não configurado" (nunca zero). Informe pelo **Informar** (parâmetros de custo; cada alteração é uma proposta que você aprova e fica versionada):

| Grupo | O que informar | Efeito enquanto faltar |
|---|---|---|
| Valor da hora de trabalho | R$ por hora | mão de obra fica fora do custo; margem marcada incompleta |
| Taxas de pagamento | % por venda **e/ou** tarifa fixa por venda (cartão, Pix etc.) | preço de equilíbrio e lucro sem taxa |
| Impostos | % sobre a venda (ou "sem imposto") | lucro sem imposto |
| Despesas fixas | lista (nome, valor mensal, se já está no custo) | rateio indisponível |
| Critério de rateio | por unidade, por hora **ou** % da receita; mais **unidades por mês** (ou **horas por mês**) | custo fixo por unidade indisponível |
| Alerta de variação de custo | já aprovado: 5% (pode mudar) | — |
| Lucro líquido do período | **decisão de regra:** o que entra (despesas pessoais não entram — decisão B1) e se usa caixa ou competência | lucro mostrado como "indisponível (Q7)" |
| Ponto de equilíbrio | **decisão de regra:** calcular por produto ou para o mix de vendas; qual mix | não calculado |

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
- **Sua aprovação** de que as 7 referências em WebP correspondem aos originais e qual define a hierarquia final de logotipos.
Quando chegarem: eu coloco em `assets/brand/...`, preencho `ativos.json` e entrego capturas para aprovação.
