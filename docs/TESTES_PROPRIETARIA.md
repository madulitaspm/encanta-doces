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

Em outra janela do terminal, crie os dados de exemplo (leva alguns minutos):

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

## Parte 3 — Roteiro simples (cerca de 30 minutos)

No alto da tela há o seletor **"Perfil de desenvolvimento"**: ele serve para testar como cada pessoa da equipe enxerga o sistema. Comece como **Proprietária**.

Anote, em cada passo, o que ficou claro e o que confundiu. Marque ✔ ou ✘.

### A. Conhecer a empresa de exemplo
1. Abra **Minha empresa**. Veja se o resumo faz sentido e se aparece a faixa de “dados fictícios”.
2. Abra **Pedidos**: há um pedido de “Cliente Exemplo Um (fictício)”. Abra o pedido e veja itens, entrega e valores.
3. Abra **Estoque**, **Receitas**, **Produção** e **Financeiro**. Confira se os nomes e os números parecem coerentes com o exemplo (brigadeiro, leite condensado, conta Pix).

### B. Aprovar o que os guardiões propõem (o coração do sistema)
4. Abra **Central de aprovações**. Há propostas **pendentes** (uma compra, uma tarefa, uma receita enviada pela Produção).
5. Abra uma proposta, leia “Antes e depois” e **aprove**. Veja que “Aprovada” e “Executada” são coisas separadas.
6. Tente **rejeitar** ou **adiar** outra proposta. Veja se pede o motivo.
7. Volte à lista e confira se as pendências diminuíram.

### C. Informar algo novo
8. Abra **Informar** e registre uma **tarefa** (por exemplo “Comprar fitas”) com prazo. Anote o código que aparece.
9. Acompanhe a entrada pelo código: ela vira uma proposta na Central. Aprove.
10. Registre um **fornecedor** e uma **conta financeira** de exemplo.
11. Registre um **ajuste de estoque** (perda de um lote) e aprove na Central.

### D. Conversar com um guardião (IA simulada)
12. Abra **Conselho dos Guardiões** e entre na sala do **Mestre das Receitas**. Crie uma conversa.
13. Envie exatamente este texto de teste: `Receita fictícia de teste: bolo de pote de baunilha, rende 10 potes, 500 g de creme, 300 g de massa, 10 potes plásticos.`
14. Aguarde alguns segundos e toque em **Verificar situação**: deve aparecer “Proposta criada”. Aprove na Central.
15. Envie outro texto qualquer. O normal é **não ser interpretado**: a IA é simulada e só conhece o texto acima. Veja se a mensagem de aviso é clara.

### E. Cada pessoa vê só o que pode
16. Troque o perfil para **Produção**. Confira: só existe a sala do Mestre das Receitas; **Financeiro** não abre; em **Pedidos** não aparecem nome nem contato do cliente, nem preço de venda.
17. Troque para **Atendimento**: vê pedidos com os dados do cliente, mas não vê estoque de insumos nem financeiro.
18. Troque para **Marketing**: quase nada deve aparecer (ainda não há telas dele).
19. Volte para **Proprietária**.

### F. Celular e tablet
20. Repita os passos 4–5 e 12–14 no celular e no tablet. Anote o que ficou difícil de tocar, pequeno demais ou cortado.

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

- **Não registra pedidos, compras, produções, entregas nem recebimentos pela tela.** Esses tipos ainda não têm formulário (decisão de projeto pendente). No ambiente de teste eles já vêm **cadastrados pelo roteiro de exemplo**; você consegue vê-los, aprová-los e acompanhá-los, mas não criar novos pela interface.
- A IA é **simulada**: só entende o texto de teste do passo 13.
- As **artes originais dos guardiões e do logotipo** ainda não foram entregues como arquivos: aparecem molduras tracejadas no lugar. Nada foi trocado por imagens genéricas.
- Não existe **acesso com senha** para uso real. O seletor de perfil é só para testes.
- Atendimento e Marketing seguem com acesso restrito até nova decisão.
