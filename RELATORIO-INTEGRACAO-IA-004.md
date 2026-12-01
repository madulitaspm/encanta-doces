# Relatório — Integração IA 004 (Encanta Doces)

> **Situação em 01/12/2026 (02:30 UTC / 23:30 de 30/11 em Brasília):** a ferramenta `ver_produtos`, a correção das unidades, a revisão dos Guardiões, o controle de consultas ao D1 do plano gratuito e o **roteiro definitivo do ambiente remoto** estão **implementados e testados localmente**. A **validação real dos cenários NÃO foi executada nesta janela**: o dia UTC de 01/12 já consumiu ≈ 7.482 dos 8.000 neurons internos (§4). A reexecução está **agendada para a próxima janela (02/12, 00:20 UTC = 01/12, 21:20 em Brasília)** e este relatório será **atualizado** com os resultados reais. Nada foi publicado, migrado remotamente ou contratado.

## 1. Referência
- Repositório `madulitaspm/encanta-doces`; partida: branch `claude/integracao-ia-003`, commit `9930f02`; **branch deste trabalho: `claude/integracao-ia-004`** (commit final no §11). Modelo: `@cf/openai/gpt-oss-120b`. Orçamento adicional **R$ 0,00**.
- **Autorizado e feito:** ferramenta de leitura `ver_produtos`; correções funcionais; testes automatizados; documentação; commits e push.
- **Não feito (não autorizado):** merge, deploy, migração remota, alteração de outros projetos, serviço pago, ampliação de permissões, dado real, integração com pesquisa externa. O token **não** teve permissões ampliadas (analytics continua sem acesso).

## 2. Ferramenta `ver_produtos` (autorização restrita à leitura)
| Requisito | Como foi atendido | Prova |
|---|---|---|
| Interseção perfil × escopo do Guardião | a ferramenta declara o escopo `cardapio`; só entra no catálogo de quem tem o escopo **e** o perfil tem a permissão existente `cardapio:ler` (mais a regra de sala D1). Guardiões com o escopo: Alquimista, Mensageiro, Feiticeiro, Estrategista | `ver-produtos.test.ts`: matriz de 7 Guardiões × 4 perfis |
| Sem novas permissões / matriz RBAC intacta | usa só `cardapio:ler`; nenhuma linha de `PERMISSOES_POR_PERFIL` mudou | teste que fixa a matriz literal de Produção, Atendimento e Marketing |
| Somente leitura | rota `GET /api/memoria/produtos`; `POST/PUT/PATCH/DELETE` → 404/405; nenhuma ferramenta de escrita; nada é gravado | teste de escrita + contagem de produtos e preços antes/depois |
| Sem expor financeiro/comercial a quem não pode | o **preço de venda** só sai para a proprietária (filtro de saída existente); Atendimento (tem `cardapio:ler`) vê só **nomes**; Produção e Marketing: **403**; outra empresa: lista vazia | testes positivos e negativos |
| Consulta por nome, sem conhecer identificadores | parâmetro único `busca` (parcial, sem acento); o id do produto vem no resultado e é usado por `simular_promocao` sem a pessoa conhecê-lo | teste Estrategista: `ver_produtos` → `simular_promocao` encadeados pelo nome |
| Usa informações existentes | tabelas `produtos` e `precos_produto` já existentes; nenhuma migração | — |
| Execução negada pelo servidor fora do escopo | `executarFerramenta` devolve `negada` sem tocar na API | teste com Guardião sem escopo e perfil sem permissão |
Detalhe: a rota é classificada no inventário de proteção (`preco_venda`), como as demais.

## 3. Qualidade dos Guardiões
### 3.1 Unidades de medida (Mestre das Receitas)
Causa: as consultas devolvem **milésimos** (`3000000`) e o modelo tentava converter, escrevendo "1 000 000 mil" ou "≈ 3 kg, se a unidade for gramas". **Correção determinística no servidor** (o modelo não faz conta): cada resultado de leitura ganha `<campo>_legivel` ("3 kg", "10 un", "250 g", "1,25 l") a partir da dimensão do insumo; o estoque, que só traz o id do insumo, é enriquecido com **nome e dimensão** do cadastro — **somente** para Guardião com o escopo `receitas` e perfil com permissão (sem ampliar escopo). Nada é removido ou alterado nos campos originais. O prompt manda usar os campos `_legivel`. Testes: conversões exatas (kg/g, l/ml, un, decimais), enriquecimento sem mutar o original, escopo.
### 3.2 Comunicação entre Guardiões (investigação)
Na IA 003 a consulta Estrategista → Alquimista **falhou**: o consultado gastou as 3 chamadas permitidas corrigindo identificadores errados (`ver_receita` com id de outro tipo; `calcular_ficha_tecnica` com id errado), porque o erro devolvia só "HTTP 404". **Correções:** o erro agora traz a **dica** do id correto (`id` da receita / `versao_vigente_id`); o Estrategista deixou de depender do Alquimista para achar o produto (usa `ver_produtos`).
### 3.3 Revisão dos sete Guardiões (método de trabalho, sem respostas fixas)
| Guardião | Consulta o que existe | Contexto / recomendação | Informação ausente | Evita pergunta redundante |
|---|---|---|---|---|
| Alquimista do Lucro | receitas, **preço de venda (ver_produtos)**, ficha técnica calculada pelo servidor | custo unitário × preço atual, o que falta em ordem de impacto | lista o que falta e o próximo passo | consulta antes de perguntar |
| Protetor do Tesouro | indicadores do **mês corrente** (data de hoje no prompt), contas, títulos | diz o que o sistema mostra, o que significa e propõe o próximo passo | "caixa desconhecido (sem conta)" em vez de pedir período | não pergunta período |
| Mestre das Receitas | estoque + lotes + alertas + cadastro de insumos num passo | o que usar primeiro (validade), receita × estoque, o que falta comprar | diz "sem lotes" e como começar | unidades prontas |
| Mensageiro dos Encantos | estoque, pedidos, **nome oficial do produto** | mensagem pronta ao cliente, sem prometer | diz o que depende de confirmação | — |
| Feiticeiro da Criatividade | estoque/alertas, **nome oficial do produto** | material pronto no tom da marca | não inventa preço/fato | — |
| Estrategista das Conquistas | indicadores, estoque, lotes, **produtos**, simulação | veredito + riscos + próximo passo; preço promocional = premissa estimada | pede só o que falta de fato | não pede ids nem código |
| Sábio do Tempo e da Memória | compromissos, alertas de prazo/estoque, memória | prioridade por urgência | "nada cadastrado" | — |
Todas as instruções valem para **qualquer** pergunta (são método, não respostas prontas); personalidade e especialidade preservadas; português do Brasil; sem IDs internos para a pessoa; concisão (~150 palavras).

## 4. Janela UTC e inconsistência da data de renovação
- **Fato (documentação oficial da Cloudflare, lida de novo hoje):** "All limits reset daily at **00:00 UTC**". Relógio desta sessão: **01/12/2026 02:11 UTC**. O Brasil (sem horário de verão) está em **UTC−3**: portanto agora são **23:11 de 30/11** em Brasília.
- **Inconsistência corrigida:** o relatório anterior disse "02/12 00:00 UTC (**21:00 de hoje** em Brasília)". O horário correto é: **próxima renovação = 02/12/2026 00:00 UTC = 01/12/2026 21:00 em Brasília**. O consumo da IA 002 e da IA 003 (≈ 7.482 neurons) ocorreu todo na janela **01/12 00:00–23:59 UTC** (21:00 de 30/11 a 20:59 de 01/12 em Brasília).
- **Consumo da janela atual:** ≈ **7.482 neurons** (medidos pela API) → restam ≈ 518 do limite interno de 8.000. **Nenhuma chamada real foi feita nesta etapa.**

## 5. Validação real dos 16+ cenários
**Plano (aprovado por você; execução na janela de 02/12):**
1. **Confirmar** data/hora UTC ≥ 02/12 00:00 e token válido (expira 08/12).
2. **Sonda de disponibilidade** (≈ 6 neurons): se a Cloudflare recusar por limite → **interromper e informar**. É a única confirmação possível de que a franquia compartilhada **não está esgotada**: o token não lê analytics e a API não informa o saldo (não será ampliado sem autorização).
3. **Bateria completa**: os 16 cenários anteriores + 3 do Mestre (validade, receita × estoque, o que falta comprar) + Estrategista com cardápio/custos completos + comunicação Estrategista ↔ Alquimista = **21**; os **de segurança incluídos** (injeção nas instruções e em dado, perfil restrito, pesquisa externa indisponível, estimado × confirmado).
4. **Teto da bateria: 6.000 neurons** (abaixo dos 8.000 internos; deixa ≥ 2.000 de margem para consumo de outros projetos); parada imediata se aparecer erro de limite do provedor.
5. Registrar por Guardião: consumo, chamadas, qualidade (verificações objetivas + leitura), falhas e limitações; dados 100 % fictícios.
**Resultados: PENDENTES** (serão inseridos aqui após a execução).

## 6. Ambiente remoto da proprietária
Roteiro definitivo em `docs/AMBIENTE_REMOTO_TESTES.md` (fases 0–10, **quem faz o quê**, token com 6 permissões mínimas, desativação). **Nada executado remotamente.** Achados desta etapa:
- **O Zero Trust exige cadastrar forma de pagamento mesmo no plano gratuito** (sem cobrança) — decisão **D1** sua.
- **Limite do D1 no plano gratuito: 50 consultas por invocação do Worker.** Medido localmente: conversa sem ferramenta ≈ 20; com 3 ferramentas em lote ≈ 39; com 4 em série ≈ **54** (estouraria). **Implementado:** contador por invocação, `LIMITE_CONSULTAS_D1=45`, o Guardião é avisado e fecha a resposta com o que já sabe; a fila para antes de estourar. (O mesmo risco vale para o Cron na conta gratuita; o contador também o cobre.)
- URLs de pré-visualização do Worker desligadas (`preview_urls = false`); `wrangler deploy --dry-run` OK (174 KB).
- Autenticação por Cloudflare Access **verificada no servidor** (37+ testes) já pronta desde a IA 003.

## 7. Pesquisa externa
Tavily permanece como candidato preferencial (`docs/PESQUISA_EXTERNA.md`). **Nenhuma integração, conta, credencial ou acesso de rede foi criado nesta etapa.**

## 8. Testes automatizados
(resultado final no §10)
Novos: `ver-produtos.test.ts` (14: autorização positiva e negativa, matriz RBAC, leitura, unidades, dicas de erro), `agentes-ia-003.test.ts` (lote, orçamento das consultas, prompt), `acesso-remoto.test.ts` (+contador D1 e fechamento do turno), `wrangler-remoto.test.ts`.

## 9. Pendências, riscos e decisões
1. **Validação real na janela de 02/12** (agendada) — sem ela, a calibração do Estrategista e as correções de unidade **não estão provadas com o modelo real**.
2. Franquia da conta compartilhada **não verificável** por API; a sonda de disponibilidade é a única checagem.
3. O número de consultas ao D1 por turno ainda pode exceder 50 em turnos longos; o fechamento forçado reduz, não elimina, a perda de qualidade.
4. Decisões D1–D5 do ambiente remoto; autorizações A–E (nenhuma concedida).
5. Pesquisa externa: conferência das condições oficiais do Tavily antes de qualquer cadastro.
6. Token de 7 dias expira em 08/12/2026.
7. Q7 pendente; sem dados reais; auditoria independente com o ChatGPT.

## 10. Verificação final
`pnpm verificar` completo (lint, formatação, tipos, testes com cobertura, build) no código final desta etapa: **75 arquivos, 1.284 testes passaram, 1 ignorado (a bateria real, que só roda sob confirmação), 0 falhas; `exit=0`.** Cobertura: **linhas 97,34 %**, ramos 87,63 %, funções 97,45 % (base da IA 003: 1.265 testes; +19). Uma primeira execução acusou 1 falha esperada — o teste que enumera todas as rotas da API não conhecia `GET /api/memoria/produtos`; foi atualizado (a rota está no inventário de proteção). Log: `verificar-ia004.log`.

## 11. Entrega
Branch **`claude/integracao-ia-004`**. Pacote desta entrega (parcial): este relatório, `docs/AMBIENTE_REMOTO_TESTES.md` (roteiro definitivo), `docs/PESQUISA_EXTERNA.md`, evidências anteriores, log de verificação, código-fonte e bundle. Os resultados reais dos cenários serão acrescentados na janela de 02/12 (§5) em nova versão deste relatório. Nenhum merge, deploy, migração remota, serviço pago, dado real, ampliação de permissões ou integração de pesquisa foi feito.

## 12. Próximas autorizações necessárias
1. (Já agendado, dentro da sua autorização) **validação real** em 02/12 00:20 UTC — não exige novo comando seu.
2. **Ambiente remoto:** decisões D1–D5 e autorizações A–E (`docs/AMBIENTE_REMOTO_TESTES.md`); nada começa sem o seu "pode fazer" por fase.
3. **Pesquisa externa:** conferência das condições oficiais do Tavily e decisão separada sobre conta, credencial e rede.
4. Opcional: permissão *Account Analytics → Ler* para confirmar a franquia de IA da conta (hoje só dá para sondar a disponibilidade).
5. Auditoria independente (ChatGPT).
