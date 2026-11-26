# ADR 0001 — Infraestrutura mínima da V1

- **Data:** 2026-11-26 · **Status:** aprovada (Auditoria 002, B3)
- **Contexto:** a Auditoria 001 pediu simplificar a infraestrutura inicial, mantendo a arquitetura modular e todos os requisitos aprovados, e usar Queues/Workflows só com necessidade comprovada.
- **Decisão:** um único Worker (Hono) servindo a API e os arquivos estáticos do frontend (React/Vite), um D1 por ambiente e Cron Trigger. A ordem de execução usa uma fila persistente no D1 (`tarefas`), com lease, retentativas com backoff e chaves idempotentes por efeito (`execucoes_efeitos`). Requisições HTTP apenas enfileiram (202). O Cron processa em lotes limitados por quantidade (10) e tempo (20 s).
- **Adiados:** Queues, Workflows, R2, API de IA real, Cloudflare Access, domínio próprio e deploy.
- **Critério para reabrir:** medições registradas em nova ADR, por exemplo: tarefas pendentes acumulando entre ciclos do Cron, latência inaceitável para a proprietária, limites de CPU/tempo do Worker atingidos, ou necessidade de arquivos binários (R2).
- **Consequências:** custo zero no plano gratuito; o código continua separado em `domain`, `db`, `engine`, `guardians`, `ai` e `http`, de modo que trocar a fila D1 por Queues afeta apenas `engine/`.
- **Evidência:** `apps/api/spike/d1-spike.test.ts` (S-06, S-11, S-12), `apps/api/test/api.test.ts` (enfileiramento e Cron) e smoke test em `wrangler dev --env local`.
