# D16 — Identidade visual definitiva: briefing, estado atual e lacunas

Data: 08/12/2026 · Branch `claude/conclusao-integral` · **Nenhuma alteração de interface foi feita nesta etapa.** Só levantamento, capturas e plano, para a aprovação da proprietária.

## 1. Fontes reunidas
| Fonte | O que traz |
|---|---|
| `docs/BRAND_GUIDELINES.md`, `docs/VISUAL_IDENTITY.json`, `docs/DESIGN_SYSTEM.md` | Paleta comercial (verde #2F6B57, amarelo #F2C14E, rosa #FF6B9A, creme #FAE9D7, marrom #4B2E1F), linguagem gráfica, regras de logo/mascote, dois ambientes, sete Guardiões (título, cor, artefatos) |
| Três protótipos enviados (Visão geral, Meu Planner, Pedidos e vendas) | Alvo visual do universo Encanta Doces: barra verde com wordmark e onda rosa/amarela, faixa de boas-vindas em rosa com lettering e mascotes, cartões de indicador com ícone colorido, washi tape, textura de papel, corações e estrelas, carimbo "Prévia ilustrativa" |
| `apps/web/public/assets/identidade-visual/` (7 referências WebP + 2 GIFs de estudo), `README.md`, `docs/AUDITORIA_ATIVOS_VISUAIS.md`, `docs/ATIVOS_VISUAIS_MANIFESTO.json` | Material existente. **Nenhum arquivo é ativo oficial aprovado.** Os GIFs são estudo, não mascote oficial |
| `apps/web/src/design/tokens.json`, `ativos.json` (22 identificadores, todos `arquivo: null`), `fontes/` | Tokens, temas `planner` e `conselho`, famílias de fonte (Caprasimo, Bagel Fat One, Figtree, DM Mono, Caveat, Cinzel) |
| `docs/Documento_Mestre_Encanta_Doces_compressed.pdf` + `documento_mestre.json` | Referência visual dos Guardiões (as imagens individuais ainda não foram extraídas nem aprovadas) |

## 2. Estado atual (capturas reais, ambiente local fictício)
Ver a prévia navegável. Resumo honesto:
- **Já existe:** paleta e tokens da marca; tema `planner` (creme/verde) e tema `conselho`; fontes auto-hospedadas; washi tape amarelo nos cartões; anotações em Caveat; navegação lateral (desktop) e inferior (celular); foco visível, contraste testado, textos de ausência ("Sem informação", nunca zero).
- **Não existe:** nenhum logotipo, mascote, guardião, emblema, brasão ou tábula (22 espaços reservados tracejados, "Arte pendente"). A interface está funcional, mas **sem a arte**.

## 3. O que falta para aplicar integralmente os dois universos

### 3.1 Encanta Doces (scrapbook vintage)
| # | Lacuna | Depende de |
|---|---|---|
| E1 | Wordmark e selo no topo da barra lateral (hoje um quadrado tracejado) | Aprovação do logotipo principal e envio do arquivo individual |
| E2 | Faixa de boas-vindas com mascotes (Potinho/Coxinha) como nos protótipos | Arte oficial dos mascotes (parados, 3 expressões do Potinho). Os GIFs de estudo não servem |
| E3 | Cartões de indicador com ícone em bloco colorido (rosa/amarelo) | Pode ser feito com os ícones atuais + tokens, **sem arte nova** (a confirmar). Ícones ilustrados dos protótipos exigem arte |
| E4 | Texturas: papel, quadriculado rosa, ondas, corações, estrelas de 4 pontas, washi tape variado | Arte vetorial/PNG oficial ou aprovação para construir em CSS/SVG simples (formas geométricas, sem redesenhar a marca) |
| E5 | Telas ainda "de sistema": listas com marcadores soltos (atalhos do Planner e de Pedidos), selects nativos, tabelas sem moldura de papel | Só estilo, sem funcionalidade nova |
| E6 | Calendário (FullCalendar) com botões azul-marinho/cinza fora da paleta | Só estilo (tokens), sem novo tema |
| E7 | Rótulos técnicos vazando para a tela: `entrega · atendimento · proximos_7` (Lembretes); data do topo "Terça-Feira, 8 De Dezembro De 2026" (maiúsculas indevidas) | Correção de texto |
| E8 | Nomes de menu dos protótipos ("Visão geral", "Pedidos e vendas") diferem dos atuais ("Minha empresa", "Pedidos" + "Vendas") | **Decisão da proprietária** (só rótulo; rotas e permissões não mudam) |
| E9 | Abas do Planner dos protótipos (Agenda, Calendário editorial, Rotinas, Automações) × página única atual | **Decisão da proprietária** (apresentação, sem mudar dados nem permissões) |
| E10 | Tipografia oficial do lettering da marca ainda não identificada | Proprietária (as fontes atuais são só de interface) |

### 3.2 Conselho dos Sete Guardiões (medieval)
| # | Lacuna | Depende de |
|---|---|---|
| C1 | **Divergência de paleta:** o tema atual é marrom-chocolate com dourado/bronze (steampunk, conforme `BRAND_GUIDELINES`), mas o briefing atual pede verde-esmeralda e dourado envelhecido | **Decisão da proprietária:** qual vale? (ver §5) |
| C2 | Os sete Guardiões oficiais (robôs/personagens) não existem como arquivo; o Documento Mestre tem as imagens em PDF | Extração e aprovação individual (nada será redesenhado) |
| C3 | Emblema, brasão e Tábula Redonda (3 espaços reservados) | Arte oficial |
| C4 | Nomes na tela divergem dos títulos oficiais: "Confeiteiro", "Guardião do Tesouro", "Criativo" × "Mestre das Receitas", "Protetor do Tesouro", "Feiticeiro da Criatividade" | Só texto; confirmar o uso dos títulos oficiais |
| C5 | Brasões por Guardião e cores por Guardião (já em tokens) aplicados em cabeçalhos, salas e propostas | Depende de C2/C3 |
| C6 | Separação visual clara Planner × Conselho ao navegar (já existe `UniversoConselho`; falta a moldura medieval) | Depende de C1 |

## 4. O que NÃO muda (garantias)
Funcionalidades, navegação (rotas), permissões, arquitetura, Central de Aprovações, regras dos sete Guardiões, catálogo de ferramentas, migrações e Documento Mestre. Nenhum mascote ou logotipo será redesenhado ou "imitado": só arte aprovada entra; sem arquivo, continua o espaço reservado. Nenhum tema/biblioteca visual novo será instalado sem aprovação.

## 5. Decisões necessárias da proprietária (antes de qualquer alteração definitiva)
1. Aprovar (ou não) cada uma das 7 referências como ativo oficial e indicar o **logotipo principal**. Enviar os arquivos individuais (logo, selo, monograma, Potinho parado nas 3 expressões, Coxinha).
2. **Conselho:** verde-esmeralda + dourado envelhecido (briefing atual) **ou** chocolate + bronze (documentação anterior)? Recomendação: esmeralda + dourado envelhecido, mantendo o marrom só como detalhe.
3. Autorizar a extração das imagens dos Guardiões do Documento Mestre, para aprovação uma a uma.
4. Rótulos do menu (E8) e abas do Planner (E9): seguir os protótipos ou manter os atuais?
5. Texturas e ornamentos (E4): construir com CSS/SVG geométrico simples, ou aguardar arte própria?
6. Ícones dos cartões (E3): usar os ícones atuais em blocos coloridos, ou aguardar arte ilustrada?

## 6. Plano proposto (só depois da aprovação visual)
1. **Ativos:** registrar em `ativos.json` apenas os arquivos aprovados (manifesto, hash, licença); o resto segue como espaço reservado.
2. **Tokens e componentes (Encanta Doces):** E3, E5, E6, E7 (sem arte nova), prévia por tela para aprovação.
3. **Cabeçalho e faixa de boas-vindas** com logotipo e mascotes aprovados.
4. **Conselho:** tema conforme a decisão C1; moldura, brasões e Guardiões aprovados; títulos oficiais.
5. **Evidências:** capturas desktop/celular, contraste WCAG AA, teclado e foco, textos longos; testes direcionados; relatório para a aprovação final.
Cada etapa em commit próprio, sem deploy, sem merge na main e sem auditoria independente.

## 7. Decisões pendentes mantidas e autorização registrada
| Tema | Situação | Onde está registrado |
|---|---|---|
| `ver_inteligencia_comercial` | **Autorizada pela proprietária em 08/12/2026**, só para o Estrategista (`vendas`); catálogo de 40 ferramentas; teste em `ver-inteligencia-comercial.test.ts` | `DECISIONS.md` (Rodada final funcional), `CONTRATO_LEITURA_COMERCIAL.md`, `MATRIZ_CAPACIDADES_GUARDIOES.md`, `MATRIZ_CONCLUSAO.md` |
| `ver_rotinas` (Sábio) | **Pendente.** Preparada em `FERRAMENTA_PREPARADA_ROTINAS`, fora do catálogo; nenhum Guardião a recebe (teste prova) | `DECISIONS.md`, `DECISOES_PENDENTES_PROPRIETARIA.md` |
| Receitas compostas 100% de sub-receitas | **Pendente.** Hoje exige ao menos 1 insumo próprio | `DECISOES_PENDENTES_PROPRIETARIA.md`, `DECISIONS.md` |
| Limites dos alertas automáticos | Agora **configuráveis** (Informar → Central, migração 0047), mas **não configurados**: as sugestões ficam desligadas até a proprietária definir os valores. Os alertas de prazo antigos mantêm antecedências provisórias rotuladas | `DECISIONS.md`, `DECISOES_PENDENTES_PROPRIETARIA.md` |
| Recorte real de imagens | Validar em navegador real na etapa final | `DECISIONS.md`, `DECISOES_PENDENTES_PROPRIETARIA.md` |
