# Arquitetura proposta
Frontend React/TypeScript/Vite; backend Cloudflare Workers/Hono; D1 exclusivo da Encanta; R2 para arquivos privados; Queues/Workflows para tarefas e Cron Triggers para vencimentos conforme necessidade. GitHub privado; Claude Code desenvolve; API de IA em runtime (fornecedor/modelo a validar). Autenticação, autorização no servidor, segredos em bindings, ambientes separados, migrações versionadas, backups e teste de restauração.
Fluxo: entrada única texto/foto/áudio/documento -> armazenamento de origem -> extração estruturada -> orquestrador por eventos -> ferramentas determinísticas -> proposta de aprovação -> validação de versão e permissão -> gravação transacional -> eventos derivados -> Planner e auditoria.
D1: usuários, permissões, conhecimento, receitas e versões, ingredientes, custos históricos, produtos, fornecedores, compras e itens, estoque e movimentos, lotes, clientes, pedidos e itens, vendas, pagamentos, transações, contas a pagar, calendário de conteúdo, campanhas, metas, tarefas, aprovações, notificações, jobs, eventos e logs. Esquema preliminar; validar chaves, índices, integridade referencial, idempotência, concorrência e unidades antes de implementar.
Não criar sete servidores; motor compartilhado com configuração e ferramentas restritas por guardião. Processamento periódico não requer IA quando regras determinísticas bastam. Sem implantação nesta fase.

## Revisão aprovada — Auditoria 002 (B3), 2026-11-26
Infraestrutura mínima da V1 (ADR 0001): **um Worker** (Hono) servindo API e frontend estático, **D1** e **Cron Trigger**. A fila de tarefas fica no D1, com lease, retentativas e efeitos idempotentes; HTTP apenas enfileira. Queues, Workflows e R2 ficam adiados até necessidade comprovada.

Módulos:
- `packages/domain`: cálculos puros e exatos;
- `packages/guardians`: sete configurações;
- `packages/ai`: provedor substituível, simulado e controle de consumo;
- `packages/schemas`: contrato de p.28;
- `apps/api`: `db` (lotes com guarda — ADR 0002), `engine` (fila), `auth` (RBAC), `http`;
- `apps/web`: esqueleto.

O esquema de negócio continua em rascunho: docs/D1_SCHEMA_V1_RASCUNHO.md.

## Nota 03/12/2026 — reembolsos
`reembolsos_pedido` (0028, imutável) liga cada reembolso ao pedido; a guarda `reembolso_dentro_do_excedente` roda no lote atômico de aprovação, impedindo reembolso duplicado ou acima do excedente.
