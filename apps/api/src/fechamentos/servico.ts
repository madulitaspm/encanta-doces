import { dataLocal } from '@encanta/domain';
import { persistirGrupo } from '../central/grupos';
import type { PropostaRascunho } from '../central/tipos';
import { ContextoGuardiao } from '../guardioes/contexto';
import { consolidar } from '../guardioes/planner';
import { montarRascunho } from '../guardioes/rascunho';
import { apurarPeriodo, assinaturaPeriodo } from '../indicadores/consultas';
import { MemoriaEmpresa } from '../memoria/memoria';

/**
 * Fechamentos semanal e mensal gerenciais (B4). Preparados AUTOMATICAMENTE (Cron) e aprovados
 * na Central; snapshot imutável dos fatos confirmados com assinatura, pendências e qualidade.
 * Nunca "completo" com divergência, saldo desconhecido, ocorrência pendente ou não conciliado.
 * Fato legítimo registrado depois num período já fechado gera REVISÃO vinculada (o snapshot
 * anterior é preservado). Q7 impede lucro definitivo.
 */
export type Periodicidade = 'semanal' | 'mensal';

const dia = (d: string, delta: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + delta);
  return t.toISOString().slice(0, 10);
};

/** Última semana (segunda a domingo) e último mês COMPLETOS antes de `hoje`. */
export function periodosFechados(
  hoje: string,
): { periodicidade: Periodicidade; inicio: string; fim: string }[] {
  const dow = (new Date(`${hoje}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  const inicioSemana = dia(hoje, -dow - 7);
  const [a, m] = hoje.split('-').map(Number) as [number, number];
  const inicioMes = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10);
  const fimMes = new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10);
  return [
    { periodicidade: 'semanal', inicio: inicioSemana, fim: dia(inicioSemana, 6) },
    { periodicidade: 'mensal', inicio: inicioMes, fim: fimMes },
  ];
}

/** Rascunho do fechamento (Financeiro), ou null quando o último aprovado já reflete os fatos. */
export async function rascunhoFechamento(
  ctx: ContextoGuardiao,
  db: D1Database,
  empresaId: string,
  p: { periodicidade: Periodicidade; inicio: string; fim: string },
  agora: number,
  fuso: string,
): Promise<{ rascunho: PropostaRascunho | null; motivo?: 'SEM_FATOS' | 'JA_REFLETIDO' }> {
  ctx.usar('ler_financeiro');
  ctx.usar('ler_vendas_pedidos');
  ctx.usar('propor_lancamento_financeiro');
  const ultimo = await db
    .prepare(
      `SELECT id, numero, impressao FROM fechamentos WHERE empresa_id = ? AND periodicidade = ? AND inicio = ? ORDER BY numero DESC LIMIT 1`,
    )
    .bind(empresaId, p.periodicidade, p.inicio)
    .first<{ id: string; numero: number; impressao: string }>();
  const assinatura = await assinaturaPeriodo(db, empresaId, p.inicio, p.fim);
  if (ultimo && ultimo.impressao === assinatura) return { rascunho: null, motivo: 'JA_REFLETIDO' };
  // Período sem nenhum fato (nem contas, títulos, pedidos ou ocorrências): nada a fechar.
  if (!ultimo && assinatura.split('|').every((x) => x.startsWith('0:')))
    return { rascunho: null, motivo: 'SEM_FATOS' };
  const apuracao = await apurarPeriodo(db, empresaId, p.inicio, p.fim);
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
    impressao: assinatura,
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
    },
    bloqueios: [],
    faltantes: apuracao.pendencias,
    efeitos: [{ etapa: 1, tipo: 'fechamento.registrar', obrigatorio: true, dados }],
    dependencias: [],
    premissas: [
      `Corte: datas locais ${p.inicio} a ${p.fim} (${fuso}); fatos confirmados até o preparo.`,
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
  return { rascunho };
}

/** Cron: prepara os fechamentos dos últimos períodos completos (idempotente por assinatura). */
export async function prepararFechamentos(db: D1Database, agora: number) {
  const empresas = await db
    .prepare(`SELECT id, fuso FROM empresas ORDER BY id`)
    .all<{ id: string; fuso: string | null }>();
  let criados = 0;
  for (const e of empresas.results) {
    const fuso = e.fuso ?? 'America/Sao_Paulo';
    const hoje = dataLocal(agora, fuso);
    for (const p of periodosFechados(hoje)) {
      const correlacaoBase = `fechamento:${p.periodicidade}:${p.inicio}`;
      const meta = {
        entradaId: correlacaoBase,
        correlacaoId: correlacaoBase,
        hash: '',
        simulacao: false,
      };
      const memoria = new MemoriaEmpresa(db, e.id);
      const ctx = new ContextoGuardiao('financeiro', memoria, meta);
      const { rascunho: r } = await rascunhoFechamento(ctx, db, e.id, p, agora, fuso);
      if (!r) continue;
      const d = r.efeitos[0]!.dados as { numero: number; impressao: string };
      const consolidado = consolidar(
        new ContextoGuardiao('planner', memoria, meta),
        [r],
        `Fechamento ${p.periodicidade} ${p.inicio}..${p.fim}`,
      );
      const g = await persistirGrupo(db, {
        empresaId: e.id,
        // Uma proposta por estado dos fatos: fatos novos geram nova proposta; a antiga fica obsoleta.
        correlacaoId: `${correlacaoBase}:v${d.numero}:${d.impressao}`,
        entradaId: null,
        titulo: consolidado.titulo,
        perguntas: consolidado.perguntas,
        rascunhos: [r],
        agora,
      });
      if (g.criado) criados++;
    }
  }
  return { criados };
}
