# Grimorium beta — relatório de progresso

Branch `claude/conclusao-integral`. Nada foi publicado, nenhum D1 remoto foi tocado, nenhum serviço pago.

## Etapa 1 — Fundadora, seletor e tema por empresa (concluída localmente)

| Item | Estado |
|---|---|
| Migração aditiva `0052_fundadora.sql`: tabela `fundadora` (uma linha, `UNIQUE`) e `empresas.tema` | Pronta, testada com D1 local |
| Designação por código secreto `CODIGO_FUNDADORA` (≥ 24 caracteres, cadastrado na Cloudflare), pela conta já autenticada, uma vez só | Feita; limitada por tentativas; auditada |
| `/api/sessao` informa `tema`, `fundadora`, `fundadoraAberta` em UMA consulta ao D1 (orçamento do plano gratuito preservado: 2 consultas) | Feita |
| Seletor "Meu planner — Encanta Doces / Administração — Grimorium" só para a Fundadora; demais pessoas entram direto | Feito (web) |
| Tema aplicado no documento (`data-tema`) | Mecanismo pronto; o visual Grimorium entra na Etapa 3 |
| Nunca por e-mail digitado; nunca cria conta; não reativa contas | Testado |

**Como a Fundadora é definida (o que você faz depois da publicação):** no painel da Cloudflare, no Worker, cadastre o segredo `CODIGO_FUNDADORA` (24+ caracteres variados). Entre com a sua conta, abra "Minha sessão", use "Designar a Fundadora" e informe o código. Depois, apague o segredo.

**Atenção a registrar:** a Fundadora é a conta que usar o código. Se os dados históricos da Encanta Doces estiverem na empresa da conta antiga (e não na da conta nova), é preciso decidir, com a sua aprovação, qual empresa o seletor abre como "Meu planner". Isso exige olhar o D1 real e não foi feito.

Testes: `fundadora.test.ts` (8), `ambientes.test.tsx` (6), inventário/rotas regenerados, `acesso-passkey` (custo de consultas) verde.

## Etapa 2 — Tábula simultânea, diálogo RPG e cota por empresa (concluída localmente)

| Item | Estado |
|---|---|
| Os Guardiões escolhidos começam a analisar juntos (até 3 inícios por chamada, para caber nas 50 consultas do plano gratuito; os demais seguem no ciclo seguinte) | Feito |
| Ordem de fala = ordem real de conclusão (`agente_respostas.atualizado_em`), sem ordem fixa; gravação atômica e imutável | Feito e testado |
| Falha de um Guardião não derruba os outros; a rodada só fica "interrompida" quando nada mais está rodando; "retomar" refaz só os que falharam, sem repetir chamadas já concluídas | Feito e testado |
| Síntese do Sábio só depois de todos os pareceres | Feito e testado |
| Confirmação de leitura gravada no D1 (migração `0053_tabula_leituras`, rota `POST …/falas/:ordem/lida`), sem chamar a IA | Feito e testado (idempotente, 404 para fala inexistente) |
| Interface RPG: um balão por vez, retrato, nome e especialidade, digitação, primeiro clique mostra o texto completo, segundo confirma a leitura; estados reais por Guardião (aguardando, pensando, pronta, falando, lida, falha); "Os Guardiões ainda estão pensando."; histórico e ata abaixo da mesa | Feito (web) |
| Retomada após sair/atualizar: reabre a rodada salva, com falas, estados e leituras | Feito e testado |
| Cota de IA por empresa configurável (migração `0054_cotas_ia_empresa`); vale o menor entre o teto da empresa e o padrão; o consumo diário já reflete o valor | Feita no servidor; o painel para alterá-la entra na Etapa 4 |

**O que NÃO está provado ainda (e por quê):** esta sessão não tem acesso à Cloudflare, então não foi medido o consumo real de neurons de conversas individuais nem de uma Tábula completa, e não há evidência nova de que os sete Guardiões respondem na plataforma publicada. Isso só se comprova depois da publicação, com a IA ligada. Até lá, a estimativa de quantas confeiteiras cabem na franquia gratuita (10.000 neurons/dia na conta toda, nosso teto de 8.000) fica pendente; qualquer número agora seria chute.

**Testes:** `agentes-ia.test.ts` (4 novos da Tábula simultânea), `agentes-ia-002.test.ts` (3 novos da cota; arquivo 31/31), web `tabula.test.tsx` reescrito para o diálogo RPG, `estatico.test.ts` (23 rotas de escrita), typecheck API e web, ESLint e Prettier sem erros.

## Etapa 3 (parcial) — Precificação em três subabas

- Precificação agora tem **Visão geral**, **Calculadora de preços** (rentabilidade e simulador de promoção já existentes) e **Processos e fichas** (a lista de Receitas e o histórico de preços de insumo, as mesmas telas, sem cadastro duplicado). Componente novo e reutilizável `Subabas` (setas, Home e End; só a subaba aberta consulta o servidor).
- "Receitas" deixou de ser item principal do menu e passou para "Mais áreas"; a rota e o detalhe continuam funcionando.
- Pendente na Etapa 3: camada de execução da Operação (temporizador, pausa, checklists, rendimento real, histórico) e o tema visual Grimorium em React. A baixa automática de estoque ao marcar o ingrediente depende de uma decisão (ver abaixo).

## Etapa 3 — Operação: execução da produção (concluída localmente)

Migração aditiva `0055_producao_execucao.sql` e rotas `/api/producao/execucoes/*`.

| Item | Estado |
|---|---|
| Subabas de Operação: Visão geral (a tela de Produção existente), Produção (execução) e Livro de Encantamentos (as Receitas, sem cadastro duplicado) | Feito |
| Execução nasce da **receita vigente** da produção PLANEJADA: ingredientes e etapas do modo de preparo vêm do servidor | Feito e testado |
| Temporizador e pausa/retomada com **relógio do servidor**; uma execução aberta por produção (índice único); pausar/retomar repetidos não contam em dobro; encerrada, o tempo congela | Feito e testado |
| Checklist de ingredientes com **quantidade realmente usada**; desfazer limpa a quantidade; etapas de preparo | Feito e testado |
| Conferência final: rendimento real, perdas, observações; histórico imutável (sem DELETE) | Feito e testado |
| Isolamento entre empresas (404 uniforme) | Testado |
| **Nenhum efeito no estoque**: nem movimento, nem reserva | Testado (contagens antes/depois iguais) |

### Pedido de reserva ao confirmar o ingrediente — análise e impedimentos (decisão necessária)

A ideia (20 ovos físicos, 4 confirmados → 16 disponíveis) casa com o mecanismo de **reservas** que já existe: a reserva sobe `reservado` do lote (disponível = saldo − reservado) e a aprovação final de "produção realizada" **consome a reserva** (`consumo_producao_reservado`), então não há baixa em dobro e liberar a reserva desfaz o efeito. Os impedimentos reais, que impedem ligar isso direto ao checkbox sem uma decisão sua:

1. **Reserva exige proposta aprovada** (`proposta_id` obrigatório; criação só pelo efeito `reserva.criar` da Central). Um checkbox por ingrediente viraria uma proposta por clique.
2. **Reserva é por lote, não por insumo.** O sistema precisa escolher o lote (validade, liberado para uso, saldo livre); o checkbox hoje só sabe o insumo.
3. **Só vale para produção PLANEJADA** e exige a versão do lote no momento (se o lote mudar, a reserva é recusada).
4. Desfazer o checkbox exigiria outra proposta (`reserva.liberar`).

Para fazer sem enfraquecer nada, a reserva automática pelo checkbox exigiria **uma operação nova e restrita**: o servidor escolhe o lote pelo critério existente (validade mais próxima, liberado, com saldo livre), cria a reserva e a proposta já decidida pela própria proprietária no ato do clique, registrando auditoria e aplicando as MESMAS guardas de lote e validade. É uma mudança na arquitetura de aprovação (decisão automática do clique), por isso **não foi feita** sem sua confirmação explícita.

Enquanto isso, a Operação registra a confirmação e a quantidade usada e, ao finalizar, leva à proposta "produção realizada" existente (baixa única pelo mecanismo aprovado).

### Ingredientes confirmados aparecem como "Em produção" (decisão da proprietária, 14/12)

Implementação **sem tocar no mecanismo de aprovação**: a confirmação no checklist já grava `confirmado` e a quantidade usada em `producao_execucao_itens`. O saldo do Estoque (`GET /api/estoque`) passou a devolver `em_execucao_milesimos` por insumo, **derivado** (soma dos ingredientes confirmados das execuções `em_andamento`/`pausada`). Efeitos:

- Físico 20 ovos, 4 confirmados → a tela mostra Físico 20 e "Em produção" 4 (sobram 16 para as outras produções).
- Desfazer a marcação, finalizar ou cancelar a execução zera o valor (nada para corrigir: não há escrita).
- **Não há baixa nem reserva de lote**: a baixa definitiva continua só pela proposta "produção realizada" aprovada (guardas de lote, validade e movimentação única intactas); como a execução encerrada sai da soma, nada é descontado em dobro.
- Limite conhecido: é um indicador. Ele **não impede** outra produção de consumir o mesmo lote pela via existente; o bloqueio efetivo continuaria exigindo reserva de lote por proposta aprovada (alternativa rejeitada por mudar a aprovação).

Teste: `producao-execucao.test.ts` (físico intacto, em produção 4 → 0 ao desfazer e ao cancelar, sem reservas).

### Reaproveitamento de repositórios open source (inventário)

Esta sessão **só acessa** `madulitaspm/encanta-doces`; os repositórios externos pedidos não podem ser lidos daqui (acesso negado), então **nenhum código externo novo foi copiado** e as licenças abaixo **não foram verificadas por mim**. Já estão no projeto, com versões fixadas e licença registradas em `docs/` (OSS-*): Recharts, FullCalendar, Pragmatic DnD, react-dropzone, aws4fetch, simplewebauthn. Regra: InvenTree/ERPNext/Chatwoot/Agents/shadcn dashboard entram só como **referência de conceito** (regras de negócio) até a licença de cada arquivo ser confirmada; ERPNext é GPL-3.0 (conhecimento geral, a confirmar) e não pode ter código copiado sem autorização.

## Etapa 4 (parte 1) — Painel da Fundadora e central de suporte

- **Migração 0056 (aditiva):** `chamados` e `chamado_respostas` (bug, sugestão, reclamação, dúvida; status aberto → em análise → respondido → resolvido/descartado; prioridade baixa/normal/alta/urgente). Histórico imutável (sem DELETE, sem edição do conteúdo).
- **Servidor** (`src/administracao/rotas.ts`): suporte da pessoa só da PRÓPRIA empresa (404 uniforme entre empresas, 10 chamados/hora); administração só da Fundadora (404 uniforme para as demais): resumo (empresas, pessoas, chamados, IA do dia), empresas com cota diária de IA editável (0–10000 neurons, auditada), fila de chamados por prioridade, resposta e classificação auditadas. Nenhum dado empresarial (pedidos, finanças, receitas) é exposto.
- **Telas:** "Fale com a equipe do Grimorium" em Minha sessão; Administração com subabas Visão geral, Empresas e IA, Suporte (reaproveitando `Subabas`, `Tabela`, `CartaoIndicador`).
- **Testes:** `administracao.test.ts` (isolamento, 404 para não Fundadora, imutabilidade, cota auditada), `administracao.test.tsx` (resumo, cota, resposta), inventário e auditoria de rotas atualizados.
- **Licenças verificadas nos repositórios clonados (leitura):** InvenTree MIT; TanStack Table MIT; Recharts MIT; Cloudflare Agents MIT; shadcndashboard MIT; FullCalendar MIT; Playwright Apache-2.0; workers-sdk Apache-2.0/MIT; Chatwoot MIT com partes proprietárias ("enterprise") → só conceito; ERPNext GPL-3.0 → só conceito. **Nenhum código desses repositórios foi copiado**: o painel usa os componentes próprios (Tailwind/Radix do shadcndashboard não entram, para não duplicar sistema de estilo); TanStack Table fica para quando as listas passarem de centenas de linhas.
- **Pendente da Etapa 4:** investigação de `grimorium.pages.dev`, gráficos de crescimento/uso (Recharts já instalado), saúde da plataforma e monitoramento de backups.

### Endereço `grimorium.pages.dev` — análise (não verificável daqui)

- **Disponibilidade do nome:** não consigo consultar a Cloudflare nesta sessão; só a criação do projeto Pages confirma se `grimorium` está livre (nomes de `pages.dev` são globais).
- **Front em Pages + API no Worker em outro domínio NÃO é recomendado:** os domínios de Pages e de Workers são sites diferentes; o cookie de sessão (`SameSite`) deixaria de ser enviado, e o contorno (`SameSite=None` + CORS com credenciais) é bloqueado como cookie de terceiros por Safari e, aos poucos, por outros navegadores. Também enfraqueceria a verificação de origem/CSRF atual.
- **Opção viável (mesma origem):** projeto Pages `grimorium` com uma Pages Function que encaminha `/api/*` ao Worker `encanta-doces` por *service binding* (sem sair da Cloudflare, sem custo). O navegador só enxerga `grimorium.pages.dev`; o cookie fica de primeira parte, e `ACESSO_ORIGEM` passa a aceitar essa origem. Mantém o mesmo D1 e o isolamento por empresa.
- **Custo/limites:** Pages e service bindings no plano gratuito; as requisições da Function contam na franquia diária de Workers (100 mil) junto com a do Worker.
- **Depende de aprovação:** criar o projeto Pages é mudança de infraestrutura na Cloudflare; não foi feita.

## Etapa final de desenvolvimento (commits após `942ecbc`)

- **Visão geral, painel da Fundadora e login Grimorium:** quatro indicadores, faixa "Seu dia em um olhar", abas Visão geral / Empresas e IA / Crescimento e uso / Pessoas / Suporte / Monitoramento, com dados reais de `GET /api/administracao/metricas`. O que ainda não é medido (erros da aplicação, backups, saúde) aparece como **indisponível**, sem números inventados.
- **Estoque comprometido:** `GET /api/estoque` devolve físico, comprometido e disponível. Confirmar um ingrediente na execução compromete a quantidade; duas produções não comprometem o mesmo ingrediente (409 `ESTOQUE_INSUFICIENTE`, com reconferência após a gravação). A baixa física continua só pela proposta aprovada (lote, validade, movimentação única); nada é descontado duas vezes.
- **Redefinição de senha sem e-mail (gratuita):** a Fundadora gera, em Pessoas, um código de 12 caracteres (30 min, uso único, só o hash fica no banco, migração aditiva 0057). A pessoa usa "Esqueci minha senha" com e-mail + código + nova senha; sessões antigas são revogadas. Resposta uniforme para erro, limites por IP/e-mail/global. **Pendente para a versão comercial:** recuperação automática por e-mail (exige provedor de e-mail gratuito comprovado).
- **Backup criptografado:** `scripts/backup/` (AES-256-GCM, chave em `BACKUP_KEY`, só leitura do D1, exclui credenciais/sessões/convites/tokens e colunas sensíveis, um arquivo por empresa/ano/mês, manifesto com SHA-256, restauração para arquivo SQL com verificação de hash). Modelo de workflow em `docs/modelos/backup-grimorium.yml.modelo` para o repositório privado `grimorium-backup`. **Falta (depende da proprietária):** criar o repositório privado, cadastrar os 4 segredos e rodar o primeiro backup + restauração de prova. Até lá "Monitoramento > backups" continua "indisponível".
- **grimorium.pages.dev (preparado, não criado):** `deploy/pages/` (Pages Function com service binding ao Worker `encanta-doces`, mesma origem). Exige autorização para criar o projeto Pages, verificar se o nome está livre e incluir a origem em `ACESSO_ORIGEM`.

## Cadastro em duas etapas e personalização empresarial (commits `aef110c`, `f49d71b`)

- **Migração 0058 (aditiva):** `perfil_pessoa`, `empresa_perfil` (nome fantasia, CNPJ opcional ou `sem_cnpj`, ramos, complemento em JSON), `empresa_logo` (PNG/JPEG/WebP até 128 KB, validado por assinatura; SVG recusado).
- **Etapa 1:** nome completo, e-mail, senha, confirmação (sem papel administrativo possível; o e-mail digitado nunca concede Fundadora). **Etapa 2:** nome fantasia, CNPJ (dígitos verificadores, sem consulta externa, nunca usado para autenticar), ramos, logo opcional. Em seguida, boas-vindas e ambiente vazio.
- **Perfil complementar** em Configurações (somente a proprietária da própria empresa edita; não bloqueia o acesso).
- **Guardiões:** recebem nome fantasia, ramo e estágio; objetivos, dificuldades, meta, equipe e disponibilidade só para os Guardiões a que cabem; **nunca CNPJ, contato ou cidade**.
- **Painel da Fundadora:** funil de cadastro (iniciados, concluídos, pendentes, taxa) e segmentos por ramo, só contagens.
- **Testes:** isolamento entre empresas, validação, logo (tipo, tamanho, nosniff, outra empresa 404), minimização por Guardião, funil.
- **Evidências visuais:** `docs/capturas-cadastro/` (build real, API simulada; ver LEIAME).
- **Vínculo da Fundadora (implementado, não executado):** rotas `/api/fundadora/situacao` e `/recuperar`, UI em “Esqueci minha senha” e pedido de redefinição da cliente (migração 0059). Falta **verificar** o estado real: depende do estado real do D1 (inacessível nesta sessão) e de decisão da proprietária. Hoje, a designação como Fundadora marca a empresa da própria conta como `encanta`.

## Checklist de publicação assistida (ordem de execução)

Legenda: **[C]** Claude consegue preparar/executar no repositório; **[V]** depende da proprietária (painel Cloudflare/GitHub). Nunca enviar segredo no chat.

1. [C] Fixar o SHA definitivo e confirmar o CI verde desse SHA.
2. [V] Criar o repositório privado `grimorium-backup` (sem arquivos de código).
3. [V] No `grimorium-backup`, cadastrar os 4 segredos (`CLOUDFLARE_API_TOKEN` somente leitura de D1, `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `BACKUP_KEY`); guardar a `BACKUP_KEY` fora do GitHub (gerenciador de senhas e cópia offline).
4. [V] Cloudflare Pages: tentar criar o projeto `grimorium`; se o nome estiver ocupado, escolher alternativa gratuita sem nome/e-mail pessoal (ex.: `grimorium-confeitaria`).
5. [V] Configurar a ligação interna (service binding `GRIMORIUM_API` → Worker `encanta-doces`) conforme `deploy/pages/`.
6. [V] Incluir a origem do Pages em `ACESSO_ORIGEM` (segredo/variável do Worker).
7. [V] GitHub: atualizar `ENCANTA_VALIDACAO_COMMIT` e `ENCANTA_FASE_D_AUTORIZADA` com o SHA completo e aprovar os ambientes (`ambiente-teste`, `ambiente-teste-d`).
8. [C+V] Migrações aditivas 0053–0058 aplicadas pela fase "banco" do fluxo existente (com backup antes; nenhuma exclusão).
9. [V] Confirmar plano Free, sem cartão, e ativar Workers AI; manter limite interno de 8.000 neurons/dia.
10. [V] Definir `CODIGO_FUNDADORA` (≥ 24 caracteres) como segredo; usar `POST /api/fundadora/reivindicar` logada com a conta a designar; **depois apagar o segredo**. Vincular a conta oficial à empresa Encanta Doces existente pelo portal (ver `docs/FUNDADORA_VINCULO_E_RECUPERACAO.md`); cadastrar também o segredo `ENCANTA_EMPRESA_ID`.
11. [C+V] Publicar (só após sua autorização explícita) e validar HTTPS, 401 nas rotas empresariais sem login, cabeçalhos.
12. [V] Testes reais: sete Guardiões com IA real; Tábula completa; cadastro de uma nova confeitaria (outro e-mail); isolamento (a nova conta não vê nada da Encanta Doces nem o seletor/admin); chamado de suporte e resposta.
13. [V] Primeiro backup real e restauração de prova (`scripts/backup`).
14. **Reversão:** reexecutar o fluxo com o SHA anterior aprovado; migrações são aditivas, sem rollback destrutivo; desligar o Pages/binding não afeta o Worker nem o D1.

## Tábula — motor de reunião (TAB-1, 15/12/2026)

- **Início total:** cada consulta inicia até 3 Guardiões e informa `iniciadas`; a tela repete a chamada sem
  espera até todos estarem em andamento.
- **Paralelismo:** a tela abre uma requisição `POST …/avancar?processar=1` por Guardião em andamento. O
  Worker retém cada uma até UMA tarefa terminar (reserva atômica, sem trabalho duplicado), cada requisição
  com o seu próprio orçamento de 50 consultas ao D1. A retenção evita o corte de 30 s do `waitUntil`
  (limite confirmado na documentação da Cloudflare); uma requisição HTTP não tem limite de duração enquanto
  o cliente espera. As rotas `/api/tabula/*` deixaram de disparar processamento em segundo plano.
- **Ordem das falas:** continua sendo a de conclusão; a tela nunca volta a um estado mais antigo.
- **Retomada:** ao abrir a Tábula, uma reunião `aberta` continua sozinha (falas e leituras preservadas, sem
  reabrir falhas). Limitação real: com a página fechada e o cron desligado nada processa; ao voltar, retoma.
  Para continuar com a página fechada seria preciso ligar o cron (gratuito, até 5 por conta, a cada 10 min),
  o que depende da sua autorização.
- **Síntese do Sábio:** pareceres completos (até 6.000 caracteres cada) dentro de um orçamento total de
  14.000; só o excesso é compactado, preservando início e conclusão. Antes o corte era de 285 caracteres.
- **Dados antes de perguntar:** o enunciado de cada Guardião manda consultar as ferramentas de leitura da sua
  especialidade antes de pedir informação, não pedir o que já está cadastrado e nunca inventar o que falta.
- **Estados da mesa:** Aguardando processamento, Analisando, Pronto para falar, Falando, Fala concluída,
  Falha no processamento.
- Sem migração, sem rota nova, sem alteração no banco real. Testes novos: início total e nenhuma chamada
  duplicada com 1, 3 e 7 Guardiões; síntese com pareceres completos e compactação; retomada automática e
  paralelismo na tela. Bateria completa: 179 arquivos, 2.225 testes aprovados, 1 ignorado.

## Anexos — fase 1 (ANX-1 a ANX-3, 15/12/2026)

Aprovado em 15/12/2026: PDF, TXT e CSV; 10 MB por arquivo, 20 páginas por documento, 5 anexos por envio;
sem R2; só o texto extraído vai para o D1. **O arquivo original não é guardado** (a interface avisa).

- **Servidor** (`apps/api/src/anexos/*`, `http/rotas-anexos.ts`, migração aditiva `0060_anexos.sql`):
  - `POST /api/anexos?vinculo=&id=&nome=&paginas=` (corpo cru), `GET /api/anexos`, `GET /api/anexos/:id`,
    `POST /api/anexos/:id/excluir`. Sem permissão nova: `entradas:criar` envia/exclui, `entradas:ler` consulta.
  - Vínculos: `conversa` (conversa própria numa sala permitida ao perfil), `rodada` (rodada própria,
    `aberta` e ainda sem Guardião iniciado) e `livro` (conversa própria da sala de Produção). Qualquer outro
    caso responde 404 uniforme, inclusive para outra pessoa da mesma empresa.
  - Tipo pelos **bytes** (`%PDF-` → PDF; zip/Office, imagens, executáveis e qualquer NUL ou UTF-8 inválido são
    recusados com o motivo em português). TXT e CSV são lidos no próprio Worker (sem IA); CSV vira linhas
    "coluna: valor", em trechos com a origem "linhas a–b". PDF usa `env.AI.toMarkdown()` (Workers AI), que roda
    fora do limite de 10 ms de CPU; sem a IA habilitada o PDF falha com o motivo "leitura de PDF indisponível".
  - **Leitura única:** o mesmo conteúdo (sha-256) no mesmo vínculo devolve o anexo já lido; o mesmo conteúdo
    já lido para a empresa em outro vínculo copia os trechos sem chamar o conversor (`reaproveitado`).
  - **Limites de consumo** (no servidor): 5 por reunião e 10 por conversa/importação; 30 anexos por empresa
    por dia; 10 leituras de PDF (as únicas que usam IA) por empresa por dia; teto de 60.000 caracteres
    guardados por anexo (marcado como `truncado`).
  - **Isolamento:** toda consulta filtra por `empresa_id`; um gatilho do banco impede trecho de outra empresa.
  - **Exclusão segura:** apaga os trechos, marca o anexo e registra na auditoria; o mesmo arquivo pode ser
    reenviado depois.
- **Guardiões e Tábula:** os trechos entram no prompt como bloco `DOCUMENTOS ANEXADOS` (dado, nunca
  instrução; passa pelo mesmo filtro de segredos), com o nome do arquivo e a origem; até 6.000 caracteres por
  parecer e 3.000 na síntese do Sábio. O documento é lido uma vez; cada Guardião só recebe os trechos. O
  prompt manda identificar os campos da receita, listar o que falta ou ficou ambíguo, checar duplicidade antes
  de propor e **só propor** pela Central (nenhuma ferramenta nova, nenhum escopo novo).
- **Interface:** clipe (`AnexosCampo` + `useAnexos`) na conversa do Conselho, na pauta da Tábula e em "Importar
  receita de um documento" no Livro de Encantamentos. Mostra nome, tamanho, estado (Pronto para enviar /
  Enviando / Lendo / Lido / Não foi possível ler), o resultado (trechos, páginas, reaproveitado, truncado) e o
  motivo claro da falha. Permite remover antes do envio (um anexo já lido é apagado no servidor). Se um
  documento falhar, a mensagem ou a reunião **não** é enviada. O número de páginas do PDF é contado no navegador
  (objetos `/Type /Page`); sem ele, vale a contagem do conversor.
- **Limitações reais (verificar com um PDF real):** a numeração de páginas na saída do conversor, a leitura de
  PDF escaneado (provavelmente sem texto), a fidelidade de quantidades, unidades, frações e rendimento, e se
  imagens consomem neurons. Word, Excel, imagens e fotos de receitas manuscritas ficam para outra fase.
- **Código aberto:** nenhuma biblioteca nova (leitura de TXT/CSV própria; PDF pelo serviço da Cloudflare).
- **Testes:** `apps/api/test/anexos.test.ts` (25) e `apps/web/src/anexos/anexos.test.tsx` (16).

### Acesso do Guardião ao conteúdo do anexo (ANX-SEG, decidido pelo servidor)

- `apps/api/src/anexos/classificacao.ts` classifica **cada trecho** nos escopos de leitura que já existem
  (receitas, custos, vendas, financeiro, clientes, pedidos, compras, fornecedores, estoque, campanhas, marca,
  metas), por rótulos e padrões (R$, telefone, CPF, e-mail etc.). Nenhuma permissão nova.
- O trecho só entra no prompt se **todos** os escopos exigidos estiverem em `GUARDIOES[g].leitura` **e** forem
  permitidos ao perfil de quem conversa (`escopoPermitidoAoPerfil`, a mesma interseção C1 das ferramentas).
  Exemplos: Produção recebe a receita e não os custos; Financeiro recebe finanças e vendas e não a receita;
  custos são só da proprietária mesmo para o Guardião que os lê.
- **Negação por padrão:** valor em dinheiro sem rótulo exige custos, vendas e financeiro ao mesmo tempo; trecho
  sem nenhum sinal não é entregue a ninguém (sem herança do trecho anterior); credenciais (senha, token, chave)
  exigem custos, financeiro e clientes juntos, o que nenhum Guardião lê. O Guardião recebe só a contagem dos trechos retidos, nunca o conteúdo.
- Limite conhecido: a classificação é por palavras e padrões; um documento sem rótulos reconhecíveis fica
  retido por inteiro (é o lado seguro).

### Limites gratuitos e validação no servidor

- Tamanho (10 MB), tipo pelos bytes, 5/10/10 anexos por rodada/conversa/livro, 30 anexos e 10 PDFs por empresa
  por dia, e **4.000.000 caracteres de texto por empresa** (`ARMAZENAMENTO_DE_ANEXOS_CHEIO`; volta ao excluir).
  Tudo é conferido no servidor; o navegador só antecipa a mensagem.
- Conversão de PDF: serviço do Workers AI, sem custo extra segundo a documentação; só PDFs novos o usam, e o
  reaproveitamento por hash evita ler duas vezes. D1: texto de no máximo 60.000 caracteres por anexo.
- Testes: `anexos-seguranca.test.ts` (6), `anexos-validacao.test.ts` (7), `anexos.test.ts` (25).

### Cron para os Guardiões continuarem com a página fechada (`*/2`, só vale após publicar)

- O script de publicação (`scripts/publicacao/nucleo.mjs`, `AGENDA_CRON`) passou a definir `*/2 * * * *`
  (720 execuções por dia, cerca de 0,7% das 100.000 requisições gratuitas; 1 dos 5 gatilhos por conta). O
  `wrangler.toml` do ambiente remoto também. **Nada foi publicado:** a mudança só vale na próxima publicação
  que você autorizar. Hoje o cron do ambiente publicado continua como estava (`*/10`, a confirmar em Workers →
  Triggers).
- Cada execução só processa o que já está na fila (até 10 tarefas e 20 s), dentro do mesmo limite interno de
  8.000 neurons por dia. Garantias testadas em `apps/api/test/cron-tabula.test.ts`: fila vazia não chama IA;
  cada Guardião é chamado uma vez; reunião concluída ou interrompida não é reaberta; o limite diário de
  chamadas é respeitado; uma empresa nunca recebe pareceres de outra.

## Verificação antes da publicação (15/12/2026)

1. **Filtro dos anexos:** a herança de escopo foi **removida** (ela podia liberar conteúdo sigiloso só por vir
   depois de uma receita). Trecho sem sinal reconhecível não é entregue a ninguém; trecho misto vale o mais
   restritivo; salário, folha, pix, banco, rua, senha e token foram adicionados aos sinais sigilosos. **Limite
   real:** a classificação é por palavras; um dado sigiloso sem nenhuma palavra reconhecível, no mesmo trecho de uma
   receita, ainda chegaria a quem lê receitas. Por isso: não anexe documentos que misturem receita e dados pessoais
   ou financeiros sem rótulo.
2. **Cron e respostas longas:** o Cron usava `waitUntil`, cuja janela é cortada 30 s depois que o handler
   retorna; agora o handler **aguarda** o trabalho (limite de 15 min por invocação no Cron, segundo a documentação
   da Cloudflare). Teste de regressão (`api.test.ts`) falha no código antigo e passa no novo. A chamada de IA tem
   teto de 45 s; se estourar, a reserva de neurons é mantida como uso (conservador) e a tarefa é refeita, então a
   repetição também conta no teto diário. O plano gratuito limita cada invocação a 50 consultas ao D1, o que
   limita quantos Guardiões respondem por execução (estimativa: 1 a 2), logo uma reunião com sete Guardiões e a
   página fechada leva alguns minutos de Cron (não medido).
3. **Limites gratuitos:** a reserva de neurons é atômica contra o teto GLOBAL (8.000 neurons e 150 chamadas por
   dia, todas as empresas somadas) e contra o da empresa. A conversão de PDF (`toMarkdown`) é gratuita para a
   maioria dos formatos segundo a documentação e **não entra** nesse contador; imagens (que podem consumir
   neurons) estão recusadas na fase 1. Não há teto global de texto de anexos (só 4.000.000 caracteres por
   empresa); o D1 gratuito comporta 5 GB. O consumo de IA de outros sistemas da mesma conta Cloudflare não é visível aqui.
4. **Migração 0060:** só `CREATE TABLE`, `CREATE INDEX` e `CREATE TRIGGER` (nada de `ALTER`, `DROP`, `UPDATE`
   ou `DELETE`); o verificador de migrações aditivas do script a aceita.
5. **Ponto de recuperação:** a fase B registra o marcador do Time Travel do D1 e **aborta antes de qualquer
   alteração** se não conseguir.
6. **Acesso e vínculo:** a 0060 não toca em usuários, credenciais nem empresas; a publicação mantém os segredos já
   cadastrados (`keep_bindings: secret_text`) e, com dados reais, não aplica o seed fictício.
7. **Identidade visual:** vem de `empresas.tema` (cadastro novo = `grimorium`; a Encanta Doces = `encanta`) e do
   ambiente escolhido (portal e Administração sempre Grimorium). Verificação em `VERIFICACAO_VISUAL_ENCANTA.md`.
