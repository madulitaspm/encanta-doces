# Conteúdo e Atendimento — situação e decisões da proprietária

Atualizado em 03/12/2026. Fontes: Documento Mestre (Guardião 4, p.13; Guardião 5, p.14; fluxos), `docs/MATRIZ_CONCLUSAO.md` e o código existente.

## 1. O que já está implementado

**Conteúdo (`/conteudo`, Guardião Feiticeiro da Criatividade)**
- Calendário editorial e campanhas: lista com data, tipo, título, plataforma/formato, objetivo, situação e histórico de versões (somente leitura).
- Registro e alteração de publicação ou campanha pelo Informar (passa pela Central; o sistema nunca publica em rede social).
- Cardápio vigente na mesma tela; o Guardião lê calendário e cardápio (`ver_conteudos`, `ver_produtos`) e propõe itens (`propor_entrada`).
- Situações hoje: ideia, planejado, em produção, aguardando aprovação, aprovado, publicado (por você, à mão), cancelado.

**Atendimento (`/atendimento`, Guardião Mensageiro dos Encantos)**
- Pedidos em andamento, ocorrências de entrega pendentes, cadastro de clientes (nome, contato, canal só registrado, observações, ativo), histórico de atendimentos com rascunho de mensagem (nunca enviado).
- Registro pelo Informar de cliente e de atendimento (ferramenta `propor_cliente`, exclusiva do Mensageiro, autorizada em 03/12); pedidos, entregas e recebimentos já têm formulário.
- Leitura de clientes e atendimentos só com `clientes:ler`.

## 2. O que falta

| Área | Falta | Pode ser feito com regra já aprovada? |
|---|---|---|
| Conteúdo | Conferir o calendário contra capacidade produtiva, estoque e margem antes de divulgar (Mestre p.14) | Não: o item de calendário não está ligado a produto (decisão D1) |
| Conteúdo | Situações do Mestre (ideia, rascunho, revisão, aprovado, programado, publicado) × situações atuais | Não: precisa escolher o conjunto (D2) |
| Conteúdo | Biblioteca de materiais aprovados, briefing de arte, métricas/Insights | Não (D3, D4) |
| Atendimento | Histórico de pedidos por cliente, frequência e recompra (fidelização) | Não: o pedido guarda só o nome em texto, sem vínculo com o cadastro (D5) |
| Atendimento | Respostas prontas (confirmação, aviso de retirada, cobrança, pós-venda), avisos de grupo | Só com IA real (bloqueada nesta etapa) e canais/tom aprovados (D6) |
| Atendimento | Troca, desconto e reembolso | Não: o Mestre manda a decisão ser sua; falta o fluxo (D7) |
| Atendimento | Leitura de clientes pelo Guardião (ferramenta de leitura) | Não: exige ampliar o catálogo (D8) |

## 3. Decisões necessárias (com exemplos)

**D1 — Ligar cada item de conteúdo a um produto.**
Exemplo: a publicação "Bolo de pote de Oreo em promoção, de 10 a 15/12" teria o produto "Bolo de pote Oreo". Com o vínculo, o sistema avisaria: "o estoque de Oreo vence dia 12" ou "sem margem aprovada". Sem o vínculo, não há como cruzar. Pergunta: cada item referencia um produto, vários ou nenhum?

**D2 — Quais situações o calendário usa.**
Hoje: ideia, planejado, em produção, aguardando aprovação, aprovado, publicado, cancelado. O Mestre cita ideia, rascunho, revisão, aprovado, programado e publicado. Exemplo: a legenda já está escrita, mas a arte não: é "rascunho" ou "em produção"? "Programado" significa agendado numa ferramenta externa? Pergunta: manter a lista atual, trocar pela do Mestre ou juntar as duas?

**D3 — Biblioteca de materiais e briefing de arte.**
O Mestre pede briefing com frase principal, formato, cores, posição do mascote, foto, preço aprovado e validade da oferta. Exemplo: "Frase: 'Seu signo, seu bolo de pote'; cores: paleta oficial; mascote no canto direito; validade até 31/12". Pergunta: o briefing é um formulário fixo com esses campos? O sistema guarda os arquivos das artes (hoje não há ativos oficiais aprovados) ou só o texto?

**D4 — Métricas e Insights.**
O Mestre manda ler Insights "fornecidos ou integrados de modo autorizado". Exemplo: você envia o print do Instagram com 1.200 alcances; alguém precisa digitar o número ou o sistema lê o print (IA real, bloqueada)? Pergunta: as métricas são digitadas por você (curtidas, alcance, salvamentos por publicação) e quais campos?

**D5 — Vincular pedido ao cadastro de cliente.**
Hoje o pedido guarda o nome digitado. Exemplo: "Maria" no pedido de segunda e "Maria Souza" no de sexta viram duas pessoas. Pergunta: o pedido passa a escolher o cliente do cadastro (e pedidos antigos continuam em texto)? Isso habilita histórico de compras, frequência e oportunidade de recompra, mas muda o formulário de pedido.

**D6 — Canais oficiais e tom de voz por canal.**
O Mestre fala em emojis moderados no WhatsApp e e-mail formal. Exemplo: o Mensageiro escreve "Oi, Maria! 💛 Seu pedido está pronto" no WhatsApp e "Prezada Maria, seu pedido está disponível" no e-mail. Pergunta: quais canais existem hoje (WhatsApp, Instagram, e-mail, presencial?) e há textos-modelo que você quer fixos (cobrança educada, pós-venda)? O sistema nunca envia: você copia e envia.

**D7 — Fluxo de troca, desconto e reembolso.**
Exemplo: cliente reclama que o bolo chegou amassado. O Guardião propõe pedir desculpas e oferecer troca, mas a decisão é sua. Pergunta: queremos um registro formal ("reclamação" com decisão sua: troca, desconto de X%, reembolso, nada) ligado ao pedido e ao financeiro? Qual limite de desconto sem consultar você?

**D8 — Guardião ler a lista de clientes.**
Hoje o Mensageiro propõe clientes, mas não consegue consultá-los para evitar duplicidade ("já existe a Maria?"). Exemplo: ele cadastraria "Maria" de novo. Pergunta: autoriza uma ferramenta de leitura de clientes só para o Mensageiro, com a mesma permissão `clientes:ler`?

**D9 — Campanha e meta.**
Exemplo: a campanha "Seu signo, seu bolo de pote" tem a meta "vender 200 potes em dezembro". Pergunta: uma campanha pode ser ligada a uma meta para o sistema mostrar o progresso junto da campanha? Hoje conteúdo e metas não se conhecem.

## 4. Conferência de integração (03/12/2026)

| Ligação | Situação |
|---|---|
| Atendimento × Pedidos | ✅ pedidos em andamento, ocorrências e atendimentos com link para o pedido |
| Atendimento × Financeiro/Vendas | ✅ via detalhe do pedido (situação de entrega e pagamento calculadas pelo servidor) |
| Conteúdo/Atendimento × Central | ✅ todo registro passa pela Central (propostas, versões, histórico) |
| Conteúdo/Atendimento × Guardiões | ✅ salas próprias; Feiticeiro lê calendário e cardápio; Mensageiro propõe clientes e atendimentos; sem ampliação de leitura |
| Conteúdo/Atendimento × Memória | ✅ memória por pessoa e por Guardião, com recuperação entre conversas |
| Conteúdo × Planner | ✅ **novo:** publicações previstas e atrasadas aparecem no Planner (só leitura, só com `conteudo:ler`) |
| Conteúdo × Metas | ⏳ D9 |
| Conteúdo × Estoque/Produção/Margem | ⏳ D1 |
| Pedido × Cadastro de clientes | ⏳ D5 |

## 5. Enquanto aguardam decisão

Nenhum item acima foi construído com regra inventada. O desenvolvimento segue em outras frentes sem pendência.
