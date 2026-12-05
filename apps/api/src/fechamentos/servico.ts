import { metasParaFechamento } from '../metas/servico';
import { dataLocal } from '@encanta/domain';
import { persistirGrupo } from '../central/grupos';
import type { PropostaRascunho } from '../central/tipos';
import { ContextoGuardiao } from '../guardioes/contexto';
import { consolidar } from '../guardioes/planner';
import { montarRascunho } from '../guardioes/rascunho';
import { impressaoCanonica, lerPeriodo, semFatos } from '../indicadores/consultas';
import { MemoriaEmpresa } from '../memoria/memoria';

/**
 * Fechamentos semanal e mensal gerenciais (B4; Auditoria 012). Preparados AUTOMATICAMENTE e
 * aprovados na Central. Snapshot imutável calculado a partir dos MESMOS fatos da identificação
 * canônica (lidos num único lote); a guarda da decisão e do lote de execução exige a mesma
 * identificação. Fato retroativo legítimo → REVISÃO vinculada, inclusive em períodos antigos
 * (verificação em rodízio, limitada por ciclo). Q7 impede lucro definitivo.
 */
export type Periodicidade = 'semanal' | 'mensal';
/** Máximo de períodos ANTIGOS reverificados por empresa em cada ciclo do Cron. */
export const LIMITE_REVERIFICACAO = 6;

const dia = (d: string, delta: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + delta);
  return t.toISOString().slice(0, 10);
};

export function fimDoPeriodo(p: Periodicidade, inicio: string): string {
  const t = new Date(`${inicio}T00:00:00Z`);
  if (p === 'semanal') t.setUTCDate(t.getUTCDate() + 6);
  else {
    t.setUTCMonth(t.getUTCMonth() + 1, 1);
    t.setUTCDate(0);
  }
  return t.toISOString().slice(0, 10);
}

/** Última semana (segunda a domingo) e último mês COMPLETOS antes de `hoje`. */
export function periodosFechados(
  hoje: string,
): { periodicidade: Periodicidade; inicio: string; fim: string }[] {
  const dow = (new Date(`${hoje}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  const inicioSemana = dia(hoje, -dow - 7);
  const [a, m] = hoje.split('-').map(Number) as [number, number];
  const inicioMes = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
  return [
    { periodicidade: 'semanal', inicio: inicioSemana, fim: dia(inicioSemana, 6) },
    { periodicidade: 'mensal', inicio: inicioMes, fim: fimDoPeriodo('mensal', inicioMes) },
  ];
}

export async function rascunhoFechamento(
  ctx: ContextoGuardiao,
  db: D1Database,
  empresaId: string,
  p: { periodicidade: Periodicidade; inicio: string; fim: string },
  agora: number,
  fuso: string,
): Promise<{
  rascunho: PropostaRascunho | null;
  motivo?: 'SEM_FATOS' | 'JA_REFLETIDO' | 'METAS_ALTERADAS';
  impressao?: string;
  numero?: number;
}> {
  ctx.usar('ler_financeiro');
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('propor_lancamento_financeiro');
  const ultimo = await db
    .prepare(
      `SELECT id, numero, impressao FROM fechamentos WHERE empresa_id = ? AND periodicidade = ? AND inicio = ? ORDER BY numero DESC LIMIT 1`,
    )
    .bind(empresaId, p.periodicidade, p.inicio)
    .first<{ id: string; numero: number; impressao: string }>();
  // Fatos, identificação e snapshot do MESMO instante (lote D1 único).
  const { canonico, apuracao } = await lerPeriodo(db, empresaId, p.inicio, p.fim);
  // D14: metas do período no corte (último dia). Sem metas, a identificação fica IGUAL à anterior
  // (nenhuma revisão espúria nos fechamentos já aprovados).
  const apuracaoMetas = await metasParaFechamento(db, empresaId, fuso, p.inicio, p.fim);
  if (!apuracaoMetas) return { rascunho: null, motivo: 'METAS_ALTERADAS' };
  const { metas, marca, limitesProducao } = apuracaoMetas;
  if (metas.length > 0) apuracao.metas = metas;
  const impressao = await impressaoCanonica(
    metas.length > 0 ? `${canonico}\n#metas:${JSON.stringify(metas)}` : canonico,
  );
  if (ultimo && ultimo.impressao === impressao)
    return { rascunho: null, motivo: 'JA_REFLETIDO', impressao };
  if (!ultimo && metas.length === 0 && semFatos(apuracao))
    return { rascunho: null, motivo: 'SEM_FATOS', impressao };
  const numero = (ultimo?.numero ?? 0) + 1;
  const id = crypto.randomUUID();
  const dados = {
    id,
    periodicidade: p.periodicidade,
    inicio: p.inicio,
    fim: p.fim,
    fuso,
    corte: agora,
    numero,
    revisaId: ultimo?.id ?? null,
    impressao,
    canonico,
    metasMarca: marca,
    metasLimitesProducao: limitesProducao,
    snapshot: apuracao,
    pendencias: apuracao.pendencias,
    completo: apuracao.completo,
  };
  const rascunho = montarRascunho(ctx, {
    chave: 'fechamento',
    actionType: 'fechamento.registrar',
    objetoTipo: 'fechamento',
    objetoId: id,
    expectedVersion: ultimo?.numero ?? 0,
    antes: ultimo ? { numero: ultimo.numero } : null,
    depois: {
      periodo: `${p.inicio}..${p.fim}`,
      numero,
      completo: apuracao.completo,
      pendencias: apuracao.pendencias,
      impressao,
    },
    bloqueios: [],
    faltantes: apuracao.pendencias,
    efeitos: [{ etapa: 1, tipo: 'fechamento.registrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      `Corte: datas locais efetivas ${p.inicio} a ${p.fim} (${fuso}); fatos posteriores ao corte não entram.`,
      ...(ultimo
        ? [
            `REVISÃO do fechamento nº ${ultimo.numero}: fatos do período mudaram; o snapshot anterior é preservado.`,
          ]
        : []),
      ...(apuracao.completo
        ? []
        : ['Fechamento INCOMPLETO: há pendências (não é marcado completo).']),
      'Lucro e margem indisponíveis enquanto Q7 estiver pendente.',
    ],
    calculos: {
      faturamento_liquido_centavos: apuracao.faturamento.liquido_centavos,
      variacao_caixa_centavos: apuracao.caixa.variacao_centavos,
    },
  });
  return { rascunho, impressao, numero };
}

async function propor(
  db: D1Database,
  empresaId: string,
  fuso: string,
  p: { periodicidade: Periodicidade; inicio: string; fim: string },
  agora: number,
) {
  const base = `fechamento:${p.periodicidade}:${p.inicio}`;
  const meta = { entradaId: base, correlacaoId: base, hash: '', simulacao: false };
  const memoria = new MemoriaEmpresa(db, empresaId);
  const r = await rascunhoFechamento(
    new ContextoGuardiao('financeiro', memoria, meta),
    db,
    empresaId,
    p,
    agora,
    fuso,
  );
  if (!r.rascunho) return false;
  const consolidado = consolidar(
    new ContextoGuardiao('planner', memoria, meta),
    [r.rascunho],
    `Fechamento ${p.periodicidade} ${p.inicio}..${p.fim}`,
  );
  // Deduplicação: uma proposta por (período, número, identificação dos fatos).
  const g = await persistirGrupo(db, {
    empresaId,
    correlacaoId: `${base}:v${r.numero}:${r.impressao}`,
    entradaId: null,
    titulo: consolidado.titulo,
    perguntas: consolidado.perguntas,
    rascunhos: [r.rascunho],
    agora,
  });
  return g.criado;
}

/**
 * Cron: prepara os últimos períodos completos e REVERIFICA, em rodízio, até
 * LIMITE_REVERIFICACAO períodos antigos já fechados por empresa (os menos recentemente
 * verificados primeiro) — fato retroativo gera revisão sem processamento ilimitado.
 */
export async function prepararFechamentos(
  db: D1Database,
  agora: number,
  limite = LIMITE_REVERIFICACAO,
) {
  const empresas = await db
    .prepare(`SELECT id, fuso FROM empresas ORDER BY id`)
    .all<{ id: string; fuso: string | null }>();
  let criados = 0;
  let verificados = 0;
  for (const e of empresas.results) {
    const fuso = e.fuso ?? 'America/Sao_Paulo';
    const recentes = periodosFechados(dataLocal(agora, fuso));
    for (const p of recentes) if (await propor(db, e.id, fuso, p, agora)) criados++;
    const antigos = await db
      .prepare(
        `SELECT f.periodicidade, f.inicio, f.fim FROM fechamentos f
          LEFT JOIN fechamento_verificacoes v ON v.empresa_id = f.empresa_id AND v.periodicidade = f.periodicidade AND v.inicio = f.inicio
          WHERE f.empresa_id = ? AND f.numero = (SELECT MAX(numero) FROM fechamentos x WHERE x.empresa_id = f.empresa_id AND x.periodicidade = f.periodicidade AND x.inicio = f.inicio)
            AND NOT ((f.periodicidade = ? AND f.inicio = ?) OR (f.periodicidade = ? AND f.inicio = ?))
          ORDER BY COALESCE(v.verificado_em, 0), f.inicio, f.periodicidade LIMIT ?`,
      )
      .bind(
        e.id,
        recentes[0]!.periodicidade,
        recentes[0]!.inicio,
        recentes[1]!.periodicidade,
        recentes[1]!.inicio,
        limite,
      )
      .all<{ periodicidade: Periodicidade; inicio: string; fim: string }>();
    for (const p of antigos.results) {
      if (await propor(db, e.id, fuso, p, agora)) criados++;
      verificados++;
      await db
        .prepare(
          `INSERT INTO fechamento_verificacoes (empresa_id, periodicidade, inicio, verificado_em) VALUES (?, ?, ?, ?)
           ON CONFLICT (empresa_id, periodicidade, inicio) DO UPDATE SET verificado_em = excluded.verificado_em`,
        )
        .bind(e.id, p.periodicidade, p.inicio, agora)
        .run();
    }
  }
  return { criados, verificados };
}
