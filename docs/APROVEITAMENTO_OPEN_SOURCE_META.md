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
