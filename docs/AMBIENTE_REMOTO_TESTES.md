# Ambiente remoto de testes da proprietária — roteiro de publicação (autenticação por passkey)

> **Estado (01/12/2026): PREPARADO E TESTADO LOCALMENTE; NADA PUBLICADO E NENHUMA AÇÃO REMOTA EXECUTADA.** Decisão **D1: sem cartão** → o **Cloudflare Access/Zero Trust NÃO é usado** (código preservado e desativado). A autenticação é **passkey + sessão própria em D1** (`docs/AUTENTICACAO_REMOTA.md`). Este roteiro substitui o anterior; cada fase exige **autorização específica**.

## 1. Em uma página
- **Para a proprietária (tablet, sem terminal):** (1) criar **um token** no painel com **4 permissões** marcadas numa lista e colá-lo no formulário seguro; (2) **abrir o link de convite** no tablet e tocar em "Criar chave de acesso"; (3) **adicionar o celular** pela própria tela. Todo o resto o **Claude Code** faz, uma fase por vez, depois do "pode fazer".
- **Custo: R$ 0,00** — Workers Free, D1 Free, Workers AI na franquia gratuita (limite interno 8.000 neurons/dia). **Sem Zero Trust, sem cartão.**
- **Dados:** somente fictícios (empresa de teste `ficticia = 1`).

## 2. Token de publicação (a proprietária cria; o Claude nunca vê o valor)
Painel Cloudflare → **Gerenciar conta → Tokens de API → Criar token → Token personalizado** (os nomes dos menus podem variar; as **permissões** são as da documentação oficial). Escopo: **só esta conta**; **validade: 7 dias**.
| Permissão | Para quê |
|---|---|
| Conta → **Workers Scripts → Editar** | publicar/retirar o Worker `encanta-doces-teste` |
| Conta → **D1 → Editar** | backup, migrações (0001–0017), seed, convites/revogações do operador, leitura do consumo |
| Conta → **Workers AI → Ler + Editar** | a IA (já existe no token atual) |
| Conta → **Account Settings → Ler** | ler o subdomínio `workers.dev` |
**Não** inclui Access/Zero Trust, analytics, DNS, zonas, e-mail, R2, KV nem outros projetos. Colar **só o texto** do token no formulário seguro.

## 3. Fases (nenhuma executada)
| Fase | Quem | O que acontece | Autorização | Verificação | Reversão |
|---|---|---|---|---|---|
| **1** | Proprietária | Criar o **token** (§2) e colá-lo no formulário | — | o Claude confirma que o token é válido (sem ver o valor) | revogar o token |
| **2** | Claude | **Somente leitura**: confirma o subdomínio `workers.dev`, o D1 `encanta-doces-test` (ID `05c31b44-c748-426e-a47a-3d6591482aaa`) e que o nome `encanta-doces-teste` está livre | — (leitura) | relatório do que existe | — |
| **3** | Claude | **Backup do D1** (exportação) → **migrações 0001–0017** (aditivas) → **seed fictício** (`apps/api/seed/remoto-teste.sql`) | **B** | contagem das tabelas; empresa `ficticia = 1`; 4 usuários de teste | *Time Travel* do D1 (até 7 dias) |
| **4** | Claude | Define variáveis: `ACESSO_ORIGEM` (= `https://encanta-doces-teste.<subdomínio>.workers.dev`) e coloca o ID real do D1 no ambiente | **C** | configuração válida (a API recusa tudo com 503 se faltar) | remover as variáveis (fecha tudo) |
| **5** | Claude | **Deploy** do Worker `encanta-doces-teste` (front de produção, sem seletor de perfil; URLs de pré-visualização desligadas; cabeçalhos de segurança/CSP) | **D** | `/api/saude` = "SESSAO (TESTES)"; sem sessão **todas** as rotas de dados → 401 | `wrangler delete` |
| **6** | Claude | **Convite do operador** para o tablet (§4 de `AUTENTICACAO_REMOTA.md`): grava só o **hash** no D1 e envia o **link** à proprietária | **C** (usuário e perfil) | convite aberto, vale 15 min, uso único | revogar o convite (SQL) |
| **7** | Proprietária | Abre o link **no tablet** → nome do aparelho → **"Criar chave de acesso"** → digital/PIN | — | aparece "Minha empresa" | remover o aparelho / revogar tudo |
| **8** | Proprietária | **Minha sessão → Aparelhos e acesso → "Adicionar outro aparelho"** → copia o link → abre **no celular** → cria a chave (**dois aparelhos**, D8) | — | a lista mostra os dois | remover aparelho |
| **9** | Claude | **Valida a IA e mede** (consumo de neurons, consultas ao D1 por invocação, CPU, erros) lendo o D1 | **E** | tabela de resultados | desligar a IA (§5) |
| **10** | Proprietária | Usa o roteiro `docs/TESTES_PROPRIETARIA.md` por até 7 dias | — | — | — |
| **11** | Claude | **Desativação** (§5) ao fim | — | endereço fora do ar | — |

## 4. Limites gratuitos e monitoramento
| Recurso (gratuito) | Limite | Situação |
|---|---|---|
| Workers AI | 10.000 neurons/dia (reinicia 00:00 UTC); acima disso as operações **falham** | limite interno 8.000/dia (global, UTC) + bloqueio se não verificável; a franquia da conta é compartilhada e **não é legível pelo token** — conferir no painel antes dos testes |
| Workers | 100.000 req/dia; **10 ms de CPU**/requisição; 50 subrequisições | **CPU só medida após o deploy** (fase 9) |
| D1 | 5 mi leituras e 100 mil gravações/dia; 5 GB; **50 consultas por invocação** | contador por invocação + `LIMITE_CONSULTAS_D1=45`; autenticar uma requisição = 1 consulta; entrada ≈ 9–12 |
**Acompanhamento:** o Claude lê `agente_consumo_global`, `agente_respostas`/`agente_chamadas`, `sessoes_web` e `auditoria` (eventos de acesso) no D1 e relata na fase 9 e a cada dia do teste.

## 5. Desativação (reversível, sem apagar dados)
1. **Ninguém entra:** revogar tudo (SQL do operador) **ou** remover `ACESSO_ORIGEM` (a API passa a responder 503) — efeito imediato.
2. **Só a IA:** remover o binding `AI` ou `AI_PROVIDER` → Guardiões indisponíveis, sem gasto.
3. **Retirar do ar:** `wrangler delete` do Worker (autorização) — o D1 permanece (exportar antes, se quiser).
4. **Limpar dados:** apagar as tabelas ou recriar o D1 de testes (autorização). *Time Travel* restaura até 7 dias.
5. **Encerrar acesso:** revogar o token de API de 7 dias no painel (Tokens de API → revogar).

## 6. Riscos
| Risco | Mitigação |
|---|---|
| Endereço `workers.dev` conhecido | só o *shell* do front é público (sem dados); **toda** rota de dados exige sessão (401); passkey vinculada à origem; limitador; sem URLs de pré-visualização |
| Roubo do aparelho | bloqueio de tela + biometria/PIN obrigatórios (UV); revogação imediata |
| Perda dos dois aparelhos | recuperação só pelo operador, com convite novo (`AUTENTICACAO_REMOTA.md` §5) |
| 50 consultas ao D1 por invocação | contador + fechamento do turno + fila que para a tempo |
| CPU de 10 ms | medir na fase 9; otimizar; sem plano pago sem autorização |
| Cota de IA da conta usada por outros projetos | limite interno + checagem no painel; falha com mensagem honesta (sem cobrança) |
| Dado real digitado por engano | faixa "Ambiente de testes · dados fictícios", empresa `ficticia = 1`, roteiro claro |

## 7. Autorizações a conceder (nenhuma concedida)
**B** migrações (0017 inclusive) e seed remotos · **C** variáveis, e-mails/usuários e convites · **D** deploy · **E** uso da IA no remoto · (opcional) host de rede da sessão; *Account Analytics → Ler*. **Zero Trust, Access e forma de pagamento não são necessários.**

## 8. Script de publicação (`scripts/publicacao/`)
Publica **somente** o Worker `encanta-doces-teste` e usa **somente** o D1 `encanta-doces-test`, na conta acordada, por API REST (o token é injetado pelo ambiente; o script nunca o lê nem o imprime).
```bash
NODE_USE_ENV_PROXY=1 node scripts/publicacao/publicar.mjs <fase> --conta=217e9660ddf1641ce5d3c495ac9b0ecf --worker=encanta-doces-teste --d1-id=05c31b44-c748-426e-a47a-3d6591482aaa [--executar --autorizacao=<código>]
```
| Fase | Efeito remoto | Código de autorização | Pré-requisito |
|---|---|---|---|
| `verificar` | **somente leitura**: token, conta, D1 (ID e nome), subdomínio, Worker | `AUTORIZADO-LEITURA` | — |
| `B` | ponto de restauração (Time Travel) → migrações 0001–0017 pendentes (uma instrução por vez) → seed fictício; confere empresa `ficticia=1` | `AUTORIZADO-B` | `verificar` |
| `C` | leitura do subdomínio e cálculo da origem/variáveis (arquivo local; nada gravado na nuvem) | `AUTORIZADO-C` | `B` |
| `D` | envia o Worker (API + front embutido), habilita `workers.dev` **sem pré-visualização**, agenda o cron, verifica `/api/saude` e 401 sem sessão | `AUTORIZADO-D` | `C` |
| `convite` | grava no D1 só o **hash** do convite e mostra o link (uso único, 15 min) | `AUTORIZADO-C-CONVITE` | `D` |
| `E` | **sonda** da IA (1 chamada mínima); recusada antes de 03/12 00:00 UTC; interrompe se a franquia estiver esgotada | `AUTORIZADO-E` | `D` |
| `desativar` | desliga `workers.dev` e o cron (nada é apagado) | `AUTORIZADO-DESATIVAR` | — |

**Salvaguardas:** sem `--executar` é só simulação (nenhuma chamada de rede); o alvo declarado precisa ser idêntico ao acordado; a API só é consultada por uma lista fechada de operações (nenhuma listagem de outros Workers, bancos ou zonas); a identidade (conta, ID e nome do D1) é confirmada **antes** de cada fase e qualquer divergência aborta; o banco precisa estar vazio ou com o controle de migrações; empresas que não sejam a de teste fictícia abortam; o limite de neurons só pode ser **reduzido** (`--limite-neurons`); o log (`.publicacao/log.txt`, fora do Git) redige tokens e nunca contém o link do convite. Testes: `scripts/publicacao/publicar.test.mjs` (API Cloudflare simulada).
