import {
  aprovarGrupo,
  enviarEProcessar,
  receitaFicticia,
  type GrupoResposta,
  type Mundo,
} from './apoio-02a';

/**
 * Apoio da Fase 02C (DADOS FICTÍCIOS): produto com preço vigente aprovado e lote de produto
 * acabado liberado. Dia local da empresa nos testes: 2027-01-15.
 */
export const HOJE = '2027-01-15';
export const PRECO = 1290;

export const prop = (g: GrupoResposta, action: string) =>
  g.propostas.find((p) => p.action_type === action)!;
export const bloqueios = (g: GrupoResposta, action: string) =>
  prop(g, action)?.bloqueios.join(' ') ?? '';

export async function um<T = Record<string, unknown>>(m: Mundo, sql: string, ...p: unknown[]) {
  return (await m.db
    .prepare(sql)
    .bind(...p)
    .first<T>())!;
}

export async function tenta(m: Mundo, sql: string, ...p: unknown[]) {
  try {
    await m.db
      .prepare(sql)
      .bind(...p)
      .run();
    return true;
  } catch {
    return false;
  }
}

export const decidirIndividual = async (m: Mundo, id: string, versao: number) => {
  const r = await m.json('POST', `/api/aprovacoes/propostas/${id}/decisao`, 'dona', {
    acao: 'aprovar',
    versao,
  });
  await m.cron(3);
  return r;
};

/** Aprova sem processar a fila (execução no próximo `m.cron()`). */
export const decidirLote = (m: Mundo, g: GrupoResposta) =>
  m.json('POST', '/api/aprovacoes/lote', 'dona', {
    propostas: g.propostas
      .filter((p) => p.individual === 0 && p.estado_decisao === 'pendente')
      .map((p) => ({ id: p.id, versao: p.versao })),
  });

let seq = 0;
/** Produto com preço vigente e `unidades` em lote acabado liberado (validade informada). */
export async function cenarioProduto(m: Mundo, unidades = 10, validade = '2027-01-25') {
  const g = await enviarEProcessar(m, receitaFicticia({ preco_venda_centavos: PRECO }));
  await aprovarGrupo(m, g);
  const preco = prop(g, 'preco.alterar');
  await decidirIndividual(m, preco.id, preco.versao);
  const produto = await um<{ id: string }>(m, `SELECT id FROM produtos WHERE empresa_id = 'emp-a'`);
  const receita = await um<{ id: string }>(m, `SELECT id FROM receitas WHERE empresa_id = 'emp-a'`);
  const mistura = await um<{ id: string }>(
    m,
    `SELECT id FROM insumos WHERE empresa_id = 'emp-a' AND nome = 'Mistura fictícia'`,
  );
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'compra',
      fornecedor: 'Atacado Fictício',
      novo_fornecedor_confirmado: true,
      numero: String(9000 + ++seq),
      serie: '1',
      data_compra: '2027-01-10',
      itens: [
        {
          insumo: 'Mistura fictícia',
          quantidade: '5',
          unidade: 'kg',
          preco_total_centavos: 5000,
          validade: '2027-03-01',
          conservacao_adequada: true,
        },
      ],
    }),
  );
  const lote = await produzir(m, receita.id, mistura.id, unidades, validade);
  return { produto: produto.id, receita: receita.id, mistura: mistura.id, lote };
}

export async function produzir(
  m: Mundo,
  receitaId: string,
  misturaId: string,
  unidades: number,
  validade?: string,
) {
  await aprovarGrupo(
    m,
    await enviarEProcessar(m, {
      tipo: 'producao_realizada',
      receita_id: receitaId,
      unidades_produzidas: unidades,
      data_fabricacao: HOJE,
      ...(validade ? { validade, conservacao_adequada: true } : {}),
      evidencia: 'Registro fictício de produção',
      consumos: [{ insumo_id: misturaId, quantidade: '100', unidade: 'g' }],
    }),
  );
  return (
    await um<{ id: string }>(
      m,
      `SELECT id FROM lotes WHERE item_tipo = 'produto' ORDER BY criado_em DESC, id LIMIT 1`,
    )
  ).id;
}

export const pedido = (produtoId: string, quantidade = 4, extra: Record<string, unknown> = {}) => ({
  tipo: 'pedido',
  data_pedido: HOJE,
  data_entrega_prevista: '2027-01-17',
  modalidade: 'retirada',
  itens: [{ produto: 'Bolo de pote fictício', produto_id: produtoId, quantidade }],
  ...extra,
});

export const pedidoCriado = async (m: Mundo) =>
  um<{ id: string; versao: number; estado: string }>(
    m,
    `SELECT * FROM pedidos ORDER BY criado_em DESC, id LIMIT 1`,
  );
export const itemDoPedido = async (m: Mundo, pedidoId: string) =>
  um<{ id: string }>(
    m,
    `SELECT id FROM pedido_itens WHERE pedido_id = ? ORDER BY ordem LIMIT 1`,
    pedidoId,
  );
