# Aproveitamento open-source — D15, Meta e redes (06/12/2026)

Método: Ponytail (CLAUDE.md). Classes: A código direto · B adaptado · C referência arquitetural · D descartado · E já existente. Licenças conferidas no arquivo LICENSE do repositório em 06/12/2026 (commit = HEAD naquela data). **Nada foi copiado nem instalado nesta rodada.**

| Repositório (commit) | Licença | Funcionalidade | Classe | Destino / decisão |
|---|---|---|---|---|
| DietrichGebert/ponytail (`ebd8654`) | MIT | Metodologia enxuta | C | Registrada no `CLAUDE.md`; sem dependência |
| fullcalendar/fullcalendar (`4c1aa07`) | MIT (núcleo) | Calendário editorial em grade | C | Candidata única se a grade/arrastar for aprovada. Hoje o calendário em lista (`Conteudo.tsx`) já existe (E). Plugins premium são comerciais: não usar |
| jquense/react-big-calendar (`183783a`) | MIT | Calendário | D | Só alternativa se FullCalendar for recusado |
| atlassian/pragmatic-drag-and-drop (`d5913ed`) | Apache-2.0 | Arrastar e soltar | D por ora | Só se a grade de calendário exigir; nenhuma tela atual precisa |
| facebook/facebook-nodejs-business-sdk (`46fb583`) | Licença própria da Meta (uso ligado às APIs Facebook) | SDK Marketing/Graph | D | Preferir `fetch` nativo + Zod; confirmar endereço e versão na documentação oficial antes de qualquer chamada |
| gitroomhq/postiz-app (`2677210`) | **AGPL-3.0** | Fila/agendamento de publicações | C | Somente referência funcional; **proibido copiar** |
| chatwoot/chatwoot (`c9204f1`) | MIT com partes corporativas separadas | Caixa unificada de atendimento | C | Ideias de fluxo; nada copiado. Já existem Atendimento, clientes e respostas rápidas (E) |
| statelyai/xstate (`8a951d8`) | MIT | Máquinas de estado | C | Estados de publicação serão enumerados em código próprio |
| n8n-io/n8n (`a6dfac0`) | Sustainable Use License (não livre) | Automação por fluxos | C/D | Só referência; fila persistente D1 com leases já existe (E) |

## M01–M14: o que já existe e o que falta
| Item | Já existe | Falta (não implementado) |
|---|---|---|
| M05 calendário editorial | Calendário em lista, status e campanhas (`Conteudo.tsx`, migração 0023); publicações previstas no Planner | Grade mensal/arrastar (FullCalendar), se aprovado |
| M09 métricas | Métricas informadas à mão, sem conversão inventada (0024) | Importação automática da Meta |
| M07/M08 campanhas e metas | Conferência de campanhas × metas sem atribuir vendas | Distinção atribuída × correlação com dados de origem |
| M11 biblioteca de mídia | Materiais com natureza, hash e versões (Materiais) | Ligação à aprovação por versão de mídia |
| M04 central unificada | Atendimento, clientes, respostas rápidas (D05/D06) | Entrada de mensagens do Instagram/Facebook/WhatsApp |
| M01–M03, M13 | Fila D1 com leases, Cron, Central de Aprovações | Adaptadores Meta, aprovação vinculada à versão exata (legenda, mídia, conta, plataforma, horário), publicação com reconciliação de resultado incerto |
| M06, M10, M12, M14 | Guardiões e permissões atuais | Copywriting, automações e tendências dependem de IA real/Tavily (bloqueados) |

Bloqueios: conta Meta, credenciais e autorização de chamadas externas pertencem à proprietária; nenhum cartão ou cobrança será habilitado. Antes de implementar a publicação: modelo de estados (rascunho → aprovado na versão X → fila → publicado | incerto → reconciliação humana), sem repetir chamada de resultado incerto.

## Uso efetivo (06/12/2026)
- **FullCalendar 6.1.15** (`@fullcalendar/core|react|daygrid|timegrid`, MIT, somente pacotes gratuitos): calendário editorial no Planner. Arrastar e soltar não foi necessário (sem pacote adicional).
- **Meta REST:** cliente próprio mínimo (`adaptadorGraph`) sobre `fetch`; não instalado SDK. Versão da Graph API (`v21.0`) deve ser confirmada na documentação oficial antes de qualquer ativação.
- **Chatwoot (padrão):** apenas a ideia de caixa unificada com conversas por canal; nenhum código copiado.
- **Postiz (AGPL) e n8n:** somente referência funcional; nenhum código usado.

## Incorporação direta de código aberto (06/12/2026) — resumo
Detalhes, commits e avisos de licença: `docs/LICENCAS_TERCEIROS.md`.

| Repositório | Licença | Natureza | O que foi aproveitado | Destino |
|---|---|---|---|---|
| coreyhaines31/marketingskills | MIT | **Adaptação** | Instruções de 12 especialidades (copywriting, revisão, redes, estratégia de conteúdo, plano, psicologia, ofertas, apoio a vendas, pesquisa de clientes, atribuição, retenção, ideias) condensadas em pt-BR para confeitaria; recuperadas por especialidade, no máximo 3 cartões por consulta | `apps/api/src/conhecimento/marketing.ts`; ferramenta `consultar_metodo` só para Feiticeiro, Estrategista e Mensageiro |
| nonomnonom/meta-tools | MIT | **Adaptação** (código reescrito) | Contratos Graph: contêiner + media_publish (imagem, carrossel, story, reels, vídeo), espera de contêiner, Facebook feed/photos/video_reels/stories, insights, comentários, mensagens, `/me/accounts`, appsecret_proof | `apps/api/src/social/meta-graph.ts` e `adaptadores.ts` (fetch nativo, Zod, Web Crypto). Sem axios, sem servidor MCP, sem anúncios |
| great-detail/WhatsApp-JS-SDK | MIT | **Adaptação** (código reescrito) | Registro e assinatura HMAC de webhook (com comparação em tempo constante), formas de mensagem (texto, mídia, botões, lista, modelo, leitura), statuses com preço/categoria | `apps/api/src/social/whatsapp.ts`, `whatsapp-ingestao.ts`; migração 0041. SDK não instalado (usa `ky`) |
| mhart/aws4fetch | MIT | **Dependência instalada** 1.0.20 | URLs assinadas do R2 (S3) | `apps/api/src/social/midia-r2.ts` |
| react-dropzone/react-dropzone | MIT | **Dependência instalada** 20.2.1 | `useDropzone` (arrastar, múltiplos, tamanho, formato) | `apps/web/src/componentes/ZonaDeArquivos.tsx` |
| recharts/recharts | MIT | **Dependência instalada** 3.11.3 | Gráficos de barras com as cores da marca; só desenham números já calculados no servidor; tabela equivalente acessível | `apps/web/src/componentes/Grafico.tsx`, `paginas/comercial/Comercial.tsx` |
| atlassian/pragmatic-drag-and-drop | Apache-2.0 | **Dependência instalada** 4.0.0 (só núcleo) | Arrastar cartões entre colunas; soltar apenas prepara a proposta na Central; botão equivalente para teclado | `apps/web/src/paginas/planner/QuadroDePublicacoes.tsx` |

**Inteligência comercial (R04/R08, SQL + TypeScript, sem ML):** co-ocorrência, combos, venda cruzada, upsell, recompra/retenção, ritmo × meta, estoque × margem e campanhas como *correlação* (nunca venda atribuída sem prova) — `apps/api/src/comercial/inteligencia.ts`, rota `GET /api/comercial/inteligencia`, tela `/comercial`. **Automação (R07):** histórico `GET /api/automacao/historico` sobre a fila D1 + Cron já existente (lease, idempotência, reconciliação); nenhum Redis/BullMQ/n8n.

Nenhum arquivo foi copiado literalmente (o código do meta-tools e do SDK foi reescrito sobre os mesmos contratos, por serem MCP/axios e ky). Contratos da Graph API/WhatsApp **não confirmados** na documentação oficial: o domínio developers.facebook.com é bloqueado neste ambiente. Conferir antes de ativar.

## F01–F06
Reaproveitados sem novas dependências: verificação HMAC e extração de eventos do WhatsApp (webhook público), fila D1/Cron (histórico), Recharts/Pragmatic DnD/FullCalendar (telas existentes).

## Rodada de incorporação F03/F06 (08/12/2026)

Fonte lida no código (clone raso de cada repositório); versões e commits abaixo.

| Repositório | Commit lido | Licença | Resultado |
|---|---|---|---|
| dominictobias/react-image-crop | `2cd4d49` (11.1.2) | ISC | **Dependência instalada** (`react-image-crop@11.1.2`) + **trecho adaptado** (`canvasPreview` → `apps/web/src/formato/recorte.ts`) |
| origin-space/image-cropper | `561819a` (0.1.9) | MIT | Comparado e descartado: componente único de 632 linhas, recorte livre/zoom, sem trava 1:1/4:5/9:16 pronta; copiá-lo exigiria mais adaptação que instalar a biblioteca |
| ValentinH/react-easy-crop | `6016058` (6.2.5) | MIT | Comparado e descartado: pensado para zoom/arrastar da imagem (exige `normalize-wheel` e uma função `getCroppedImg` à parte); `react-image-crop` tem dimensão por proporção travada, teclado e zero dependências |
| igordanchenko/yet-another-react-lightbox | `3e951ec` | MIT | **Dependência instalada** (`3.30.1`, plugin Video): ampliação/carrossel de imagens e vídeos selecionados em `ZonaDeArquivos` |
| jkbrzt/rrule | `1626fd8` (2.8.0) | BSD-3-Clause | **Dependência instalada** (`rrule@2.8.0`) em `apps/api`; nenhum arquivo copiado. Mantida (commits em 11/2026). FullCalendar nativo cobre só `daysOfWeek`/`startRecur`/`endRecur` (sem intervalo, mensal ou "último dia"), por isso o cálculo usa `rrule`; o plugin `@fullcalendar/rrule` NÃO foi instalado porque o servidor já entrega as ocorrências calculadas (evita um segundo motor no navegador) |
| j-256/d1-r2-starter-wrangler | `44bb86e` | MIT | **Lido, nada copiado.** `features/documents/` (CRUD simples de metadados + R2): a busca com `LIKE … ESCAPE` já existe em `GET /api/materiais`; a compensação "gravou o objeto, falhou o metadado → apaga o objeto" não se aplica (nossos objetos são endereçados pelo SHA-256 e o metadado só nasce pela Central de Aprovações); upload/validação já temos mais estritos (bytes reais, SHA-256, binding privado) |

### Adaptações
- `formato/recorte.ts`: de `canvasPreview` (ISC) removidos rotação, escala e `devicePixelRatio`; recorte nos pixels REAIS da imagem; exportação `canvas.toBlob` → `File` (JPEG para JPEG, PNG para os demais); proporções 1:1, 4:5 e 9:16.
- `componentes/RecorteDeImagem.tsx`: componente próprio sobre `ReactCrop` (identidade visual por tokens; proporção em `fieldset` com rádios; botão "Gerar arquivo recortado"). O arquivo gerado entra no mesmo fluxo de qualquer outro (SHA-256, validação no servidor, cadastro e aprovação na Central).
- `planner/rotinas.ts`: a regra (`RRule`) é montada a partir dos campos da rotina; mensal acima do dia 28 usa `bymonthday` 28..d + `bysetpos -1`.

### O que foi desenvolvido internamente (sem equivalente pronto)
Entrada `rotina` pela Central, migrações 0045/0046, alertas pelo Cron (`alertas/rotinas.ts`), agenda no Planner, formulários, filtro por campanha/produto, seleção/ordem de mídias e cadastro a partir do arquivo conferido.
