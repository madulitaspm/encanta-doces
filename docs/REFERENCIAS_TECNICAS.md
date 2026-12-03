# Referências técnicas externas — análise e decisões (03/12/2026)

Origem: pesquisa assistida (Gemini) + leitura das páginas públicas dos cinco repositórios prioritários, feita nesta sessão. **Nenhum código foi copiado nem dependência adicionada.** Os repositórios serviram para comparar padrões. Datas de último commit não estavam visíveis nas páginas (não verificadas).

## 1. O que cada repositório realmente é (verificado nas páginas)
| Repositório | Licença | Maturidade | Observação verificada |
|---|---|---|---|
| clawnify/OpenKitchen | MIT | 8 estrelas, 15 commits | React + Hono + D1. Custo recursivo de receitas e histórico de preços por fornecedor (README). **Não há lote/FEFO/validade** na descrição nem na árvore lida. A matemática é determinística; o agente só julga. |
| Rahil312/Food-Manufacturing-Inventory-Management-System | MIT (declarada) | 0 estrelas, 11 commits | MySQL + CLI Python. Lote de insumo com validade; consumo por lote de produto; rastreio reverso de recolhimento por lote/ingrediente. **O README diz FEFO, mas o SQL lido não escolhe lote por FEFO** (só a view de “quase vencidos” ordena por validade). |
| NVIDIA-NeMo/Guardrails | Apache-2.0 | 7,6 mil estrelas | Biblioteca Python. Validação **local, sem LLM extra**, de chamadas de ferramenta: ferramenta precisa estar na lista declarada, argumentos validam contra JSON Schema, regras por ferramenta (CEL/regex, ex.: reembolso > 500 bloqueado). |
| tigerless-labs/agent-memory | MIT | 4,1 mil estrelas | Python. Memória em Markdown como fonte da verdade + índice reconstruível; validade temporal (`valid_from`/`invalid_at`); consolidação “sleep” que só propõe apagar. **Isolamento por diretório (store), não por usuário** dentro do mesmo store. Leitura parcial. |
| BennyWaitWhat/Cloudflare-Free | MIT declarada, **sem arquivo LICENSE na raiz** | 0 estrelas, 7 commits | Hono + React + D1 + `@simplewebauthn`. Esquema `users`/`credentials` sem senha; sessão por cookie assinado (HMAC). Tabela de desafios não encontrada. |

Conclusão de confiança: só o NeMo Guardrails e o agent-memory têm adoção relevante. Os demais são projetos pequenos: úteis como ideia, não como base.

## 2. Comparação com o que já existe (prioridades pedidas)
| # | Tema | Já existe no sistema | Veredito |
|---|---|---|---|
| 1 | Lotes, FEFO, rastreabilidade | Lotes com validade confirmada/“a confirmar”, estados, ordenação por validade, movimentos imutáveis por lote, reservas, `consumos_de_origem`/`consumido_em` no detalhe do lote | Mais completo que as referências. **Lacuna encontrada:** rastreio de ponta a ponta (insumo → produção → lote de produto → entrega). **Implementada** nesta rodada (`GET /api/estoque/lotes/:id/rastreio`). |
| 2 | Custo médio e histórico de preços | `precos_insumo` (histórico por compra), custo médio ponderado, reposição e custos históricos (Q7) | Já aproveitado. Nada a copiar. Ideia futura: alerta de “deriva” de custo (preço atual × média). |
| 3 | Cálculo determinístico × IA | Princípio central do sistema (domínio em `packages/domain`, números conferidos pelo servidor) | Já aproveitado; as referências confirmam o desenho. |
| 4 | Segurança/validação das ferramentas | Lista de ferramentas por Guardião ∩ perfil, `zod` estrito nos argumentos, rotas internas com as permissões do usuário, ações só como proposta | Equivalente ao núcleo do NeMo. Ideia futura: **limites de valor por ferramenta** (regra tipo “reembolso > X exige…”) — depende de parâmetros que a proprietária ainda não aprovou. |
| 5 | Central de Aprovações por risco | Decisão individual × em lote por tipo de efeito (preço, exceções etc.) | Já existe. Possível refinamento futuro: classe de risco explícita por tipo de proposta. |
| 6 | Memória por pessoa e Guardião | `agente_memorias` por usuário+Guardião, listar/apagar as próprias notas, recuperação entre conversas | Isolamento mais forte que o do agent-memory. Ideia futura: validade/substituição de notas (`invalida_em`) e “sono” de consolidação (consome IA — fora do escopo atual). |
| 7 | Acessibilidade e português | axe nos testes das telas, linguagem simples, estados vazios claros | Já praticado. Nada novo a incorporar. |
| 8 | Passkeys/D1/Hono | Passkeys com desafios, revogação, convites, limitador, CSRF | Mais completo que o Cloudflare-Free. Nada a copiar. |

## 3. Classificação final
**Já existia e foi aproveitado (confirmado):** cálculo determinístico fora da IA; lotes/validade/movimentos imutáveis; histórico de preços e custo médio; permissões por Guardião e perfil; proposta → aprovação; memória isolada; passkeys.

**Merece implementação (feito agora):** rastreio ponta a ponta de lote (insumo → produção → lote de produto → entrega), somente leitura, sem dados de cliente; ids de pedido só para quem tem `pedidos:ler`.

**Melhorias necessárias (próximas rodadas, sem depender de decisão nova):**
- Expor o rastreio na tela de detalhe do lote (hoje só a rota e a ferramenta de leitura futura).

**Melhorias futuras (dependem de decisão ou de parâmetro não aprovado):**
- Limites de valor por ferramenta/ação (parâmetros ainda não definidos).
- Classe de risco explícita por tipo de proposta na Central.
- Alerta de variação de custo de insumo (preço atual × média).
- Validade e substituição de notas de memória.

**Não vale incorporar:**
- Qualquer dependência ou código dos repositórios (stack diferente, projetos pequenos, licença/arquivo sem verificação).
- NeMo Guardrails como biblioteca (Python; nosso backend é TypeScript e já valida com `zod` + permissões).
- Memória em arquivos Markdown/MCP/vetorial (nosso armazenamento é D1; vetor/embeddings geram custo).
- `trypostit/trypost` (AGPL-3.0): não copiar nada.
- Modelagem MySQL/procedures do Food-Manufacturing (o que serviu como ideia — rastreio reverso — já está adaptado ao D1).
