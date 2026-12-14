# Relatório consolidado — Grimorium beta (desenvolvimento)

Branch `claude/conclusao-integral`. Nada foi publicado, nenhum recurso da Cloudflare foi alterado, sem merge na `main`.

## Commits desta etapa (após `942ecbc`)
`7f9d511` Visão geral e portal · `1015ce4` painel da Fundadora · `b8b4705` estoque comprometido · `f5a1532` redefinição de senha (servidor, migração 0057) · `a8b7998` redefinição (tela) · `c0404e1` backup cifrado e `deploy/pages` · `a7393d4` lint · `e81d05d` testes alinhados · `43d06d9` conferência de identidade na redefinição · `4d2c33a` estoque: cancelamento libera o comprometido e testes de disputa · `461e6d9` telas de acesso e portal no tema Grimorium.

## Verificações
- Lint do projeto, typecheck (todos os pacotes) e formatação: limpos.
- Suíte completa (rodada integral): **2.171 passaram, 9 falharam, 1 ignorada** (2.181).
  - 2 falhas reais, minhas, corrigidas: testes que ainda esperavam "Encanta Doces" no título e "Produção/Receitas" no menu (agora Grimorium e Operação; "Receitas" saiu do menu principal e foi para Precificação/Mais áreas, por decisão anterior). 
  - 1 falha real, minha, corrigida: a rota pública nova `POST /api/acesso/senha/redefinir` não estava na lista de rotas públicas do teste de privacidade (as demais rotas de acesso já estão).
  - 6 falhas (agentes-ia ×2, fluxos-02b, pesquisa-tavily ×3) vieram de quedas do runtime local (miniflare: `UND_ERR_SOCKET`, "Server is not running") durante a rodada longa. Reexecutadas, passam. **A causa exata da queda não foi provada**; tratei como instabilidade do ambiente, não como defeito do código.
- Após as correções rodei apenas os arquivos afetados (89 testes passaram); **não repeti a suíte completa depois delas**.
- Redefinição de senha, propriedades cobertas por teste: código de uso único; validade de 30 min (31 min falha); vínculo ao e-mail da conta (outro e-mail → 403); só o hash é guardado; limites por IP, global e por e-mail (429); auditoria da emissão e do uso, sem o código; revogação das sessões anteriores; resposta idêntica para e-mail inexistente e código errado (sem enumeração). A emissão só existe para a Fundadora e agora **exige declarar como a identidade foi conferida** (pessoalmente ou por contato já conhecido); a declaração fica na auditoria. Saber o e-mail, sozinho, não emite nada. Limite: a conferência é declarada pela Fundadora, o servidor não consegue comprová-la.
- Reserva de estoque, cobertura por testes: duas produções disputando o mesmo ingrediente (409); desmarcar devolve; cancelar a produção libera o comprometido (**falha real corrigida**: antes, uma produção cancelada com execução em andamento continuava contando); finalização aguardando aprovação mantém o comprometido; aprovação faz a baixa definitiva sem contar duas vezes; lote vencido não conta; outra empresa não enxerga nem consome. Lote, validade e baixa duplicada seguem cobertos pelas suítes existentes (fluxos-02b, rastreio de lote). **Limite conhecido:** em disputa simultânea exata, as duas marcações podem ser recusadas (a conferência posterior desfaz ambas); nunca há excesso, mas pode ser preciso repetir.
- Menus: Operação = Visão geral, Produção, Livro de Encantamentos; Precificação = Visão geral, Calculadora de preços, Processos e fichas (ambos com teste). As receitas continuam em um só cadastro.
- Responsividade: 18 telas logadas, 1920/1366/1024/768 sem rolagem horizontal; em 390 e 320 só o seletor "Perfil de desenvolvimento" (inexistente em produção) estoura a largura.

## Concluído
- Visão geral no padrão do protótipo; banners ilustrados; menu Grimorium; Operação.
- Painel da Fundadora com dados reais (cadastros, pessoas, uso, IA, cotas, suporte). Erros, backups e saúde aparecem como "indisponível".
- Estoque: físico, comprometido e disponível; 409 quando faltaria ingrediente; baixa física continua só pela aprovação.
- Redefinição de senha sem e-mail: código de 12 caracteres emitido pela Fundadora (30 min, uso único, só o hash é guardado), com revogação de sessões.
- Backup cifrado (AES-256-GCM) e restauração, testados com dados de teste; exclui credenciais, sessões, convites e tokens.
- `deploy/pages/` preparado para `grimorium.pages.dev` (mesma origem, Worker e D1 existentes).

## Limites reais (não concluído)
- Fidelidade visual: login, recuperação, seletor da Fundadora e painel foram refeitos e capturados em build de produção (seis larguras, sem rolagem horizontal). Comparei lado a lado Visão geral, Operação, Estoque, Financeiro, Pedidos, Compras, Metas, Conteúdo e Materiais com o protótipo: menu, banner ilustrado, abas e tipografia coincidem. **Divergência assumida:** o protótipo mostra números de exemplo e gráficos de demonstração; o sistema só mostra dados reais e, sem eles, informa a ausência (sem inventar). Faixa de aviso de desenvolvimento e seletor de perfil só existem no ambiente local. O cadastro expandido ainda não foi capturado.
- Guardiões e Tábula **não foram provados com IA real** (esta sessão não alcança a Cloudflare); o consumo de neurons e a capacidade de confeiteiras no plano gratuito não foram medidos.
- Recuperação de senha automática por e-mail não existe (sem provedor gratuito comprovado).
- Backup nunca foi executado contra o D1 real; "backups" no painel segue indisponível.
- Suporte, temporizador de Operação, Livro de Encantamentos e histórico de produção: ver `docs/GRIMORIUM_BETA_PROGRESSO.md` para o estado de cada um.

## Configurações externas (dependem da proprietária)
1. Criar o repositório privado `grimorium-backup` e os segredos `CLOUDFLARE_API_TOKEN` (leitura de D1), `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `BACKUP_KEY`; guardar cópia da chave fora do GitHub; copiar `docs/modelos/backup-grimorium.yml.modelo`.
2. Autorizar a criação do projeto Pages `grimorium` (o nome pode estar ocupado) e a origem em `ACESSO_ORIGEM`.
3. Para publicar: atualizar `ENCANTA_VALIDACAO_COMMIT` e `ENCANTA_FASE_D_AUTORIZADA` com o SHA final e aprovar os ambientes do GitHub.

## Publicação e reversão
- Publicar: pelo fluxo existente (fases A–D), que aplica a migração 0057 (aditiva) e envia o Worker `encanta-doces`. O endereço antigo `encanta-doces-teste` continua ativo até a validação.
- Reverter: reenviar o commit anterior pelo mesmo fluxo; a 0057 só adiciona uma tabela e pode ficar sem uso. Antes de publicar, rodar o backup.

## Provar os sete Guardiões com IA real (depois de publicar)
Com IA ligada e o orçamento de 8.000 neurons/dia: conversar com cada Guardião por uma pergunta curta com dados de teste, abrir uma reunião da Tábula com "Como vender no verão?" e conferir em Administração > Empresas e IA o consumo medido. Mocks não contam como prova.
