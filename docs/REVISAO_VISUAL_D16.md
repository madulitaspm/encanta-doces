# Revisão visual D16 — protótipo aprovado × sistema React

Referência: artefato "Protótipo Encanta Doces" (versão de 08/12/2026, o mais recente aprovado). Comparação feita em navegador real (Chromium) com dados fictícios, em 1366, 768 e 390 px. Capturas lado a lado em `docs/revisao-visual/` (1 = protótipo, 2 = antes, 3 = depois desta rodada).

## Divergências registradas

| # | Tela | Protótipo aprovado | Sistema atual | Situação |
|---|---|---|---|---|
| 1 | Todas | Títulos de cartões em Figtree negrito; Bagel só em títulos decorativos | Títulos de cartões em Caprasimo/serifada e valores em DM Mono grande | **Corrigido** (tipografia) |
| 2 | Todas | Sem rotas de API na leitura diária | "Fonte: Pedidos (/api/pedidos)", "Somente leitura. Cada valor vem do servidor…" | **Corrigido**: recolhido em "Detalhes técnicos"; frases de limitação real reescritas ("Novos pedidos entram pela Central de aprovações.") |
| 3 | Cabeçalho | Data por extenso corretamente escrita | "Quarta-Feira, 9 De Dezembro De 2026" (capitalização errada) | **Corrigido** |
| 4 | Cabeçalho | Pílula de data, botão Informar, sino e avatar | Saudação, busca, sino, "Minha conta" (+ seletor e faixa DEV, só em desenvolvimento) | **Corrigido** (cabeçalho com data, Informar, sino e conta; busca mantida e integrada) |
| 5 | Visão geral | Banner "Bom dia, Maduh!", 4 cartões de indicadores e "Seu dia em um olhar" | Banner só com a frase; Checklist, Resumo do dia e cartão do Conselho em colunas | **Corrigido** |
| 6 | Menu lateral | "Visão geral", "Pedidos e vendas", "Mais áreas" recolhível | "Minha empresa", "Pedidos", lista longa sem agrupamento | **Corrigido** |
| 7 | Pedidos/Financeiro | Abas (Pedidos / Vendas / Entregas), cartões-resumo, tabela com selos | Lista de links de atalho e seletor; tabela simples | **Corrigido** |
| 8 | Conselho | Universo próprio: menu lateral esmeralda com brasão, faixa em Cinzel | Mantém o menu lateral da Encanta Doces; faixa Cinzel só no conteúdo | **Corrigido** |
| 9 | Tábula | Palco com legenda de estados, cartão "Nova reunião" ao lado e ata | Palco com marcadores sobre os Guardiões; formulário abaixo | **Corrigido** |
| 10 | Celular | Barra inferior com Início/Planner/Pedidos/Mais | Equivalente (rótulos mais longos: "Minha empresa") | Aceito |

## Decisões (aprovadas pela proprietária em 09/12/2026)
* O nome de saudação ("Maduh") não existe na sessão; usar exige um campo de nome de exibição escolhido por você. Não será inventado.
* Reorganizar Visão geral, menu e abas muda a estrutura das telas (sem mudar regras, permissões nem dados). Pode ser feito em rodadas pequenas, tela por tela, com captura antes/depois.

## Mudanças desta rodada
* `base.css`, `componentes.css`, `app.css`, `central.css`, `painel.css`, `d16.css`: tipografia (Figtree em títulos de cartão e números; DM Mono removida de valores comuns; Bagel e Cinzel preservadas onde aprovadas).
* `componentes/DetalheTecnico.tsx` (novo): bloco recolhível de origem do dado.
* Páginas Minha empresa, Pedidos, Produção, Receitas, Estoque, Financeiro, Metas: textos técnicos movidos/reescritos. Nenhum aviso de segurança, privacidade ou limitação real foi removido.
* Não houve alteração de autenticação, permissões, dados, rotas da API nem banco.

## Rodada final (D16) — estado antes da aprovação final
* **Nome de exibição:** campo "Como você gostaria de ser chamada?" em Minha conta; migração aditiva `0049_nome_exibicao.sql` (tabela nova `preferencias_usuario`, sem alterar `usuarios`: contas existentes continuam iguais e ficam sem nome até a pessoa preencher); rota `POST /api/sessao/nome` (cada usuária edita só o próprio nome; e-mail, perfil e permissões intocados); saudação por horário.
* **Visão geral:** quatro indicadores do protótipo; "Seu dia em um olhar" usa dados reais (compromissos de hoje/atrasados, alertas de validade, propostas na Central).
* **Telas operacionais:** faixa de indicadores com dados reais (mesmas consultas e permissões) em Pedidos, Vendas, Financeiro, Produção (andamento e próximo prazo), Estoque (alertas de validade), Compras (compras e fornecedores), Receitas e Atendimento (clientes). Abas, barra de ações e títulos de seção em Figtree em todas.
* **Conselho:** menu esmeralda com brasão, Cinzel, Salão, **sala individual como tela própria** (cabeçalho com retrato e "Voltar ao Salão"; histórico à esquerda, chat ao centro, carta à direita), Tábula com a mesa e o cartão "Nova reunião".
* **Gráficos:** rótulos e legenda em tinta (10,9:1); a barra amarela (2:1) recebeu contorno (contraste não textual ≥ 3:1).
* **Responsividade (1920, 1366, 1024, 768, 390, 320 px, 26 rotas, Chromium):** sem rolagem horizontal; alvos de toque ≥ 24 px (campo de busca da caixa unificada corrigido); faixas ilustradas legíveis em 320 px (mascote e título sem sobreposição); estouro do Estúdio de Copy em 320 px corrigido. Os "textos cortados" apontados pela varredura eram só títulos para leitores de tela.
* **Tábula sem IA (falha reportada em 09/12/2026):** ver `docs/TABULA_IA_DIAGNOSTICO.md`.
* **Testes:** web 847/847; servidor: ver o relatório final; ESLint, Prettier e typecheck limpos.
* **Capturas depois:** `docs/revisao-visual/depois/` (computador, tablet, celular e 320 px).

## Pendências reais (não implementadas, sem telas vazias)
* **Entregas:** não existe rota de lista de entregas (só `/api/entregas/:id` e ocorrências); a aba do protótipo exigiria nova rota de leitura.
* **Histórico das conversas (agregado) e Capacidades:** não são rotas; o histórico fica em cada sala e as capacidades no cartão de cada Guardião do Salão.
* **Estoque "abaixo do mínimo":** não há rota de leitura exposta ao front-end; só alertas de validade.
* **Planner, Conteúdo, Metas, Precificação:** têm faixa, abas e barra de ações, mas não tiras de indicadores (sem fonte de dados já exposta ou sem registros).
* Autenticação, permissões, dados e regras de negócio não foram alterados. Nada foi enviado ao GitHub: aguarda sua aprovação final.
