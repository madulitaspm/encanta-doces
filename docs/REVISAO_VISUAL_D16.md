# Revisão visual D16 — protótipo aprovado × sistema React

Referência: artefato "Protótipo Encanta Doces" (versão de 08/12/2026, o mais recente aprovado). Comparação feita em navegador real (Chromium) com dados fictícios, em 1366, 768 e 390 px. Capturas lado a lado em `docs/revisao-visual/` (1 = protótipo, 2 = antes, 3 = depois desta rodada).

## Divergências registradas

| # | Tela | Protótipo aprovado | Sistema atual | Situação |
|---|---|---|---|---|
| 1 | Todas | Títulos de cartões em Figtree negrito; Bagel só em títulos decorativos | Títulos de cartões em Caprasimo/serifada e valores em DM Mono grande | **Corrigido** (tipografia) |
| 2 | Todas | Sem rotas de API na leitura diária | "Fonte: Pedidos (/api/pedidos)", "Somente leitura. Cada valor vem do servidor…" | **Corrigido**: recolhido em "Detalhes técnicos"; frases de limitação real reescritas ("Novos pedidos entram pela Central de aprovações.") |
| 3 | Cabeçalho | Data por extenso corretamente escrita | "Quarta-Feira, 9 De Dezembro De 2026" (capitalização errada) | **Corrigido** |
| 4 | Cabeçalho | Pílula de data, botão Informar, sino e avatar | Saudação, busca, sino, "Minha conta" (+ seletor e faixa DEV, só em desenvolvimento) | **Proposto** (precisa de decisão) |
| 5 | Visão geral | Banner "Bom dia, Maduh!", 4 cartões de indicadores e "Seu dia em um olhar" | Banner só com a frase; Checklist, Resumo do dia e cartão do Conselho em colunas | **Proposto** |
| 6 | Menu lateral | "Visão geral", "Pedidos e vendas", "Mais áreas" recolhível | "Minha empresa", "Pedidos", lista longa sem agrupamento | **Proposto** |
| 7 | Pedidos/Financeiro | Abas (Pedidos / Vendas / Entregas), cartões-resumo, tabela com selos | Lista de links de atalho e seletor; tabela simples | **Proposto** |
| 8 | Conselho | Universo próprio: menu lateral esmeralda com brasão, faixa em Cinzel | Mantém o menu lateral da Encanta Doces; faixa Cinzel só no conteúdo | **Proposto** |
| 9 | Tábula | Palco com legenda de estados, cartão "Nova reunião" ao lado e ata | Palco com marcadores sobre os Guardiões; formulário abaixo | **Proposto** |
| 10 | Celular | Barra inferior com Início/Planner/Pedidos/Mais | Equivalente (rótulos mais longos: "Minha empresa") | Aceito |

## Decisões necessárias (item 4–9)
* O nome de saudação ("Maduh") não existe na sessão; usar exige um campo de nome de exibição escolhido por você. Não será inventado.
* Reorganizar Visão geral, menu e abas muda a estrutura das telas (sem mudar regras, permissões nem dados). Pode ser feito em rodadas pequenas, tela por tela, com captura antes/depois.

## Mudanças desta rodada
* `base.css`, `componentes.css`, `app.css`, `central.css`, `painel.css`, `d16.css`: tipografia (Figtree em títulos de cartão e números; DM Mono removida de valores comuns; Bagel e Cinzel preservadas onde aprovadas).
* `componentes/DetalheTecnico.tsx` (novo): bloco recolhível de origem do dado.
* Páginas Minha empresa, Pedidos, Produção, Receitas, Estoque, Financeiro, Metas: textos técnicos movidos/reescritos. Nenhum aviso de segurança, privacidade ou limitação real foi removido.
* Não houve alteração de autenticação, permissões, dados, rotas da API nem banco.
