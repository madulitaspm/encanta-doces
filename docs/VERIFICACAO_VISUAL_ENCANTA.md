# Verificação visual da Encanta Doces (15/12/2026)

Método: build do commit original `7f23a80` (09/12, antes do Grimorium) e do commit atual, servidos lado a lado,
com a API simulada (respostas vazias; as telas mostram o estado de erro/vazio, não dados). 26 rotas em 1366 px e
390 px, comparação **pixel a pixel**. Capturas em `/tmp/claude-0/-home-user-encanta-doces/3d948c88-2e46-5ffc-873f-e1d63d7e052e/scratchpad/vis/` (`img-original`, `img-encanta`, `img-grimorium`,
`img-fundadora`, `lado-*.png`).

## Cenário 1 — Fundadora abre "Meu planner — Encanta Doces" (tema `encanta`)
- Pela escolha do ambiente o resultado é **idêntico pixel a pixel** ao planner aberto direto (1366 e 390 px).
- Contra o original: 25 de 52 capturas idênticas (todas de celular, exceto Precificação, Preferências e Produção, e
  Memória e Tábula também no computador). Nas demais, a diferença no computador fica na **lista do menu lateral**
  (rótulos), o resto da tela (logotipo, Potinho, banners, rosa e amarelo, tipografia, cabeçalho) é idêntico.
- Diferenças que **não** são de identidade, e sim de funcionalidade nova aprovada depois do original:
  menu com "Operação" no lugar de "Produção" e sem "Receitas" avulsa (agora é "Livro de Encantamentos" dentro de
  Operação); Operação com as abas Visão geral, Produção e Livro de Encantamentos; Precificação com as subabas;
  Preferências com o bloco "Minha senha"; Conselho com 3 pixels de diferença na região (695, 37), ainda não explicada.
- **Decisão sua:** se quiser o menu do seu planner com os nomes antigos (Produção, Receitas), é uma troca só de
  rótulos e rota; não alterei porque as abas novas dependem de "Operação".

## Cenário 2 — Fundadora abre "Administração — Grimorium"
Portal e administração em verde-esmeralda e dourado, sem mascote nem logotipo da Encanta Doces; abas Visão geral,
Empresas e IA, Crescimento e uso, Pessoas, Suporte, Monitoramento. Com a API simulada vazia aparece o aviso de erro.

## Cenário 3 — Cliente comum (empresa nova, tema `grimorium`)
Planner com a marca Grimorium (verde, dourado, off-white, livro místico), sem Potinho, logotipo, rosa nem amarelo
da Encanta Doces. O Conselho dos Guardiões não aparece na coluna da Visão geral desse tema.

## Limites desta verificação
Sem dados reais nem acesso ao Worker publicado; a comparação cobre estrutura, cor, imagens e tipografia, não o
conteúdo. A confirmação final é a sua, depois de sair e entrar de novo no endereço publicado.
