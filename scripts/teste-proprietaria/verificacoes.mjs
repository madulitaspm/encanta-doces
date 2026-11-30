// Conferências de consistência do banco de teste (somente leitura). Cada uma deve encontrar 0 linhas.
// Servem para a restauração de backup e para o dia a dia dos testes; não substituem a auditoria.
export const VERIFICACOES = [
  {
    nome: 'Estoque: nenhum lote com reserva maior que o saldo',
    sql: 'SELECT id FROM lotes WHERE reservado_milesimos > saldo_milesimos',
  },
  {
    nome: 'Estoque: saldo de cada lote igual à soma dos seus movimentos',
    sql: `SELECT l.id FROM lotes l WHERE l.saldo_milesimos <>
            COALESCE((SELECT SUM(m.delta_fisico) FROM movimentos_estoque m
                       WHERE m.lote_id = l.id AND m.empresa_id = l.empresa_id), 0)`,
  },
  {
    nome: 'Estoque: reserva de cada lote igual à soma dos movimentos de reserva',
    sql: `SELECT l.id FROM lotes l WHERE l.reservado_milesimos <>
            COALESCE((SELECT SUM(m.delta_reservado) FROM movimentos_estoque m
                       WHERE m.lote_id = l.id AND m.empresa_id = l.empresa_id), 0)`,
  },
  {
    nome: 'Financeiro: valor e variação de cada movimento coerentes',
    sql: 'SELECT id FROM movimentos_financeiros WHERE ABS(delta_centavos) <> valor_centavos',
  },
  {
    nome: 'Financeiro: nenhuma parcela recebeu mais do que o seu valor',
    sql: `SELECT a.parcela_id FROM alocacoes a JOIN parcelas p ON p.id = a.parcela_id AND p.empresa_id = a.empresa_id
           GROUP BY a.parcela_id, p.valor_centavos HAVING SUM(a.valor_centavos) > p.valor_centavos`,
  },
  {
    nome: 'Pedidos: itens de entrega nunca excedem a quantidade pedida',
    sql: `SELECT pi.id FROM pedido_itens pi WHERE
            (SELECT COALESCE(SUM(ei.quantidade), 0) FROM entrega_itens ei WHERE ei.pedido_item_id = pi.id) > pi.quantidade`,
  },
  {
    nome: 'Conversas: toda entrada nascida de mensagem está ligada a uma mensagem',
    sql: `SELECT e.id FROM entradas e
           WHERE e.chave_idempotencia IS NOT NULL AND e.chave_idempotencia GLOB '*:*'
             AND EXISTS (SELECT 1 FROM conversas c WHERE e.chave_idempotencia LIKE c.id || ':%')
             AND NOT EXISTS (SELECT 1 FROM mensagens m WHERE m.entrada_id = e.id)`,
  },
  {
    nome: 'Conversas: mensagem e entrada ligada sempre da mesma autora',
    sql: `SELECT m.id FROM mensagens m JOIN entradas e ON e.id = m.entrada_id
           WHERE e.autor_id <> m.autor_id`,
  },
  {
    nome: 'Conversas: mensagem sempre da dona da conversa',
    sql: `SELECT m.id FROM mensagens m JOIN conversas c ON c.id = m.conversa_id WHERE c.autor_id <> m.autor_id`,
  },
  {
    nome: 'Fila: nenhuma tarefa esgotou as tentativas (falhou)',
    sql: `SELECT id FROM tarefas WHERE status = 'falhou'`,
  },
  {
    nome: 'Central: proposta com execução concluída precisa estar aprovada',
    sql: `SELECT id FROM propostas WHERE estado_execucao = 'concluida' AND estado_decisao <> 'aprovada'`,
  },
];
