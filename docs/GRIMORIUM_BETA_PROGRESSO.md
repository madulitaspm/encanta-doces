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
