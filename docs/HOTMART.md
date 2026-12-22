# Hotmart — jornada comercial do Grimorium

A Hotmart é a **única** plataforma de comercialização. Não há integração com a Kiwify. O planner continua
hospedado na Cloudflare (Worker + D1), no mesmo endereço permanente para todas as clientes.

Fonte oficial: https://developers.hotmart.com/docs/pt-BR/ (webhooks v2.0.0).

## O que o servidor faz
| Peça | Onde |
|---|---|
| Webhook público `POST /webhooks/hotmart` (fora de `/api/*`, **desligado por padrão**: 404) | `apps/api/src/hotmart/webhook.ts` |
| Tabelas `hotmart_eventos` e `hotmart_compras` (migração **0061, aditiva**) | `apps/api/migrations/0061_hotmart.sql` |
| Cadastro com compra comprovada (`/api/acesso/cadastro`, campo `compra`) | `apps/api/src/acesso/rotas.ts` |
| Bloqueio por assinatura inativa (`403 ASSINATURA_INATIVA`; `/api/sessao` informa `assinatura`) | `apps/api/src/http/app.ts` |
| Painel da Fundadora: aba **Comercial** (`GET /api/administracao/comercial`) | `apps/api/src/administracao/rotas.ts` |

## Segurança
- **Autenticidade:** cabeçalho `X-HOTMART-HOTTOK` comparado em tempo constante com o segredo `HOTMART_HOTTOK`
  (segredo do Worker; nunca no código nem no GitHub). Falha → 401; falhas repetidas por origem → 429.
- **Duplicados:** o `id` do evento é chave primária; reentrega responde 200 sem reaplicar.
- **Fora de ordem:** evento com `creation_date` anterior ao último aplicado à mesma compra é registrado como
  `fora_de_ordem` e ignorado.
- **Falsificados/malformados:** Hottok errado não grava nada; corpo inválido → 400; corpo > 256 KB → 413.
- **Falha interna:** o id é liberado e a resposta é 500, para a Hotmart reenviar.
- **Cadastro:** a cliente informa o **e-mail da compra** e o **código da transação** (o mesmo que a Hotmart envia
  a ela). O servidor exige compra aprovada, e-mail igual e ainda não usada; a vinculação é atômica (cada compra
  cria **uma** conta). Resposta única `404 COMPRA_NAO_VALIDADA` para não existe/outro e-mail/já usada/reembolsada.
  Só o e-mail de uma compradora **nunca** concede acesso.
- **Isolamento:** empresas sem compra vinculada (Encanta Doces, Fundadora, contas anteriores) não são afetadas.
  O bloqueio nunca apaga dados.

## Ciclo de acesso (decidido no servidor)
| Evento Hotmart | Estado | Acesso |
|---|---|---|
| `PURCHASE_APPROVED`, `PURCHASE_COMPLETE` | ativa | até a próxima cobrança (ou 35 dias) |
| `PURCHASE_DELAYED` | atrasada | mantém até o fim do período + 5 dias de carência |
| `PURCHASE_CANCELED`, `SUBSCRIPTION_CANCELLATION` | cancelada | mantém o período já pago |
| `PURCHASE_EXPIRED` | expirada | bloqueado |
| `PURCHASE_PROTEST` (contestação) | contestada | suspenso até nova aprovação |
| `PURCHASE_REFUNDED`, `PURCHASE_CHARGEBACK` | reembolsada | bloqueado |
| nova `PURCHASE_APPROVED`/`COMPLETE` | ativa | **reativação** |
| `UPDATE_SUBSCRIPTION_CHARGE_DATE` | (mantém) | atualiza o fim do período |
`SWITCH_PLAN` e demais eventos ficam registrados sem efeito.

## Segredos e chaves (cadastrar no painel da Cloudflare como **Secret**; sobrevivem aos deploys)
| Nome | Valor | Para quê |
|---|---|---|
| `HOTMART_HOTTOK` | o Hottok da sua conta Hotmart | autentica os eventos |
| `HOTMART_WEBHOOK_ATIVO` | `1` | liga o webhook (sem isso, 404) |
| `HOTMART_MODO_TESTE` | `1` durante os testes | marca tudo como TESTE no painel |
| `HOTMART_CADASTRO_OBRIGATORIO` | `1` | exige compra para criar conta |
| `HOTMART_PRODUTO_ID` | id do produto (opcional) | ignora eventos de outros produtos |

## Taxas e custos
- Cloudflare: nenhum custo novo (uma rota a mais no mesmo Worker; poucas requisições; plano gratuito).
- Hotmart: taxa por venda definida pela Hotmart para a sua conta; confirme no painel da Hotmart. Nenhum valor é
  assumido neste repositório.

## Pendências obrigatórias antes da comercialização
Segurança da classificação de informações confidenciais nos anexos; limite global de armazenamento dos anexos;
investigação das falhas intermitentes da bateria local; validação real dos sete Guardiões; validação da
continuidade das reuniões com a página fechada; teste real de conversão de PDF; validação ponta a ponta com o
envio de teste oficial da Hotmart.

## Publicação sem convite (atualização)

- A fase `convite` e o vínculo de e-mail foram **removidos** do script de publicação. O login é só e-mail + senha; o código de Fundadora serve apenas para recuperação excepcional.
- A fase D **só lê** a conta da Fundadora (designação, usuário ativo, perfil, empresa real, senha cadastrada) antes e depois do deploy e **aborta** se algo mudar, se faltar senha ou se a empresa for fictícia. Nenhum e-mail, hash ou senha é gravado ou exibido.
- `GET /api/saude` informa `versao` (12 primeiros caracteres do SHA publicado, só se `APP_COMMIT` for um SHA de 40 hex). A fumaça da fase D compara com o commit autorizado e reprova se divergir ou faltar. A fumaça também confere que `/webhooks/hotmart` é rota própria (404 desligada, 405 ligada), nunca a página do site.
- Fase D continua de uso único (`run_attempt == 1`): **não use Re-run**; nova tentativa = novo commit de disparo.
