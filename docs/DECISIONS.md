# Decisões
- Sete guardiões, sem oitavo agente; responsabilidades adicionais incorporadas.
- Entrada única, memória compartilhada, automações e supervisão pelo Planner.
- Dois ambientes visuais na mesma aplicação.
- GitHub privado; Cloudflare D1 em substituição ao Supabase; Workers/R2 e automações Cloudflare propostos.
- Controle de prazos, vencimentos e validade incluído no escopo.
- Claude Code desenvolve; ChatGPT revisa sob solicitação; proprietária aprova. Não iniciar programação antes da análise e aprovação.
Pendências: autenticação, modelo/API, esquema definitivo, custos de infraestrutura, detalhes de integrações e critérios técnicos finais. Registrar novas decisões com data, motivo e aprovação.

## Registro de decisões — Fase 01 (2026-11-26)
- **Auditoria 002, B1 (aprovada pela proprietária):** a V1 inclui compras, ingredientes, embalagens, estoque básico, produção realizada, lotes, validade, vendas com baixa por venda e alertas de vencimento. Isso altera o roadmap de p.30, por decisão explícita.
- **B2 (aprovada):** spike do D1 apenas local. D1 remoto de staging exige solicitação separada.
- **B3 (aprovada):** arquitetura mínima com Worker único, Hono, D1, Cron, React/Vite e pnpm. Queues, Workflows e R2 só com necessidade comprovada (ADR 0001).
- **B4 (aprovada):** instalação de dependências open source e commits na branch de desenvolvimento.
- **Técnicas, propostas para auditoria:** ADR 0002 (guardas de lote), ADR 0003 (identidade de ocorrências), ADR 0004 (domínios de alerta), ADR 0005 (IA simulada e consumo).
- **Parâmetros PROVISÓRIOS, a confirmar pela proprietária:**
  - política de arredondamento (`POLITICA_PROVISORIA`: meio para cima; preço mínimo para cima);
  - antecedências de alerta (validade 2 dias, financeiro 7, compromissos 2);
  - oferta no dia da validade (padrão: **não**);
  - orçamento de IA (padrão 0).
- **Ainda pendentes:** autenticação de produção, fornecedor de IA, política de custo (Q7), reconhecimento do faturamento (Q9), estados de aprovação (Q10), D1 remoto.

## Central de Aprovações — Q10 (2026-11-26)
A proprietária aprovou explicitamente os três níveis de autonomia, a Central única acessível pelo Planner e Conselho (Q11), a separação entre estados de decisão e execução (Q10), agrupamento por origem, aprendizado permanente por correções aprovadas e aprovação em lote com validação de dependências. Consultar APPROVAL_CENTER.md. Q10 está resolvida; os detalhes técnicos de transição devem ser validados na proposta 02A. A aprovação não autoriza integração externa, IA real, recursos remotos, gastos ou início de programação da Fase 02. Q7/Q9 e demais parâmetros pendentes não foram decididos.

## Auditoria 005 — decisões aprovadas (2026-11-26)
A proprietária aprovou: (1) recálculo automático de fichas derivadas após alterações aprovadas; primeira ficha acompanha a aprovação da receita, sem alterar preço automaticamente; (2) alteração de preço exige aprovação individual explícita, proibida em lote genérico; (3) sem expiração padrão por idade, com revalidação de versões, dependências e bloqueios antes da execução; prazo específico justificado continua possível; (4) nova branch a partir da main atualizada, sem reset/force-push da branch anterior. As decisões prevalecem sobre propostas divergentes do plano do Claude. Q7/Q9 continuam pendentes. Preparada autorização restrita à implementação 02A, conforme AUDIT.md e PHASE_02_PLAN.md; não abrange merge, deploy ou IA real.
