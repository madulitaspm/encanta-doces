# Inventário de rotas e permissões (gerado)

Gerado de `apps/api/src/protecao/inventario.ts` (a suíte reprova rota sem classificação). Para atualizar após mudar rotas: `ATUALIZAR_DOCS=1 npx vitest run apps/api/test/inventario-doc.test.ts`.

Total: 180 rotas.

| Método | Caminho | Permissão | Dado protegido que pode carregar | Nota |
|---|---|---|---|---|
| GET | `/api/saude` | pública | — | Pública; sem dado da empresa. |
| GET | `/api/sessao` | `sessao:ler` | — |  |
| POST | `/api/fundadora/reivindicar` | `sessao:ler` | — | Só quem já está autenticada; código único (segredo da Cloudflare); uma Fundadora para sempre. |
| POST | `/api/suporte/chamados` | `sessao:ler` | — | Só da própria empresa; 10 por hora por pessoa. |
| GET | `/api/suporte/chamados` | `sessao:ler` | — | Só chamados da própria empresa; no-store. |
| GET | `/api/suporte/chamados/:id` | `sessao:ler` | — | Só da própria empresa (404 uniforme). |
| POST | `/api/suporte/chamados/:id/respostas` | `sessao:ler` | — | Só da própria empresa; chamado aberto. |
| GET | `/api/administracao/resumo` | `sessao:ler` | — | Só a Fundadora (404 uniforme); só contagens e IA. |
| GET | `/api/administracao/comercial` | `sessao:ler` | — | Só a Fundadora (404 uniforme); contagens e valores das assinaturas, e-mail mascarado, teste separado do real. |
| GET | `/api/administracao/metricas` | `sessao:ler` | — | Só a Fundadora (404 uniforme); só contagens e datas, sem dado empresarial nem e-mail. |
| POST | `/api/administracao/usuarios/:id/codigo-redefinicao` | `sessao:ler` | — | Só a Fundadora (404 uniforme); gera código de uso único; nunca para a própria Fundadora; só contas com senha. |
| GET | `/api/administracao/empresas` | `sessao:ler` | — | Só a Fundadora; nome e contagens, sem dados da empresa. |
| POST | `/api/administracao/empresas/:id/cota` | `sessao:ler` | — | Só a Fundadora; cota de IA 0..10000; auditada. |
| GET | `/api/administracao/chamados` | `sessao:ler` | — | Só a Fundadora; ordena por prioridade. |
| GET | `/api/administracao/chamados/:id` | `sessao:ler` | — | Só a Fundadora. |
| POST | `/api/administracao/chamados/:id/responder` | `sessao:ler` | — | Só a Fundadora; auditada. |
| POST | `/api/administracao/chamados/:id/classificar` | `sessao:ler` | — | Só a Fundadora; auditada. |
| POST | `/api/sessao/nome` | `sessao:ler` | — | Só o nome de exibição da PRÓPRIA pessoa. |
| GET | `/api/auditoria` | `auditoria:ler` | — | Só campos estruturais (sem texto livre). |
| POST | `/api/tarefas` | `tarefas:enfileirar` | — |  |
| POST | `/api/entradas` | `entradas:criar` | — | Resposta só com ids; o conteúdo enviado não é devolvido. |
| GET | `/api/entradas/:id` | `entradas:ler` | cliente, texto_livre | Título e perguntas do grupo (texto de guardião); só entradas da própria autora/autor sem financeiro:ler. |
| GET | `/api/conselho/sinais` | `entradas:ler` | — | Contagens pelos escopos das salas e permissões de cada módulo; no-store. |
| GET | `/api/conselho/salas` | `entradas:ler` | — | Salas permitidas ao perfil (D1); no-store. |
| POST | `/api/conversas` | `entradas:criar` | — | Cria conversa própria; sala fora do perfil = 404 uniforme. |
| GET | `/api/tabula/rodadas` | `entradas:ler` | texto_livre | Só as rodadas da própria pessoa; no-store. |
| GET | `/api/tabula/rodadas/:id` | `entradas:ler` | texto_livre | Só da própria pessoa (404 uniforme); no-store. |
| GET | `/api/producao/execucoes` | `producao:ler` | — | Histórico de execuções da produção; no-store. |
| GET | `/api/producao/execucoes/:id` | `producao:ler` | — | Execução com checklists e tempos; no-store. |
| POST | `/api/producao/execucoes` | `entradas:criar` | — | Inicia a execução de produção PLANEJADA; sem efeito no estoque. |
| POST | `/api/producao/execucoes/:id/pausar` | `entradas:criar` | — | Idempotente; tempo do servidor. |
| POST | `/api/producao/execucoes/:id/retomar` | `entradas:criar` | — | Idempotente; tempo do servidor. |
| POST | `/api/producao/execucoes/:id/itens/:tipo/:ordem` | `entradas:criar` | — | Marca checklist; não movimenta estoque. |
| POST | `/api/producao/execucoes/:id/finalizar` | `entradas:criar` | — | Rendimento real; a baixa segue só pela proposta aprovada. |
| POST | `/api/producao/execucoes/:id/cancelar` | `entradas:criar` | — | Encerra sem efeito no estoque. |
| POST | `/api/tabula/rodadas` | `entradas:criar` | — |  |
| POST | `/api/anexos` | `entradas:criar` | texto_livre | Texto extraído de PDF/TXT/CSV; o original não é guardado. Só vínculo próprio (404 uniforme); no-store. |
| GET | `/api/anexos` | `entradas:ler` | — | Anexos do vínculo próprio, sem o texto; no-store. |
| GET | `/api/anexos/:id` | `entradas:ler` | texto_livre | Só quem enviou (404 uniforme); devolve os trechos extraídos; no-store. |
| POST | `/api/anexos/:id/excluir` | `entradas:criar` | — | Apaga o texto extraído; só quem enviou. |
| POST | `/api/tabula/rodadas/:id/falas/:ordem/lida` | `entradas:criar` | — | Só grava que a fala foi lida; não chama a IA. |
| POST | `/api/tabula/rodadas/:id/avancar` | `entradas:criar` | texto_livre | Etapa idempotente, só para autor e salas do perfil; no-store. |
| POST | `/api/tabula/rodadas/:id/falas` | `entradas:criar` | — |  |
| POST | `/api/tabula/rodadas/:id/concluir` | `entradas:criar` | — |  |
| GET | `/api/conversas` | `entradas:ler` | — | Só as conversas da própria pessoa; no-store. |
| GET | `/api/agentes` | `entradas:ler` | — | Estado dos agentes (modo, modelo); sem dado da empresa. |
| GET | `/api/agentes/consumo` | `auditoria:ler` | — | Consumo do dia contra os limites; só a proprietária. |
| GET | `/api/conversas/:id` | `entradas:ler` | texto_livre | Texto da PRÓPRIA autora/autor e situação da entrada; terceiros = 404 (C5/C7); no-store. |
| POST | `/api/conversas/:id/mensagens` | `entradas:criar` | — | Só a autora/o autor; texto vira entrada simulada; no-store. |
| POST | `/api/conversas/:id/retomar/:resposta` | `entradas:criar` | — | Reenfileira só tarefa interrompida da própria pessoa. |
| GET | `/api/auditoria/leituras` | `auditoria:ler` | — | Trilha de leitura (C6): só ids; exclusiva da proprietária. |
| GET | `/api/memoria/insumos` | `memoria:ler` | — |  |
| GET | `/api/memoria/insumos/:id` | `memoria:ler` | — |  |
| GET | `/api/memoria/produtos` | `cardapio:ler` | preco_venda | Só leitura; preço de venda só para quem o filtro permite. |
| GET | `/api/memoria/receitas` | `receitas:ler` | preco_venda |  |
| GET | `/api/memoria/receitas/:id` | `receitas:ler` | preco_venda |  |
| POST | `/api/calculos/rendimento` | `receitas:ler` | — | Cálculo puro sobre o corpo enviado; sem leitura de dado da empresa. |
| POST | `/api/calculos/ficha` | `receitas:ler` | — | Cálculo puro sobre o corpo enviado; sem leitura de dado da empresa. |
| GET | `/api/aprovacoes` | `aprovacoes:ler` | cliente, preco_venda, texto_livre | Exclusiva da proprietária (RBAC). |
| GET | `/api/aprovacoes/grupos/:id` | `aprovacoes:ler` | cliente, preco_venda, texto_livre | Exclusiva da proprietária (RBAC). |
| GET | `/api/aprovacoes/propostas/:id` | `aprovacoes:ler` | cliente, preco_venda, texto_livre | Exclusiva da proprietária (RBAC). |
| POST | `/api/aprovacoes/propostas/:id/decisao` | `aprovacoes:decidir` | texto_livre |  |
| POST | `/api/aprovacoes/lote` | `aprovacoes:decidir` | texto_livre |  |
| POST | `/api/aprovacoes/grupos/:id/correcao` | `aprovacoes:decidir` | cliente, texto_livre |  |
| POST | `/api/aprovacoes/propostas/:id/execucao/retomar` | `aprovacoes:decidir` | texto_livre |  |
| POST | `/api/acesso/passkey/registro/opcoes` | pública | — | Pública; convite de uso único; sem dado da empresa. |
| POST | `/api/acesso/passkey/registro/verificar` | pública | — | Pública; convite + desafio de uso único. |
| POST | `/api/acesso/senha/definir` | pública | — | Pública e limitada; exige o código de ativação (segredo do Worker); cria a senha UMA vez da única proprietária sem credencial. |
| POST | `/api/acesso/senha/recuperar` | pública | — | Pública e limitada; exige o código temporário do painel da Cloudflare; só a única proprietária ativa, com o e-mail dela; encerra as sessões antigas. |
| POST | `/api/acesso/senha/solicitar` | pública | — | Pública e limitada; só registra o pedido de redefinição da pessoa (sem código); resposta sempre igual, sem revelar se a conta existe. |
| POST | `/api/fundadora/situacao` | pública | — | Pública e limitada; só leitura; exige o código secreto da Fundadora; mostra a situação da conta e da empresa Encanta Doces declarada, com e-mails mascarados. |
| POST | `/api/fundadora/recuperar` | pública | — | Pública e limitada; exige o código secreto da Fundadora; só a Fundadora (ou, sem designada, a proprietária com o e-mail) define nova senha; vínculo só ao id de ENCANTA_EMPRESA_ID; atômica, auditada, encerra sessões. |
| POST | `/api/acesso/senha/redefinir` | pública | — | Pública e limitada; exige o código de uso único emitido pela Fundadora (30 min, só o hash no banco); resposta uniforme; encerra as sessões antigas. |
| POST | `/api/acesso/cadastro` | pública | — | Pública e limitada (IP/dia e global); cria uma empresa nova e vazia e uma proprietária só dela (autocadastro = 1); nunca reutiliza e-mail existente nem acessa a empresa de outra conta. |
| POST | `/api/acesso/senha/esqueci` | pública | — | Pública e limitada (IP, e-mail e global); resposta SEMPRE igual; só envia ao e-mail da conta um link de uso único (60 min, só o hash no banco). Não troca senha nem abre sessão. |
| POST | `/api/acesso/senha/nova` | pública | — | Pública e limitada; exige o token de recuperação do e-mail (uso único, atômico, expira em 60 min); troca a senha, encerra as demais sessões. Resposta uniforme para link inválido. |
| POST | `/api/acesso/cadastro/verificar` | pública | — | Pública e limitada; confere o link de cadastro sem consumi-lo e devolve só o e-mail da compra. Resposta uniforme para link inválido, expirado, usado ou de compra inativa. |
| POST | `/api/acesso/cadastro/concluir` | pública | — | Pública e limitada; exige o link de cadastro do e-mail da compra Hotmart aprovada (uso único, 72 h); o e-mail vem da compra, nunca do corpo; cria empresa nova e proprietária só dela. |
| POST | `/api/acesso/cadastro/reenviar` | pública | — | Pública e limitada (IP, e-mail e global); resposta SEMPRE igual; reenvia o link só ao e-mail de uma compra aprovada e ainda sem conta, invalidando o anterior. |
| POST | `/api/acesso/access/entrar` | pública | — | Pública e limitada; só existe com ACCESS_IDENTIDADE=1. Valida o JWT do Cloudflare Access no servidor (assinatura, emissor, audiência, validade, assunto) e abre a sessão da conta vinculada a (emissor, assunto); o e-mail só faz o primeiro vínculo de conta existente única; sem conta e sem compra Hotmart vigente = 403. |
| POST | `/api/acesso/access/concluir` | pública | — | Pública e limitada; só com ACCESS_IDENTIDADE=1. Exige JWT do Access válido e compra Hotmart aprovada e vigente no e-mail verificado; cria empresa nova e proprietária só dela, ligada a (emissor, assunto); sem senha nem código. |
| POST | `/api/acesso/senha/entrar` | pública | — | Pública e limitada por IP, e-mail e global; resposta idêntica para e-mail inexistente ou senha errada. |
| GET | `/api/acesso/opcoes` | pública | — | Pública; só informa se o login com Google está configurado (verdadeiro/falso). |
| GET | `/api/acesso/google` | pública | — | Pública e limitada; OAuth do Google com state; só entra e-mail verificado de usuário já autorizado; nunca cria conta nem perfil; resposta uniforme na recusa. |
| POST | `/api/acesso/primeiro-acesso` | pública | — | Pública e limitada; código de ativação (segredo do Worker) emite só convite de uso único da proprietária sem Passkey. |
| POST | `/api/acesso/passkey/entrada/opcoes` | pública | — | Pública; só opções WebAuthn. |
| POST | `/api/acesso/passkey/entrada/verificar` | pública | — | Pública; assinatura da passkey + desafio de uso único. |
| GET | `/api/acesso/usuarios` | `configuracoes:alterar` | — | Só a proprietária; contagens e datas, sem segredos. |
| GET | `/api/acesso/aparelhos` | `sessao:ler` | — | Só os aparelhos e sessões da PRÓPRIA pessoa. |
| POST | `/api/acesso/sair` | `sessao:ler` | — |  |
| POST | `/api/acesso/senha/trocar` | `sessao:ler` | — | Só a senha da PRÓPRIA pessoa; exige a senha atual. |
| POST | `/api/acesso/sair-todos` | `sessao:ler` | — |  |
| POST | `/api/acesso/sessoes/:id/revogar` | `sessao:ler` | — | Só sessão da própria pessoa. |
| POST | `/api/acesso/credenciais/:id/revogar` | `sessao:ler` | — | Só da própria pessoa; exige passkey confirmada há ≤ 10 min. |
| POST | `/api/acesso/convites` | `sessao:ler` | — | Para si; para outra pessoa só a proprietária, na própria empresa; exige passkey confirmada. |
| POST | `/api/acesso/usuarios/:identificador/revogar-tudo` | `sessao:ler` | — | Só a proprietária, na própria empresa; exige passkey confirmada. |
| GET | `/api/estoque` | `estoque:ler` | — |  |
| GET | `/api/estoque/lotes` | `estoque:ler` | — |  |
| GET | `/api/estoque/lotes/:id` | `estoque:ler` | texto_livre | Exceção operacional: motivo/evidência de movimentos e confirmações. |
| GET | `/api/estoque/movimentos` | `estoque:ler` | texto_livre | Exceção operacional: motivo/evidência de movimentos de estoque. |
| GET | `/api/compras` | `compras:ler` | — |  |
| GET | `/api/compras/:id` | `compras:ler` | — |  |
| GET | `/api/fornecedores` | `compras:ler` | — | Contato do FORNECEDOR (não é dado de cliente). |
| GET | `/api/producoes` | `producao:ler` | texto_livre | Exceção operacional: evidência da produção. |
| GET | `/api/producoes/:id` | `producao:ler` | texto_livre | Exceção operacional: evidência da produção. |
| GET | `/api/alertas` | `alertas:ler` | cliente, texto_livre | Exceção operacional: `detalhes` de alertas de estoque; o filtro ainda remove cliente dentro dele. |
| GET | `/api/pedidos` | `pedidos:ler` | cliente |  |
| GET | `/api/pedidos/:id` | `pedidos:ler` | cliente, texto_livre |  |
| GET | `/api/entregas/:id` | `pedidos:ler` | texto_livre |  |
| GET | `/api/ocorrencias-entrega` | `pedidos:ler` | texto_livre |  |
| GET | `/api/financeiro/contas` | `financeiro:ler` | — |  |
| GET | `/api/financeiro/contas/:id` | `financeiro:ler` | texto_livre |  |
| GET | `/api/financeiro/titulos` | `financeiro:ler` | texto_livre |  |
| GET | `/api/financeiro/titulos/:id` | `financeiro:ler` | texto_livre |  |
| GET | `/api/financeiro/movimentos` | `financeiro:ler` | texto_livre |  |
| GET | `/api/minha-memoria` | `sessao:ler` | texto_livre | Só as notas da própria pessoa. |
| POST | `/api/minha-memoria` | `sessao:ler` | — | Feedback privado vinculado a uma sala permitida. |
| POST | `/api/minha-memoria/:id/corrigir` | `sessao:ler` | — | Só nota própria e versão atual. |
| POST | `/api/minha-memoria/:id/esquecer` | `sessao:ler` | — | Apaga só nota da própria pessoa; outra = 404. |
| GET | `/api/financeiro/relatorio` | `financeiro:ler` | texto_livre |  |
| GET | `/api/indicadores` | `indicadores:ler` | — |  |
| GET | `/api/precificacao/lucro` | `financeiro:ler` | — |  |
| GET | `/api/conteudos` | `conteudo:ler` | texto_livre |  |
| GET | `/api/conteudos/:id/historico` | `conteudo:ler` | texto_livre |  |
| GET | `/api/metricas-conteudo` | `conteudo:ler` | texto_livre |  |
| GET | `/api/materiais` | `conteudo:ler` | texto_livre |  |
| GET | `/api/estoque/lotes/:id/rastreio` | `estoque:ler` | texto_livre |  |
| GET | `/api/canais` | `clientes:ler` | texto_livre |  |
| GET | `/api/respostas-rapidas` | `clientes:ler` | texto_livre |  |
| GET | `/api/respostas-rapidas/:id/preparar` | `clientes:ler` | cliente, texto_livre |  |
| GET | `/api/estoque/inventarios` | `estoque:ler` | — |  |
| GET | `/api/estoque/inventarios/:id` | `estoque:ler` | texto_livre |  |
| GET | `/api/empresa/configuracao` | `sessao:ler` | texto_livre |  |
| GET | `/api/empresa/perfil` | `sessao:ler` | texto_livre | Só da própria empresa; CNPJ, contato e metas só para a proprietária; no-store. |
| POST | `/api/empresa/perfil` | `sessao:ler` | — | Só a proprietária; validado e auditado; CNPJ nunca autentica. |
| GET | `/api/empresa/logo` | `sessao:ler` | — | Só a imagem da própria empresa; nosniff e sandbox. |
| POST | `/api/empresa/logo` | `sessao:ler` | — | Só a proprietária; PNG, JPEG ou WebP até 128 KB; nunca SVG. |
| POST | `/api/empresa/logo/remover` | `sessao:ler` | — | Só a proprietária. |
| GET | `/api/caderneta` | `clientes:ler` | cliente | Caderneta Encantada (leitura): exige também financeiro:ler. |
| GET | `/api/caderneta/lembretes` | `clientes:ler` | cliente | PRÉVIA dos lembretes de cobrança (nada é enviado; envio desativado); exige também financeiro:ler. |
| GET | `/api/caderneta/pix` | `clientes:ler` | — | Gera o código Pix (sem gravar a chave); exige também financeiro:ler. |
| GET | `/api/caderneta/clientes/:id` | `clientes:ler` | cliente | Caderneta Encantada (leitura): exige também financeiro:ler. |
| GET | `/api/clientes/analise` | `clientes:ler` | cliente, texto_livre |  |
| GET | `/api/clientes/:id/historico` | `clientes:ler` | cliente, texto_livre |  |
| GET | `/api/materiais/:id` | `conteudo:ler` | texto_livre |  |
| GET | `/api/clientes` | `clientes:ler` | cliente, texto_livre |  |
| GET | `/api/atendimentos` | `clientes:ler` | cliente, texto_livre |  |
| GET | `/api/metas` | `financeiro:ler` | texto_livre |  |
| GET | `/api/automacao/historico` | `auditoria:ler` | — |  |
| GET | `/api/automacao/limites` | `clientes:ler` | — |  |
| GET | `/api/comercial/inteligencia` | `financeiro:ler` | texto_livre |  |
| GET | `/api/metas/:id/historico` | `financeiro:ler` | texto_livre |  |
| GET | `/api/fechamentos` | `indicadores:ler` | — |  |
| GET | `/api/campanhas/conferencia` | `conteudo:ler` | — |  |
| GET | `/api/social/contas` | `conteudo:ler` | — |  |
| GET | `/api/social/publicacoes` | `conteudo:ler` | texto_livre |  |
| GET | `/api/social/painel` | `conteudo:ler` | — |  |
| GET | `/api/social/metricas` | `conteudo:ler` | — |  |
| GET | `/api/social/tendencias` | `conteudo:ler` | — |  |
| GET | `/api/atendimento/central` | `clientes:ler` | cliente, texto_livre |  |
| POST | `/api/social/copy` | `conteudo:ler` | texto_livre | Roteiro de legenda calculado sem IA; nada é gravado. |
| POST | `/api/social/copy/estudio` | `conteudo:ler` | texto_livre, preco_venda | Estúdio de copy sem IA; preço só se a política do perfil permitir; nada é gravado. |
| GET | `/api/social/whatsapp/resumo` | `clientes:ler` | — |  |
| GET | `/api/social/whatsapp/conversa` | `clientes:ler` | cliente, texto_livre |  |
| POST | `/api/social/whatsapp/enviar` | `clientes:ler` | cliente, texto_livre | Só no modo simulado; registra e decide, não envia; modelos tarifados bloqueados. |
| POST | `/api/social/whatsapp/atendimento` | `clientes:ler` | cliente |  |
| POST | `/api/social/simulador/token` | `conteudo:ler` | — | Só no modo simulado; só metadados de validade, nunca o token. |
| POST | `/api/materiais/arquivos/validar` | `conteudo:ler` | — | Valida tipo pelos bytes, tamanho e SHA-256; grava só com o binding privado. |
| POST | `/api/materiais/arquivos/confirmar` | `conteudo:ler` | — | Confirma o objeto pelo binding do R2. |
| GET | `/api/materiais/arquivos/:sha256/url` | `conteudo:ler` | — | Só ativo aprovado e ativo da própria empresa; URL de 15 min. |
| POST | `/api/social/simulador/webhook-whatsapp` | `clientes:ler` | cliente, texto_livre | Só no modo simulado; exige assinatura HMAC; o webhook público segue desativado. |
| POST | `/api/social/simulador/mensagem` | `clientes:ler` | cliente, texto_livre | Só no modo simulado: registra mensagem FICTÍCIA recebida (equivale ao webhook, desativado). |
| GET | `/api/fechamentos-comparar` | `indicadores:ler` | — |  |
| GET | `/api/fechamentos/:id` | `indicadores:ler` | — |  |
| GET | `/api/fechamentos/:id/operacao` | `indicadores:ler` | — |  |
| GET | `/api/compromissos` | `alertas:ler` | texto_livre |  |
| GET | `/api/rotinas` | `alertas:ler` | texto_livre |  |
| GET | `/api/alertas/prazos` | `alertas:ler` | texto_livre |  |
| POST | `/api/simulacoes/equilibrio-mix` | `financeiro:ler` | — | Simulação do ponto de equilíbrio por mix (histórico ou cenário informado); sem texto livre. |
| POST | `/api/simulacoes/promocao` | `indicadores:ler` | — | Simulação sobre dados da empresa; sem texto livre. |
