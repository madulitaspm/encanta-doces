# Caderneta Encantada — situação (D16 final)

## Já entregue (leitura, sem financeiro paralelo)
- `GET /api/caderneta` e `GET /api/caderneta/clientes/:id`: pendente, vencido, próximo vencimento, extrato e histórico de recebimentos, calculados sobre `parcelas`, `parcela_ajustes` e `alocacoes` existentes (saldo = valor + ajustes − alocações). Exigem `financeiro:ler` **e** `clientes:ler`.
- `GET /api/caderneta/pix`: Pix Copia e Cola (BR Code estático, Manual de Padrões para Iniciação do Pix, BCB), CRC16/CCITT-FALSE, valor em centavos inteiros. Código próprio em `packages/domain/src/pix.ts` com testes (vetor CRC `123456789` → `29B1`). Não grava a chave nem chama serviço externo (resposta `no-store`).
- Tela `/caderneta` (extrato, vencidas, recebimentos, QR Code e botão copiar). QR via `qrcode` (MIT).
- `vencimentoNoDia(30, mês)` (dia fixo; mês curto usa o último dia) como regra pura, ainda sem tela.

## Avaliação dos repositórios (licenças verificadas no pacote npm; o acesso ao GitHub não estava habilitado nesta sessão)
| Repositório | Resultado |
|---|---|
| soldair/node-qrcode (`qrcode`) | MIT, mantido. **Adotado** (somente QR no navegador). |
| gustavonpco/pix-br-code, rprata/pixcode | Não conferidos (sem acesso ao repositório). Para o escopo estático (≈60 linhas) preferiu-se código próprio testado; pode ser comparado a eles na auditoria. |

## Não implementado (precisa de decisão ou de escrita pela Central)
- Venda "na caderneta" vs. pagamento imediato, vencimento personalizado por cliente, pagamentos parciais com baixa e **chave Pix configurável**: são escritas e devem passar por proposta/aprovação na Central (regra do projeto). Falta definir o tipo de ação e a tabela de configuração; a chave Pix hoje é digitada na tela e não é gravada.
- Compartilhamento do extrato (WhatsApp/PDF) e lembretes: dependem do item de WhatsApp abaixo.
