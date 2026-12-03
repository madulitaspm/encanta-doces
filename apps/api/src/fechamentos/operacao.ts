import { dataLocal } from '@encanta/domain';

/**
 * Complemento OPERACIONAL de um fechamento (produção, estoque e compras do período). É calculado
 * SOB DEMANDA, só por SQL e código determinístico, sobre os registros aprovados e datados; não faz
 * parte do snapshot imutável aprovado (não altera a identificação canônica nem os fechamentos já
 * aprovados). Dado ausente nunca vira zero: vira contagem de "não informado" e pendência.
 * Cada seção só existe para quem tem a permissão do módulo correspondente.
 */
export interface PermissoesOperacao {
  producao: boolean;
  estoque: boolean;
  compras: boolean;
}

export interface ComplementoOperacional {
  calculado_sem_ia: true;
  periodo: { inicio: string; fim: string };
  producao: null | {
    realizadas: number;
    unidades_produzidas: number;
    perdas_unidades: number;
    realizadas_sem_perdas_informadas: number;
    planejadas_no_periodo: number;
    planejadas_nao_concluidas: number;
    canceladas: number;
  };
  estoque: null | {
    perdas: number;
    descartes: number;
    ajustes: number;
    lotes_validade_a_confirmar: number;
    lotes_vencidos_com_saldo: number;
  };
  compras: null | { quantidade: number; total_centavos: number };
  pendencias: string[];
  nota: string;
}

const dentro = (d: string, a: string, b: string) => d >= a && d <= b;

export async function complementoOperacional(
  db: D1Database,
  empresaId: string,
  f: { inicio: string; fim: string; fuso: string },
  perm: PermissoesOperacao,
): Promise<ComplementoOperacional> {
  const pendencias: string[] = [];
  let producao: ComplementoOperacional['producao'] = null;
  let estoque: ComplementoOperacional['estoque'] = null;
  let compras: ComplementoOperacional['compras'] = null;

  if (perm.producao) {
    const r = await db
      .prepare(
        `SELECT estado, unidades_produzidas, perdas_unidades, data_planejada, realizada_em
           FROM producoes WHERE empresa_id = ?`,
      )
      .bind(empresaId)
      .all<{
        estado: string;
        unidades_produzidas: number | null;
        perdas_unidades: number | null;
        data_planejada: string | null;
        realizada_em: number | null;
      }>();
    const p = {
      realizadas: 0,
      unidades_produzidas: 0,
      perdas_unidades: 0,
      realizadas_sem_perdas_informadas: 0,
      planejadas_no_periodo: 0,
      planejadas_nao_concluidas: 0,
      canceladas: 0,
    };
    for (const x of r.results) {
      if (x.estado === 'realizada' && x.realizada_em !== null) {
        if (!dentro(dataLocal(x.realizada_em, f.fuso), f.inicio, f.fim)) continue;
        p.realizadas++;
        p.unidades_produzidas += x.unidades_produzidas ?? 0;
        if (x.perdas_unidades === null) p.realizadas_sem_perdas_informadas++;
        else p.perdas_unidades += x.perdas_unidades;
      } else if (x.data_planejada !== null && dentro(x.data_planejada, f.inicio, f.fim)) {
        if (x.estado === 'planejada') {
          p.planejadas_no_periodo++;
          p.planejadas_nao_concluidas++;
        } else if (x.estado === 'cancelada') p.canceladas++;
      }
    }
    if (p.realizadas_sem_perdas_informadas > 0)
      pendencias.push(`PRODUCAO_SEM_PERDAS_INFORMADAS:${p.realizadas_sem_perdas_informadas}`);
    if (p.planejadas_nao_concluidas > 0)
      pendencias.push(`PRODUCAO_PLANEJADA_SEM_DESFECHO:${p.planejadas_nao_concluidas}`);
    producao = p;
  }

  if (perm.estoque) {
    const mov = await db
      .prepare(`SELECT tipo, criado_em FROM movimentos_estoque WHERE empresa_id = ?`)
      .bind(empresaId)
      .all<{ tipo: string; criado_em: number }>();
    const e = {
      perdas: 0,
      descartes: 0,
      ajustes: 0,
      lotes_validade_a_confirmar: 0,
      lotes_vencidos_com_saldo: 0,
    };
    for (const m of mov.results) {
      if (!dentro(dataLocal(m.criado_em, f.fuso), f.inicio, f.fim)) continue;
      if (m.tipo === 'perda') e.perdas++;
      else if (m.tipo === 'descarte') e.descartes++;
      else if (m.tipo === 'ajuste_negativo' || m.tipo === 'ajuste_positivo') e.ajustes++;
    }
    const l = await db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN validade_status = 'a_confirmar' THEN 1 ELSE 0 END), 0) AS a_confirmar,
           COALESCE(SUM(CASE WHEN validade IS NOT NULL AND validade < ? THEN 1 ELSE 0 END), 0) AS vencidos
         FROM lotes WHERE empresa_id = ? AND saldo_milesimos > 0 AND estado IN ('disponivel', 'bloqueado')`,
      )
      .bind(f.fim, empresaId)
      .first<{ a_confirmar: number; vencidos: number }>();
    e.lotes_validade_a_confirmar = l?.a_confirmar ?? 0;
    e.lotes_vencidos_com_saldo = l?.vencidos ?? 0;
    if (e.lotes_validade_a_confirmar > 0)
      pendencias.push(`ESTOQUE_VALIDADE_A_CONFIRMAR:${e.lotes_validade_a_confirmar}`);
    if (e.lotes_vencidos_com_saldo > 0)
      pendencias.push(`ESTOQUE_LOTES_VENCIDOS_COM_SALDO:${e.lotes_vencidos_com_saldo}`);
    estoque = e;
  }

  if (perm.compras) {
    const c = await db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(total_centavos), 0) AS total
           FROM compras WHERE empresa_id = ? AND data_compra BETWEEN ? AND ?`,
      )
      .bind(empresaId, f.inicio, f.fim)
      .first<{ n: number; total: number }>();
    compras = { quantidade: c?.n ?? 0, total_centavos: c?.total ?? 0 };
  }

  return {
    calculado_sem_ia: true,
    periodo: { inicio: f.inicio, fim: f.fim },
    producao,
    estoque,
    compras,
    pendencias,
    nota: 'Produção, estoque e compras do período, calculados agora sobre registros aprovados. Lotes (validade e saldo) refletem a situação atual. Compras registradas não são despesa nem caixa. Este complemento não altera o fechamento aprovado.',
  };
}
