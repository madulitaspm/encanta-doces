import { saldoConta } from '@encanta/domain';

/**
 * Apuração gerencial de um período [inicio, fim] (datas locais inclusivas), consultável SEM
 * IA (Fase 02C-3). Distingue CONFIRMADO (entregas faturadas, caixa confirmado), RELATADO
 * (ocorrências de entrega pendentes, B3) e PREVISÃO (pedidos e compromissos em aberto). Nunca
 * chama saldo de lucro; lucro e margem ficam indisponíveis enquanto Q7 estiver pendente;
 * compra de estoque não é custo dos produtos vendidos. Faltantes nunca viram zero.
 */
export interface Apuracao {
  periodo: { inicio: string; fim: string };
  faturamento: {
    reconhecido_centavos: number;
    devolucoes_centavos: number;
    liquido_centavos: number;
    entregas: number;
    qualidade: 'confirmado';
  };
  relatado: {
    ocorrencias_pendentes: number;
    valor_relatado_centavos: number;
    qualidade: 'relatado_nao_confirmado';
  };
  previsao: {
    pedidos_a_entregar: number;
    valor_a_entregar_centavos: number;
    qualidade: 'previsao';
  };
  pedidos_por_estado: Record<string, number>;
  caixa: {
    por_tipo_centavos: Record<string, number>;
    variacao_centavos: number;
    contas: {
      conta_id: string;
      nome: string;
      saldo_inicial_periodo: number | null;
      saldo_final: number | null;
      situacao: string;
    }[];
    qualidade: 'confirmado' | 'incompleto';
  };
  contas_a_receber: {
    aberto_centavos: number;
    vencido_centavos: number;
    proximos_30_dias_centavos: number;
  };
  contas_a_pagar: {
    aberto_centavos: number;
    vencido_centavos: number;
    proximos_30_dias_centavos: number;
  };
  despesas_competencia_centavos: number;
  nao_alocado: { movimentos: number; valor_centavos: number };
  resultado: { lucro: null; margem: null; motivo: 'Q7_PENDENTE'; observacao: string };
  pendencias: string[];
  completo: boolean;
}

const mais30 = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 30);
  return t.toISOString().slice(0, 10);
};

/**
 * Assinatura SQL dos fatos que compõem o período (mesma expressão na preparação e na guarda do
 * lote de aprovação): qualquer fato novo, corrigido ou estornado muda a assinatura.
 * Parâmetros, na ordem: empresa, inicio, fim (faturamento); empresa, fim (movimentos);
 * empresa (saldos); empresa, fim (ocorrências); empresa (parcelas); empresa (ajustes);
 * empresa (alocações); empresa, inicio, fim (pedidos).
 */
export const SQL_ASSINATURA_PERIODO = `(
  (SELECT COUNT(*) || ':' || COALESCE(SUM(sinal * valor_centavos), 0) FROM faturamento_fatos WHERE empresa_id = ? AND competencia BETWEEN ? AND ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(delta_centavos), 0) FROM movimentos_financeiros WHERE empresa_id = ? AND data_caixa <= ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(valor_centavos), 0) || ':' || COALESCE(SUM(numero), 0) FROM saldos_iniciais WHERE empresa_id = ? AND vigente = 1)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(valor_relatado_centavos), 0) FROM ocorrencias_entrega WHERE empresa_id = ? AND estado = 'pendente' AND data_efetiva <= ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(valor_centavos), 0) FROM parcelas WHERE empresa_id = ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes WHERE empresa_id = ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(valor_centavos), 0) FROM alocacoes WHERE empresa_id = ?)
  || '|' || (SELECT COUNT(*) || ':' || COALESCE(SUM(versao), 0) FROM pedidos WHERE empresa_id = ? AND (data_pedido BETWEEN ? AND ? OR data_entrega_prevista BETWEEN ? AND ?))
)`;
export const parametrosAssinatura = (empresa: string, inicio: string, fim: string) => [
  empresa,
  inicio,
  fim,
  empresa,
  fim,
  empresa,
  empresa,
  fim,
  empresa,
  empresa,
  empresa,
  empresa,
  inicio,
  fim,
  inicio,
  fim,
];

export async function assinaturaPeriodo(
  db: D1Database,
  empresa: string,
  inicio: string,
  fim: string,
): Promise<string> {
  const r = await db
    .prepare(`SELECT ${SQL_ASSINATURA_PERIODO} AS a`)
    .bind(...parametrosAssinatura(empresa, inicio, fim))
    .first<{ a: string }>();
  return r!.a;
}

export async function apurarPeriodo(
  db: D1Database,
  empresa: string,
  inicio: string,
  fim: string,
): Promise<Apuracao> {
  const q = <T>(sql: string, ...p: unknown[]) =>
    db
      .prepare(sql)
      .bind(...p)
      .first<T>();
  const all = async <T>(sql: string, ...p: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...p)
        .all<T>()
    ).results;

  const fat = (await q<{ rec: number; dev: number; n: number }>(
    `SELECT COALESCE(SUM(CASE WHEN tipo = 'reconhecimento' THEN valor_centavos END), 0) AS rec,
            COALESCE(SUM(CASE WHEN tipo = 'devolucao' THEN valor_centavos END), 0) AS dev,
            COUNT(DISTINCT CASE WHEN tipo = 'reconhecimento' THEN entrega_item_id END) AS n
       FROM faturamento_fatos WHERE empresa_id = ? AND competencia BETWEEN ? AND ?`,
    empresa,
    inicio,
    fim,
  ))!;
  const rel = (await q<{ n: number; v: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(valor_relatado_centavos), 0) AS v FROM ocorrencias_entrega WHERE empresa_id = ? AND estado = 'pendente' AND data_efetiva <= ?`,
    empresa,
    fim,
  ))!;
  const prev = (await q<{ n: number; v: number }>(
    `SELECT COUNT(DISTINCT p.id) AS n, COALESCE(SUM(i.preco_unitario_centavos * (i.quantidade
              - (SELECT COALESCE(SUM(quantidade), 0) FROM entrega_itens e WHERE e.empresa_id = i.empresa_id AND e.pedido_item_id = i.id)
              - (SELECT COALESCE(SUM(quantidade), 0) FROM pedido_cancelamentos c WHERE c.empresa_id = i.empresa_id AND c.pedido_item_id = i.id))), 0) AS v
       FROM pedidos p JOIN pedido_itens i ON i.pedido_id = p.id AND i.empresa_id = p.empresa_id
      WHERE p.empresa_id = ? AND p.estado IN ('confirmado', 'em_producao', 'pronto') AND p.data_entrega_prevista BETWEEN ? AND ?`,
    empresa,
    inicio,
    fim,
  ))!;
  const estados = await all<{ estado: string; n: number }>(
    `SELECT estado, COUNT(*) AS n FROM pedidos WHERE empresa_id = ? AND data_pedido BETWEEN ? AND ? GROUP BY estado ORDER BY estado`,
    empresa,
    inicio,
    fim,
  );
  const porTipo = await all<{ tipo: string; v: number }>(
    `SELECT tipo, COALESCE(SUM(delta_centavos), 0) AS v FROM movimentos_financeiros WHERE empresa_id = ? AND data_caixa BETWEEN ? AND ? GROUP BY tipo ORDER BY tipo`,
    empresa,
    inicio,
    fim,
  );
  const contas = await all<{ id: string; nome: string }>(
    `SELECT id, nome FROM contas_financeiras WHERE empresa_id = ? ORDER BY nome_normalizado`,
    empresa,
  );
  const pendencias: string[] = [];
  const saldos: Apuracao['caixa']['contas'] = [];
  for (const c of contas) {
    const inicial = await q<{ data_referencia: string; valor_centavos: number }>(
      `SELECT data_referencia, valor_centavos FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ? AND vigente = 1`,
      empresa,
      c.id,
    );
    const movs = await all<{ data_caixa: string; delta_centavos: number }>(
      `SELECT data_caixa, delta_centavos FROM movimentos_financeiros WHERE empresa_id = ? AND conta_id = ? AND data_caixa <= ?`,
      empresa,
      c.id,
      fim,
    );
    const base =
      inicial && inicial.data_referencia <= fim
        ? { dataReferencia: inicial.data_referencia, valorCentavos: inicial.valor_centavos }
        : null;
    const final = saldoConta(
      base,
      movs.map((m) => ({ dataCaixa: m.data_caixa, deltaCentavos: m.delta_centavos })),
    );
    const inicioPeriodo =
      base && base.dataReferencia < inicio
        ? saldoConta(
            base,
            movs
              .filter((m) => m.data_caixa < inicio)
              .map((m) => ({ dataCaixa: m.data_caixa, deltaCentavos: m.delta_centavos })),
          )
        : null;
    if (!final.conhecido) pendencias.push(`SALDO_DESCONHECIDO:${c.nome}`);
    saldos.push({
      conta_id: c.id,
      nome: c.nome,
      saldo_inicial_periodo: inicioPeriodo?.conhecido ? inicioPeriodo.saldoCentavos : null,
      saldo_final: final.conhecido ? final.saldoCentavos : null,
      situacao: final.conhecido ? 'conhecido' : 'desconhecido',
    });
  }
  if (!contas.length) pendencias.push('SEM_CONTA_EMPRESARIAL_CADASTRADA');
  const abertos = async (natureza: 'receber' | 'pagar') =>
    (await q<{ aberto: number; vencido: number; prox: number }>(
      `SELECT COALESCE(SUM(x.aberto), 0) AS aberto,
              COALESCE(SUM(CASE WHEN x.vencimento <= ? THEN x.aberto END), 0) AS vencido,
              COALESCE(SUM(CASE WHEN x.vencimento > ? AND x.vencimento <= ? THEN x.aberto END), 0) AS prox
         FROM (SELECT pa.vencimento, pa.valor_centavos
                 + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id)
                 - (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS aberto
                 FROM parcelas pa JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
                WHERE pa.empresa_id = ? AND t.natureza = ? AND t.estado = 'aberto') x WHERE x.aberto > 0`,
      fim,
      fim,
      mais30(fim),
      empresa,
      natureza,
    ))!;
  const receber = await abertos('receber');
  const pagar = await abertos('pagar');
  const despesas = (await q<{ v: number }>(
    `SELECT COALESCE(SUM(valor_original_centavos), 0) AS v FROM titulos WHERE empresa_id = ? AND natureza = 'pagar' AND origem_tipo = 'despesa' AND competencia BETWEEN ? AND ?`,
    empresa,
    inicio,
    fim,
  ))!;
  const naoAlocado = (await q<{ n: number; v: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(m.valor_centavos - (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes a WHERE a.empresa_id = m.empresa_id AND a.movimento_id = m.id)), 0) AS v
       FROM movimentos_financeiros m WHERE m.empresa_id = ? AND m.tipo IN ('recebimento', 'pagamento') AND m.data_caixa <= ?
        AND NOT EXISTS (SELECT 1 FROM movimentos_financeiros e WHERE e.empresa_id = m.empresa_id AND e.estorno_de = m.id)
        AND m.valor_centavos > (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes a WHERE a.empresa_id = m.empresa_id AND a.movimento_id = m.id)`,
    empresa,
    fim,
  ))!;
  if (rel.n) pendencias.push(`OCORRENCIA_ENTREGA_PENDENTE:${rel.n}`);
  if (naoAlocado.n) pendencias.push(`MOVIMENTO_NAO_CONCILIADO:${naoAlocado.n}`);
  const porTipoObj = Object.fromEntries(porTipo.map((t) => [t.tipo, t.v]));
  return {
    periodo: { inicio, fim },
    faturamento: {
      reconhecido_centavos: fat.rec,
      devolucoes_centavos: fat.dev,
      liquido_centavos: fat.rec - fat.dev,
      entregas: fat.n,
      qualidade: 'confirmado',
    },
    relatado: {
      ocorrencias_pendentes: rel.n,
      valor_relatado_centavos: rel.v,
      qualidade: 'relatado_nao_confirmado',
    },
    previsao: {
      pedidos_a_entregar: prev.n,
      valor_a_entregar_centavos: prev.v,
      qualidade: 'previsao',
    },
    pedidos_por_estado: Object.fromEntries(estados.map((e) => [e.estado, e.n])),
    caixa: {
      por_tipo_centavos: porTipoObj,
      variacao_centavos: porTipo.reduce((t, x) => t + x.v, 0),
      contas: saldos,
      qualidade:
        saldos.some((s) => s.situacao !== 'conhecido') || !contas.length
          ? 'incompleto'
          : 'confirmado',
    },
    contas_a_receber: {
      aberto_centavos: receber.aberto,
      vencido_centavos: receber.vencido,
      proximos_30_dias_centavos: receber.prox,
    },
    contas_a_pagar: {
      aberto_centavos: pagar.aberto,
      vencido_centavos: pagar.vencido,
      proximos_30_dias_centavos: pagar.prox,
    },
    despesas_competencia_centavos: despesas.v,
    nao_alocado: { movimentos: naoAlocado.n, valor_centavos: naoAlocado.v },
    resultado: {
      lucro: null,
      margem: null,
      motivo: 'Q7_PENDENTE',
      observacao:
        'Saldo de caixa não é lucro; compra de estoque não é automaticamente custo dos produtos vendidos.',
    },
    pendencias,
    completo: pendencias.length === 0,
  };
}
