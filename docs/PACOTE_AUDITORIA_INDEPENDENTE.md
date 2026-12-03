# Pacote para a auditoria independente (revisão pelo ChatGPT)

> Preparado em 03/12/2026. **Nenhum controle está marcado como auditado.** Este pacote reúne o que a revisão precisa; a decisão é do auditor e da proprietária.

## 1. Referência exata
- Repositório: `madulitaspm/encanta-doces` · branch: **`claude/conclusao-integral`** (sem merge na `main`).
- **Commit de código a auditar: `c90d5af`** (todo o código desta etapa). Commits seguintes só podem alterar documentação; confira com `git diff --stat c90d5af HEAD -- apps packages scripts .github` (deve ficar vazio, exceto o que for declarado no registro abaixo).
- Registro de commits seguintes ao de referência: ver `git log c90d5af..HEAD --oneline`.

## 2. Como reproduzir os testes (do zero)
```bash
git clone https://github.com/madulitaspm/encanta-doces.git && cd encanta-doces
git checkout claude/conclusao-integral
corepack enable && pnpm install --frozen-lockfile
pnpm lint && pnpm format:check && pnpm typecheck
npx vitest run apps/web                       # interface (≈ 30 s)
npx vitest run apps/api packages scripts      # servidor, pacotes e script de publicação (≈ 10 min; Miniflare + D1 local)
```
Rodar `vitest` **sempre da raiz** (dentro de `apps/web` o ambiente de teste não carrega). Nenhum teste usa rede real, IA real nem dados reais. A bateria com IA real **não** faz parte de `pnpm test` (ver §9).
Resultado de referência (esta etapa): ver `docs/CRONOGRAMA_CONCLUSAO_ENCANTA_DOCES.md` (última atualização) e a seção "Resultado" ao final deste arquivo.

## 3. Requisitos e rastreabilidade
- Matriz atualizada: `docs/MATRIZ_CONCLUSAO.md` (itens, estado, bloqueios) e `docs/CRONOGRAMA_CONCLUSAO_ENCANTA_DOCES.md`.
- Documento Mestre e requisitos: `docs/documento_mestre.json` (+ schema), `docs/RASTREABILIDADE.md`, `docs/REQUIREMENTS.md`.
- Decisões: `docs/DECISIONS.md` · Auditorias anteriores: `docs/AUDIT.md`.

## 4. Inventário de rotas e permissões
- `docs/INVENTARIO_ROTAS_E_PERMISSOES.md` — **gerado do código** e conferido por teste (`apps/api/test/inventario-doc.test.ts`): se uma rota mudar e o documento não for atualizado, a suíte reprova.
- Regra de negação por padrão: `apps/api/test/auditoria-003.test.ts` enumera as rotas reais e reprova rota sem classificação.
- Permissões por perfil: `apps/api/src/auth/rbac.ts`; escopos dos Guardiões: `apps/api/src/protecao/escopos.ts` e `packages/guardians`.

## 5. Evidências dos controles C1–C11
Tabela de situação por controle (implementado × testado × pendente): **`docs/ESTABILIZACAO.md` §3**. Onde estão os testes:
| Controle | Testes (em `apps/api/test/`) |
|---|---|
| C1 interseção guardião × perfil | `estabilizacao-c1.test.ts`, `agentes-matriz.test.ts` |
| C2/C3 campos protegidos, projeção, inventário | `auditoria-003.test.ts`, `auditoria-017.test.ts` |
| C5 conversas por autoria, 404 uniforme | `estabilizacao-conversas.test.ts` |
| C6/C7 trilha de leitura e entradas de terceiros | `controles-03e.test.ts` (**só ambiente de teste; portão de leitura de terceiros FECHADO**) |
| C9 front-end | `apps/web/src/testes/estatico.test.ts` `apps/web/src/acesso/acesso.test.tsx`, `paginas/conselho/conselho03e.test.tsx` (módulo: `apps/web/src/seguranca.ts`) |
| C10 | **bloqueado por decisão** (sem implementação) |
| C11 Atendimento/Marketing sem salas | `estabilizacao-conversas.test.ts` |
**Pacote C8/V1–V5:** o arquivo `REPRODUZIR-C8.md` citado em `ESTABILIZACAO.md` **não está no repositório**; a reprodução (V5) pode ser feita pelos comandos da §2. Ressalva honesta para o auditor.

## 6. Exceção `ficha_tecnica` e custo médio do estoque (item obrigatório)
- Única entrada de `EXCECOES_DE_OPERACAO` (`apps/api/src/protecao/escopos.ts`): perfil **Produção**, guardião **Alquimista do Lucro** (`precificacao`), operação `ficha_tecnica`, escopo `custos`.
- Q7 acrescentou **uma** leitura interna dentro da mesma operação (`custoMedioDoEstoque`). Nenhum perfil/guardião novo recebeu acesso; o resultado para o perfil restrito é **projetado na saída** (sem margens, lucro, custos médios nem valores financeiros). `financeiro:ler` e os escopos de custos/metas seguem só da proprietária.
- Segunda exceção (`resolver_produto`) **não foi criada** (decisão pendente com a proprietária). Detalhes: `docs/AUDITORIA_INDEPENDENTE_ITENS_OBRIGATORIOS.md`.

## 7. Proteções da Tábula coletiva
Código: `apps/api/src/http/rotas-tabula.ts`, migração `0021_tabula_rodadas.sql`; testes: `apps/api/test/conteudo-metas.test.ts` ("Tábula").
- A rodada pertence a quem a abriu; **terceiros recebem 404 uniforme** (mesmo da mesma empresa).
- A fala **copia a resposta que o próprio servidor guardou** (`agente_respostas`), nunca texto vindo do cliente; falas são **imutáveis** (gatilho no banco).
- **Participantes**: 2 a 7, sem repetição; Produção só abre rodada com a **própria sala**; Atendimento/Marketing (sem Conselho) recebem 403.
- Cada Guardião só enxerga o que o seu perfil já pode ver; não há canal de compartilhamento entre salas fora de `consultar_guardiao` (que respeita escopos e limite de encadeamento).

## 8. Isolamento da memória
- Notas persistentes: tabela `agente_memorias` (por **empresa + pessoa + Guardião**); recuperação filtra por `usuario_id` e `guardiao` (`apps/api/src/agentes/manipulador.ts`). Teste: `agentes-ia.test.ts` ("outra pessoa — também proprietária — NÃO herda a memória").
- Gestão pela interface: `GET /api/minha-memoria` e `POST /api/minha-memoria/:id/esquecer` só tocam notas **da própria pessoa** (outra = 404 e a nota permanece); teste em `conteudo-metas.test.ts`.
- Memória compartilhada de negócio (insumos, receitas) é dado da empresa, não nota de conversa, e segue as permissões de leitura.

## 9. Segurança da autenticação
`docs/AUTENTICACAO_REMOTA.md` (requisito → implementação → prova), `apps/api/test/acesso-passkey.test.ts`, `acesso-remoto.test.ts`, E2E em `scripts/acesso/e2e-chromium.mjs` (Chromium com autenticador virtual; capturas em `evidencias-acesso/`). Pontos: WebAuthn com `@simplewebauthn` (sem criptografia própria), convite de uso único (só hash), sessão `HttpOnly`/`SameSite=Strict`, CSRF por `Origin`, limitador, passkey recente para ações sensíveis, Access legado desativado.
Nova etapa: o token da Cloudflare para publicação é **segredo do GitHub** com formato validado e nunca registrado em log (`scripts/publicacao/`, ver `docs/INFRAESTRUTURA_AMBIENTE_PRIVADO.md`).

## 10. IA real e pesquisa externa
- IA real: **suspensa nesta etapa** (sem credencial utilizável e sem como comprovar a cota do dia). Resultados anteriores (IA 002–004, dados fictícios): `RELATORIO-INTEGRACAO-IA-00{2,3,4}.md`, `docs/IA_GUARDIOES.md`, `evidencias-ia-real/`. A bateria ampliada (Tábula, recuperação de falha, repetição seletiva) está pronta em `apps/api/ia-real/` e no workflow manual `validacao-ia-real`.
- Tavily: implementado, **desligado**, testado só com simulação (`docs/PESQUISA_EXTERNA_TAVILY.md` §5). Nenhuma conta criada, nenhuma chamada externa.

## 11. Situação de PUB-1 e PAINEL-1
| Item | Situação | Evidência | O que falta |
|---|---|---|---|
| **PUB-1** script de publicação | **Código pronto e testado** (API Cloudflare simulada; fases verificar/B/C/D/convite/E/desativar; agora com token por segredo e validação de formato) | `scripts/publicacao/` (29 testes), `.github/workflows/ambiente-teste.yml` | **Execução remota**: exige token e autorização por fase (nada executado) |
| **PAINEL-1** painel principal | **Implementado nesta branch** (resumo, operação, financeiro, agenda, demonstrativos, busca, notificações, menu) | `apps/web/src/paginas/minha-empresa/` (28 testes do painel) | Validação visual final com os materiais definitivos da identidade |

## 12. Fora do escopo desta auditoria (bloqueado por decisão)
Dados reais, C10, leitura de terceiros em uso real, deploy, migrações remotas, IA real em produção, Tavily ativo, merge na `main`.

## Resultado dos testes desta etapa
- API, pacotes e script de publicação: **833 passaram, 1 pulado (IA real) e 1 falhou** na primeira rodada completa. A falha era intermitente e **não era falha de proteção**: o número sentinela "4242" aparecia por acaso dentro de um UUID aleatório (`estabilizacao-a018-01.test.ts`). O teste foi corrigido (ignora UUIDs ao procurar o sentinela) e reexecutado: **33/33 passam** nesse arquivo. A suíte completa não foi repetida inteira depois da correção.
- Interface (web): 672 testes passaram na última rodada completa (anterior a esta etapa; esta etapa não alterou a interface).
- Typecheck, eslint e prettier limpos.
- Último commit de código: `c90d5af` (a referência da §1 foi atualizada para ele).
