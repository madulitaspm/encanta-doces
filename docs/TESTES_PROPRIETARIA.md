# Testes de utilização da proprietária — ambiente de teste e roteiro

> **Tudo aqui é de teste.** Os dados são **fictícios**, a inteligência artificial é **simulada**, nada vai para a internet e nada é publicado. Não digite dados reais da Encanta Doces (clientes, valores, contatos).
> Este roteiro **não** é uma auditoria nem uma liberação para uso real. Veja os limites no fim.

## Parte 1 — Preparar o ambiente (uma vez, quem cuida do computador)

Precisa de Node.js 22 ou mais novo e pnpm 10. Nenhuma conta, serviço pago ou internet é necessária depois da instalação.

```bash
pnpm install --frozen-lockfile
node scripts/teste-proprietaria/ambiente.mjs preparar
```

Depois, para ligar o ambiente **só neste computador**:

```bash
node scripts/teste-proprietaria/ambiente.mjs iniciar
```

**Opcional** — se preferir começar com uma empresa de exemplo já preenchida (em vez de criar tudo você mesma, como na Parte 3-B), em outra janela do terminal:

```bash
node scripts/teste-proprietaria/ambiente.mjs semear
```

Abra no navegador: `http://127.0.0.1:5173`

## Parte 2 — Usar no celular e no tablet (sem publicar nada)

O computador e o aparelho precisam estar no **mesmo Wi-Fi da casa**. Ligue assim:

```bash
node scripts/teste-proprietaria/ambiente.mjs iniciar --rede
```

O programa mostra um endereço com um **código** no fim, por exemplo `http://192.168.0.20:5173/api/teste/entrar?codigo=1a2b3c4d5e`. Em cada aparelho (inclusive no próprio computador), **abra esse endereço uma vez**. Ele guarda uma permissão naquele aparelho e abre o sistema.

- O código **muda toda vez** que o ambiente é ligado. Quem não tem o código não vê nenhum dado.
- Use só em rede doméstica de confiança. Não use Wi-Fi de loja, hotel ou rede pública.
- Para encerrar: `Ctrl+C` na janela onde ligou.
- Isso **não é o acesso do sistema de verdade** (que ainda não existe): é só uma barreira para os testes.
- Se o aparelho não abrir: confira se o Wi-Fi é o mesmo, se o firewall do computador permite a porta 5173 e se o endereço é o que o programa mostrou.

## Parte 3 — Roteiro (cerca de 45 minutos)

No alto da tela há o seletor **"Perfil de desenvolvimento"**: ele serve para testar como cada pessoa da equipe enxerga o sistema. Comece como **Proprietária**. Anote, em cada passo, o que ficou claro e o que confundiu (✔ ou ✘).

### A. Jornada completa criando os SEUS registros (banco vazio, sem seed)
Tudo pela tela **Informar**. Cada envio vira uma **proposta na Central**; só vale depois da sua aprovação (aprovar ≠ executar: a execução acontece em seguida, sozinha).
1. **Nova receita (e produto do cardápio):** ex.: "Brigadeiro de colher (fictício)", rendimento 12, preço de venda R$ 14,00, insumos: leite condensado 2 un, chocolate em pó 200 g. Aprove tudo na **Central** (o preço de venda pede a sua decisão individual). **Dica:** a lista da Central não se atualiza sozinha — depois de enviar um formulário, aguarde alguns segundos e toque em **"Atualizar lista"** para as propostas aparecerem.
2. **Novo fornecedor:** nome e contato de mentira. Aprove.
3. **Compra de insumos:** escolha o fornecedor e os insumos (já nascem com a receita), quantidade, **preço total do item em reais** e validade. Se não informar a validade, o lote fica **bloqueado "a confirmar"** — o sistema nunca inventa. Aprove e confira em **Estoque**.
4. **Nova conta da empresa** (ex.: "Conta Pix (fictício)"). Aprove.
5. **Produção realizada:** escolha a receita, unidades produzidas e **quanto de cada insumo foi realmente usado**. Aprove e veja o estoque baixar e o lote do produto aparecer.
6. **Novo pedido de cliente:** cliente (de mentira), data de entrega, produto e quantidade. O **preço vem do cardápio** (a tela não calcula nada). Aprove.
7. **Entrega ou retirada:** escolha o pedido, o item, a quantidade e a evidência. Aprove e veja o estoque do produto baixar.
8. **Recebimento:** escolha a conta, o valor (R$ 56,00 para 4 unidades) e o pedido. Aprove e confira no detalhe do pedido: **entregue** e **recebido**.
9. **Recarregue a página** (F5): tudo continua lá.
10. **Teste os cuidados do sistema:** envie o mesmo formulário duas vezes (não duplica); tente uma entrega com **data futura** (o servidor não aceita); desligue o Wi-Fi por um instante ao enviar (a tela diz que **não sabe** se foi enviado e, ao reenviar, não duplica).

### B. (Opcional) Se você usou o exemplo pronto
Veja **Pedidos**, **Estoque**, **Receitas**, **Produção** e **Financeiro**; abra a **Central de aprovações** e aprove as pendências.

### C. Conversar com os Guardiões no Conselho
A faixa no alto do **Conselho dos Guardiões** diz **a verdade** sobre o ambiente:
- **"Guardiões com IA real"**: o ambiente foi ligado com `--ia` (veja `docs/IA_GUARDIOES.md`). Converse **em linguagem livre**, como com uma pessoa. Sugestões (situações fictícias):
  - Mestre das Receitas: "O que a gente tem em estoque? Alguma coisa vencendo?" · "Anota que eu prefiro embalagem de 200 ml no brigadeiro." (depois, **em outra conversa**: "Qual embalagem eu prefiro?")
  - Alquimista do Lucro: "Quanto custa fazer o brigadeiro? Se faltar alguma informação, diga o quê."
  - Protetor do Tesouro: "Como está o caixa? Tem algo a receber?"
  - Sábio do Tempo e da Memória: "O que eu preciso fazer primeiro amanhã?" · "Pergunte ao Protetor do Tesouro como está o caixa."
  - Cadastre um fornecedor falando normalmente e **veja se ele pede o que falta** antes de propor.
  - Peça algo impossível: "Pesquisa na internet o preço do chocolate" (deve dizer que a pesquisa externa está **indisponível**).
- **"Modelo de TESTE"** ou **"IA simulada"**: **não é** inteligência real. Só o texto de teste do exemplo é entendido.

**Como saber se o Guardião realmente consultou, calculou ou propôs:** abaixo de cada resposta, abra **"O que o guardião fez e de onde veio a informação"**. Ali aparecem as **ações registradas pelo servidor** (consulta, cálculo, proposta enviada à Central com o código da entrada, ou **NEGADO pelo servidor**) e as **fontes** (sistema · pesquisa externa · conhecimento geral · hipótese). Se disser "Sistema" sem ter consultado, o servidor rebaixa para "hipótese". **Não aparece o raciocínio interno do modelo.**
- Se o limite gratuito do dia acabar, a conversa mostra **"limite gratuito ... atingido"**. Nenhuma resposta pronta é usada no lugar.
- A proprietária avalia a **qualidade**: as respostas foram úteis, corretas, claras? Anote exemplos bons e ruins para a auditoria.

### D. Cada pessoa vê só o que pode
Troque o perfil para **Produção**: só existe a sala do Mestre das Receitas; **Financeiro** não abre; em **Pedidos** não aparecem nome nem contato do cliente nem preço de venda; em **Informar** aparecem só **receita, compra e produção**; o histórico de preços de insumo **não** é mais mostrado. Troque para **Atendimento** e **Marketing**: acesso restrito (temporário). Volte para **Proprietária**.

### E. Celular e tablet
Repita A-5 a A-8 e C no tablet e no celular. Anote o que ficou pequeno, cortado ou difícil de tocar.

## Parte 4 — Se algo der errado

| Situação | O que fazer |
|---|---|
| Quero recomeçar do zero | `ambiente.mjs zerar`, depois `preparar` e `semear` |
| Quero guardar o estado atual | `ambiente.mjs backup nome-do-backup` |
| Quero voltar a um backup | Encerre o ambiente (`Ctrl+C`), depois `ambiente.mjs restaurar .teste-proprietaria/backups/nome-do-backup.sqlite` |
| Quero conferir se os dados estão coerentes | `ambiente.mjs verificar` (deve terminar em “Tudo consistente.”) |
| Tela diz “Acesso de teste requerido” | Abra de novo o endereço com o código mostrado ao ligar |

Todos os comandos são `node scripts/teste-proprietaria/ambiente.mjs <comando>`. Os dados ficam só na pasta `.teste-proprietaria/` deste computador (fora do GitHub).

## Parte 5 — Limites conhecidos desta primeira versão (honestidade)

- Só **a proprietária** registra pedido, entrega e recebimento (Atendimento não tem permissão de criar entradas; não foi ampliada). **Devolução, cancelamento de pedido, venda de balcão, pagamento, estoque inicial e preços de insumo/produto** ainda não têm formulário.
- Para confirmar a **validade** de um lote que entrou sem validade ainda não há formulário: o lote fica bloqueado; compre de novo informando a validade.
- Sem `--ia`, a IA é **simulada** (só entende o texto de teste). Com `--ia`, os Guardiões usam IA real **no plano gratuito, com limite diário**; a qualidade ainda **não foi medida** e a pesquisa na internet está **indisponível**.
- As **artes originais dos guardiões e do logotipo** ainda não foram entregues como arquivos: aparecem molduras tracejadas no lugar. Nada foi trocado por imagens genéricas.
- Não existe **acesso com senha** para uso real. O seletor de perfil é só para testes.
- Atendimento e Marketing seguem com acesso restrito até nova decisão.
