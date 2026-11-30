# Roadmap
Fase 00: documentação, análise integral pelo Claude, arquitetura e critérios de aceite auditados.
V1 Fundação: D1, entrada multimodal, memória, receitas, calculadora, vendas, financeiro, aprovações e dashboard. Incluir fluxo integrado mínimo e alertas essenciais de vencimento.
V2 Operação: estoque/lotes, produção, clientes/fornecedores, conteúdo, integração ampliada dos sete guardiões, alertas e tarefas automáticas.
V3 Expansão: redes sociais, WhatsApp, previsão de demanda, sugestões de compras, relatórios estratégicos e automações comerciais.
Aceite por etapa: requisitos rastreáveis, testes com dados fictícios, evidências de persistência, duplicidade, permissões, falhas/reprocessamento, migrações, recuperação e ausência de regressão. Nenhum deploy produtivo sem autorização.

## Revisão aprovada na Auditoria 002 (B1) — 2026-11-26
V1 Fundação (ampliada): D1, entrada multimodal, memória, receitas, calculadora, **compras, ingredientes, embalagens, estoque básico, produção realizada, lotes, validade, vendas com baixa por venda**, financeiro, aprovações, dashboard e **alertas de vencimento em três domínios**. Ficam na V2: plano de produção de trás para frente, reservas avançadas, fornecedores completos, clientes/fidelização, conteúdo e campanhas.

Fases técnicas da V1:
- **Fase 01:** fundação determinística, spike D1, guardiões, IA simulada, autorização. *Entregue para auditoria.*
- **Fase 02:** esquema de negócio e serviços dos fluxos V1, mais a API da Central de Aprovações.
- **Fase 03:** interface (Planner, Conselho, Central única) com os ativos originais e evidências de acessibilidade.
- **Fase 04:** entrada de texto com IA simulada; depois IA real, só com autorização.
- **Fase 05:** multimodal (R2) e aceite da V1 com dados reais validados pela proprietária.

## Planejamento incremental da Fase 02 (2026-11-26)
Subdivisão proposta em PHASE_02_PLAN.md: 02A memória/receitas/núcleo da aprovação, 02B compras/estoque/produção/validade, 02C pedidos/vendas/financeiro/prazos. Preserva toda V1 ampliada e as Fases 03–05 já definidas. Fase 01 integrada à main. Q10 aprovada. Cada recorte exige revisão técnica, autorização, branch, testes, auditoria e merge autorizado. A subdivisão não autoriza implementação automaticamente.

**Nota (2026-11-30):** a "Fase 03F" citada no relatório da 03E **não está definida** nestes documentos; fica adiada para depois da primeira versão funcional e nada dela foi implementado. A estabilização e o ambiente de testes da proprietária estão em `docs/ESTABILIZACAO.md` e `docs/TESTES_PROPRIETARIA.md`.
