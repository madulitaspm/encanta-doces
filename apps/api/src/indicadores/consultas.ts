import { saldoConta, situacaoEntrega } from '@encanta/domain';

/**
 * Apuração gerencial de um período [inicio, fim] (datas locais inclusivas), SEM IA (02C-3;
 * Auditoria 012). TEMPORAL: cada fato entra pela sua DATA EFETIVA até o corte `fim`
 * (competência, data de caixa, data efetiva de ajuste/alocação/cancelamento/devolução/entrega)
 * — fatos posteriores ao corte não alteram o histórico; fatos retroativos legítimos mudam a
 * identificação e geram revisão. Estados históricos não são inventados: a situação dos pedidos
 * no corte é DERIVADA dos fatos datados. Distingue confirmado, relatado e previsão; lucro e
 * margem indisponíveis (Q7).
 *
 * CONSISTÊNCIA: fatos e identificação canônica são lidos num ÚNICO lote D1 (transacional); o
 * snapshot é calculado só a partir dessas linhas. A mesma expressão SQL canônica é a guarda do
 * fechamento na decisão e no lote atômico de execução.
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
  pedidos_no_corte: Record<string, number>;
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
  fatos: Record<string, number>;
  pendencias: string[];
  completo: boolean;
  /** D14: metas do período no corte do fechamento (só em fechamentos preparados depois da decisão). */
  metas?: import('../metas/servico').MetaNoFechamento[];
}

const mais30 = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 30);
  return t.toISOString().slice(0, 10);
};

/** Conjuntos de fatos usados na apuração: [rótulo, colunas canônicas, FROM/WHERE, parâmetros]. */
type Conjunto = {
  rotulo: string;
  colunas: string;
  de: string;
  params: (e: string, i: string, f: string) => unknown[];
};
const PED = `(SELECT id FROM pedidos WHERE empresa_id = ? AND data_pedido <= ?)`;
const TIT = `(SELECT id FROM titulos WHERE empresa_id = ? AND competencia <= ?)`;
const CONJUNTOS: Conjunto[] = [
  {
    rotulo: 'F',
    colunas: `id, tipo, valor_centavos, competencia, entrega_item_id`,
    de: `FROM faturamento_fatos WHERE empresa_id = ? AND competencia BETWEEN ? AND ?`,
    params: (e, i, f) => [e, i, f],
  },
  {
    rotulo: 'O',
    colunas: `id, versao, estado, valor_relatado_centavos, data_efetiva`,
    de: `FROM ocorrencias_entrega WHERE empresa_id = ? AND data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'P',
    colunas: `id, data_pedido, data_entrega_prevista`,
    de: `FROM pedidos WHERE empresa_id = ? AND data_pedido <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'I',
    colunas: `id, pedido_id, quantidade, preco_unitario_centavos`,
    de: `FROM pedido_itens WHERE empresa_id = ? AND pedido_id IN ${PED}`,
    params: (e, _i, f) => [e, e, f],
  },
  {
    rotulo: 'E',
    colunas: `ei.id, ei.pedido_item_id, ei.quantidade, ei.valor_centavos, en.data_efetiva`,
    de: `FROM entrega_itens ei JOIN entregas en ON en.id = ei.entrega_id AND en.empresa_id = ei.empresa_id WHERE ei.empresa_id = ? AND en.data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'X',
    colunas: `id, pedido_item_id, quantidade, data_efetiva`,
    de: `FROM pedido_cancelamentos WHERE empresa_id = ? AND data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'D',
    colunas: `id, entrega_item_id, quantidade, data_efetiva`,
    de: `FROM devolucoes WHERE empresa_id = ? AND data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'M',
    colunas: `id, conta_id, tipo, delta_centavos, valor_centavos, data_caixa, estorno_de`,
    de: `FROM movimentos_financeiros WHERE empresa_id = ? AND data_caixa <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'C',
    // Só contas existentes no corte (data LOCAL de abertura) ou com fato efetivo até o corte;
    // `ativa` não entra: não altera a apuração.
    colunas: `id, nome, data_abertura`,
    de: `FROM contas_financeiras c WHERE c.empresa_id = ? AND (c.data_abertura <= ?
           OR EXISTS (SELECT 1 FROM movimentos_financeiros m WHERE m.empresa_id = c.empresa_id AND m.conta_id = c.id AND m.data_caixa <= ?)
           OR EXISTS (SELECT 1 FROM saldos_iniciais s WHERE s.empresa_id = c.empresa_id AND s.conta_id = c.id AND s.data_referencia <= ?))`,
    params: (e, _i, f) => [e, f, f, f],
  },
  {
    rotulo: 'S',
    // Todas as versões com referência até o corte (correções incluídas); `vigente` não entra:
    // uma NOVA referência posterior não altera períodos anteriores (Auditoria 013).
    colunas: `id, conta_id, numero, data_referencia, valor_centavos, substitui_id`,
    de: `FROM saldos_iniciais WHERE empresa_id = ? AND data_referencia <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'T',
    colunas: `id, natureza, origem_tipo, estado, versao, competencia, valor_original_centavos`,
    de: `FROM titulos WHERE empresa_id = ? AND competencia <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'R',
    // Parcela pela data efetiva de ORIGEM (renegociação não retroage a períodos anteriores).
    colunas: `id, titulo_id, vencimento, valor_centavos, data_efetiva`,
    de: `FROM parcelas WHERE empresa_id = ? AND data_efetiva <= ? AND titulo_id IN ${TIT}`,
    params: (e, _i, f) => [e, f, e, f],
  },
  {
    rotulo: 'A',
    colunas: `id, parcela_id, valor_centavos, data_efetiva`,
    de: `FROM parcela_ajustes WHERE empresa_id = ? AND data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
  {
    rotulo: 'L',
    colunas: `id, movimento_id, parcela_id, valor_centavos, data_efetiva`,
    de: `FROM alocacoes WHERE empresa_id = ? AND data_efetiva <= ?`,
    params: (e, _i, f) => [e, f],
  },
];

/**
 * Identificação CANÔNICA dos fatos e versões usados (texto determinístico, ordenado por id):
 * qualquer fato novo, corrigido, estornado ou com versão alterada no corte a modifica.
 */
/** Concatenação balanceada (profundidade logarítmica: cabe dentro das guardas do lote). */
function concatenar(partes: string[], sep: string): string {
  if (partes.length === 1) return partes[0]!;
  const meio = Math.ceil(partes.length / 2);
  return `(${concatenar(partes.slice(0, meio), sep)} || '${sep}' || ${concatenar(partes.slice(meio), sep)})`;
}

export function sqlCanonico(
  empresa: string,
  inicio: string,
  fim: string,
): { sql: string; params: unknown[] } {
  const segmentos: string[] = [`('v2|' || ? || '..' || ?)`];
  const params: unknown[] = [inicio, fim];
  for (const c of CONJUNTOS) {
    const expr = concatenar(
      c.colunas.split(',').map((x) => `COALESCE(CAST(${x.trim()} AS TEXT), '~')`),
      ':',
    );
    const primeira = c.colunas.split(',')[0]!.trim();
    segmentos.push(
      `('${c.rotulo}=' || COALESCE((SELECT group_concat(x, ';') FROM (SELECT ${expr} AS x ${c.de} ORDER BY ${primeira})), ''))`,
    );
    params.push(...c.params(empresa, inicio, fim));
  }
  return { sql: concatenar(segmentos, '|'), params };
}

export interface LeituraPeriodo {
  canonico: string;
  apuracao: Apuracao;
}

/** Lê fatos e identificação canônica num único lote (mesmo instante) e apura. */
export async function lerPeriodo(
  db: D1Database,
  empresa: string,
  inicio: string,
  fim: string,
): Promise<LeituraPeriodo> {
  const can = sqlCanonico(empresa, inicio, fim);
  const consultas = [
    db.prepare(`SELECT ${can.sql} AS canonico`).bind(...can.params),
    ...CONJUNTOS.map((c) =>
      db
        .prepare(`SELECT ${c.colunas} ${c.de} ORDER BY ${c.colunas.split(',')[0]!.trim()}`)
        .bind(...c.params(empresa, inicio, fim)),
    ),
  ];
  const r = await db.batch(consultas);
  const canonico = (r[0]!.results[0] as { canonico: string }).canonico;
  const linhas = Object.fromEntries(
    CONJUNTOS.map((c, k) => [c.rotulo, r[k + 1]!.results as Record<string, unknown>[]]),
  );
  return { canonico, apuracao: apurar(inicio, fim, linhas) };
}

export async function apurarPeriodo(
  db: D1Database,
  empresa: string,
  inicio: string,
  fim: string,
): Promise<Apuracao> {
  return (await lerPeriodo(db, empresa, inicio, fim)).apuracao;
}

/** Função PURA dos fatos lidos (sem nova consulta): snapshot coerente com a identificação. */
export function apurar(
  inicio: string,
  fim: string,
  l: Record<string, Record<string, unknown>[]>,
): Apuracao {
  const num = (v: unknown) => Number(v ?? 0);
  const F = l.F!,
    O = l.O!,
    P = l.P!,
    I = l.I!,
    E = l.E!,
    X = l.X!,
    M = l.M!,
    C = l.C!,
    S = l.S!,
    T = l.T!,
    R = l.R!,
    A = l.A!,
    L = l.L!;
  const noPeriodo = (d: unknown) => (d as string) >= inicio && (d as string) <= fim;

  const rec = F.filter((f) => f.tipo === 'reconhecimento');
  const dev = F.filter((f) => f.tipo === 'devolucao');
  const fat = {
    rec: rec.reduce((t, f) => t + num(f.valor_centavos), 0),
    dev: dev.reduce((t, f) => t + num(f.valor_centavos), 0),
  };
  const pendentes = O.filter((o) => o.estado === 'pendente');

  // Situação dos pedidos NO CORTE, derivada de entregas e cancelamentos com data efetiva ≤ fim.
  const porItem = (rows: Record<string, unknown>[], chave: string) => {
    const m = new Map<string, number>();
    for (const x of rows)
      m.set(x[chave] as string, (m.get(x[chave] as string) ?? 0) + num(x.quantidade));
    return m;
  };
  const entregue = porItem(E, 'pedido_item_id');
  const cancelado = porItem(X, 'pedido_item_id');
  const situacoes: Record<string, number> = {};
  let prevN = 0;
  let prevV = 0;
  for (const p of P) {
    const itens = I.filter((i) => i.pedido_id === p.id);
    const q = itens.map((i) => ({
      quantidade: num(i.quantidade),
      entregue: entregue.get(i.id as string) ?? 0,
      cancelado: cancelado.get(i.id as string) ?? 0,
      devolvido: 0,
    }));
    const s = situacaoEntrega(q);
    situacoes[s] = (situacoes[s] ?? 0) + 1;
    const saldo = itens.reduce(
      (t, i, k) =>
        t +
        Math.max(0, q[k]!.quantidade - q[k]!.entregue - q[k]!.cancelado) *
          num(i.preco_unitario_centavos),
      0,
    );
    if (noPeriodo(p.data_entrega_prevista) && saldo > 0) {
      prevN++;
      prevV += saldo;
    }
  }

  const porTipo: Record<string, number> = {};
  for (const m of M.filter((x) => noPeriodo(x.data_caixa)))
    porTipo[m.tipo as string] = (porTipo[m.tipo as string] ?? 0) + num(m.delta_centavos);

  const pendencias: string[] = [];
  const contas: Apuracao['caixa']['contas'] = [];
  for (const c of C) {
    const movs = M.filter((m) => m.conta_id === c.id).map((m) => ({
      dataCaixa: m.data_caixa as string,
      deltaCentavos: num(m.delta_centavos),
    }));
    // Referência ATIVA (não substituída por correção) de maior data até o corte.
    const substituidas = new Set(S.map((x) => x.substitui_id).filter(Boolean) as string[]);
    const s = S.filter((x) => x.conta_id === c.id && !substituidas.has(x.id as string)).sort(
      (a, b) => ((a.data_referencia as string) < (b.data_referencia as string) ? 1 : -1),
    )[0];
    const base = s
      ? { dataReferencia: s.data_referencia as string, valorCentavos: num(s.valor_centavos) }
      : null;
    const final = saldoConta(base, movs);
    const ini =
      base && base.dataReferencia < inicio
        ? saldoConta(
            base,
            movs.filter((m) => m.dataCaixa < inicio),
          )
        : null;
    if (!final.conhecido) pendencias.push(`SALDO_DESCONHECIDO:${c.nome as string}`);
    contas.push({
      conta_id: c.id as string,
      nome: c.nome as string,
      saldo_inicial_periodo: ini?.conhecido ? ini.saldoCentavos : null,
      saldo_final: final.conhecido ? final.saldoCentavos : null,
      situacao: final.conhecido ? 'conhecido' : 'desconhecido',
    });
  }
  if (!contas.length) pendencias.push('SEM_CONTA_EMPRESARIAL_CADASTRADA');

  // Títulos/parcelas no corte: líquido = valor + ajustes efetivos ≤ fim; alocado = alocações efetivas ≤ fim.
  const ajustado = porItem(
    A.map((a) => ({ ...a, quantidade: a.valor_centavos })),
    'parcela_id',
  );
  const alocado = porItem(
    L.map((a) => ({ ...a, quantidade: a.valor_centavos })),
    'parcela_id',
  );
  const abertos = (natureza: string) => {
    const r = { aberto_centavos: 0, vencido_centavos: 0, proximos_30_dias_centavos: 0 };
    const titulos = new Set(
      T.filter((t) => t.natureza === natureza && t.estado === 'aberto').map((t) => t.id as string),
    );
    for (const p of R.filter((x) => titulos.has(x.titulo_id as string))) {
      const aberto =
        num(p.valor_centavos) +
        (ajustado.get(p.id as string) ?? 0) -
        (alocado.get(p.id as string) ?? 0);
      if (aberto <= 0) continue;
      r.aberto_centavos += aberto;
      if ((p.vencimento as string) <= fim) r.vencido_centavos += aberto;
      else if ((p.vencimento as string) <= mais30(fim)) r.proximos_30_dias_centavos += aberto;
    }
    return r;
  };
  const despesas = T.filter(
    (t) => t.natureza === 'pagar' && t.origem_tipo === 'despesa' && noPeriodo(t.competencia),
  ).reduce((s, t) => s + num(t.valor_original_centavos), 0);

  const estornados = new Set(M.filter((m) => m.estorno_de).map((m) => m.estorno_de as string));
  const alocadoMov = porItem(
    L.map((a) => ({ ...a, quantidade: a.valor_centavos })),
    'movimento_id',
  );
  let naoN = 0;
  let naoV = 0;
  for (const m of M.filter(
    (x) =>
      ['recebimento', 'pagamento'].includes(x.tipo as string) && !estornados.has(x.id as string),
  )) {
    const resto = num(m.valor_centavos) - (alocadoMov.get(m.id as string) ?? 0);
    if (resto > 0) {
      naoN++;
      naoV += resto;
    }
  }
  if (pendentes.length) pendencias.push(`OCORRENCIA_ENTREGA_PENDENTE:${pendentes.length}`);
  if (naoN) pendencias.push(`MOVIMENTO_NAO_CONCILIADO:${naoN}`);

  return {
    periodo: { inicio, fim },
    faturamento: {
      reconhecido_centavos: fat.rec,
      devolucoes_centavos: fat.dev,
      liquido_centavos: fat.rec - fat.dev,
      entregas: new Set(rec.map((f) => f.entrega_item_id)).size,
      qualidade: 'confirmado',
    },
    relatado: {
      ocorrencias_pendentes: pendentes.length,
      valor_relatado_centavos: pendentes.reduce((t, o) => t + num(o.valor_relatado_centavos), 0),
      qualidade: 'relatado_nao_confirmado',
    },
    previsao: {
      pedidos_a_entregar: prevN,
      valor_a_entregar_centavos: prevV,
      qualidade: 'previsao',
    },
    pedidos_no_corte: situacoes,
    caixa: {
      por_tipo_centavos: porTipo,
      variacao_centavos: Object.values(porTipo).reduce((t, v) => t + v, 0),
      contas,
      qualidade:
        contas.some((c) => c.situacao !== 'conhecido') || !contas.length
          ? 'incompleto'
          : 'confirmado',
    },
    contas_a_receber: abertos('receber'),
    contas_a_pagar: abertos('pagar'),
    despesas_competencia_centavos: despesas,
    nao_alocado: { movimentos: naoN, valor_centavos: naoV },
    resultado: {
      lucro: null,
      margem: null,
      motivo: 'Q7_PENDENTE',
      observacao:
        'Saldo de caixa não é lucro; compra de estoque não é automaticamente custo dos produtos vendidos.',
    },
    fatos: Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.length])),
    pendencias,
    completo: pendencias.length === 0,
  };
}

/** SHA-256 da identificação canônica (para exibir e deduplicar propostas). */
export async function impressaoCanonica(canonico: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonico));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Período sem nenhum fato usado na apuração. */
export const semFatos = (a: Apuracao) => Object.values(a.fatos).every((n) => n === 0);
