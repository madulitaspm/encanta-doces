# encanta-doces
Sistema de gestão empresarial inteligente da Encanta Doces, composto por sete agentes de IA, Planner empresarial, memória compartilhada e automações operacionais.

> **Estado:** Fase 02A (memória, receitas, fichas e núcleo da Central de Aprovações) implementada localmente, aguardando auditoria. Nenhum deploy. Autenticação DEV e IA **SIMULADA** apenas em ambiente local. Leia `CLAUDE.md` e `docs/PROJECT_STATUS.md`.

## Requisitos
Node.js 22+ e pnpm 10 (`corepack enable`). Nenhuma conta ou serviço pago é necessário.

## Comandos
```bash
pnpm install --frozen-lockfile
pnpm run verificar        # lint + formatação + typecheck + testes com cobertura + build
pnpm test                 # apenas testes
pnpm exec vitest run apps/api/spike   # apenas o spike do D1 (D1 local via Miniflare)
```

Execução local da API (D1 local, autenticação DEV, IA simulada):
```bash
pnpm --filter @encanta/web build
pnpm --filter @encanta/api db:migrate:local
pnpm --filter @encanta/api db:seed:local   # empresas e usuários FICTÍCIOS (seed/dev.sql)
pnpm --filter @encanta/api dev
curl http://127.0.0.1:8787/api/saude
curl -H "x-dev-usuario: dona" http://127.0.0.1:8787/api/sessao   # perfil e empresa vêm do banco
```

Testes de utilização da proprietária (local, dados **fictícios**, IA simulada, sem deploy): veja `docs/TESTES_PROPRIETARIA.md` e `node scripts/teste-proprietaria/ambiente.mjs`.

## Estrutura
- `packages/domain`: cálculos determinísticos (aritmética exata)
- `packages/guardians`: os sete guardiões
- `packages/ai`: provedor de IA substituível, simulado e controle de consumo
- `packages/schemas`: contrato de saída dos agentes
- `apps/api`: Worker (Hono), D1, fila e Cron
- `apps/web`: esqueleto do frontend
- `docs/`: requisitos, decisões (`adr/`), rastreabilidade e status
