# Estado do projeto
Fase 00 — fundação documental. Repositório privado criado e acesso verificado. Estes arquivos são uma consolidação inicial das decisões da conversa, não transcrição integral do Documento Mestre de 67 páginas. PDF compactado presente em docs/Documento_Mestre_Encanta_Doces_compressed.pdf; integridade visual e equivalência ao original ainda pendentes. O PDF original anexado no chat tem 67 páginas. Documento Mestre estruturado em docs/documento_mestre.json e schema em docs/documento_mestre.schema.json, ambos enviados e conferidos por leitura após gravação. Ainda é necessário reconciliar os requisitos antes de desenvolver. Nenhuma aplicação, banco, agente ou automação implantados. Próxima etapa: análise do Claude Code em modo planejamento, seguida de auditoria e aprovação humana.

Identidade visual: BRAND_GUIDELINES.md, VISUAL_IDENTITY.json e DESIGN_SYSTEM.md adicionados e conferidos. Paleta comercial documentada conforme prancha enviada. Ativos binários, hierarquia definitiva de logos, tipografia e protótipos ainda pendentes. Nenhuma interface implementada.

## Fase 01 — fundação determinística (2026-11-26) — aguardando auditoria
Branch `claude/brave-dirac-0h6yka`. Sem merge na main, sem deploy, sem recursos remotos, sem serviços pagos, sem API de IA real.

**Entregue:**
- monorepo e CI;
- spike do D1 **local** (rollback, guarda de versão e de existência, concorrência, idempotência, fila com lease e retomada);
- domínio determinístico (custos, preço, rendimento, estoque, lotes, validade, prazos em três domínios, ocorrências);
- configuração dos sete guardiões com regras literais;
- IA simulada e controle de consumo;
- autorização e validação de ambiente fail-closed;
- documentação e rastreabilidade (docs/RASTREABILIDADE.md, docs/adr/).

**Equivalência PDF × JSON:** textual verificada nas 67 páginas; visual **pendente** (ver AUDIT.md).

**Limitações conhecidas:**
- D1 validado só localmente (workerd via Miniflare e `wrangler dev`); o comportamento remoto não foi testado.
- Autenticação de produção inexistente: fora de development/test a API responde 503.
- Parâmetros provisórios (arredondamento, antecedências, oferta no dia da validade) aguardam a proprietária.
- Nenhuma interface de negócio, nenhuma tabela de negócio, nenhum fluxo completo (Fase 02+).
- Backup e restauração (T-15) não testados.
- CI no GitHub Actions: a 1ª execução (commit `39ebbf1`) falhou por lockfile desatualizado; corrigido na Auditoria 003. O resultado no GitHub precisa ser conferido após o push.
- Ativos visuais originais ainda não estão no repositório; a proprietária possui os arquivos.
