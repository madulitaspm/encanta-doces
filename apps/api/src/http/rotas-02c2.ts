import type { Context, Hono, MiddlewareHandler } from 'hono';
import { saldoConta } from '@encanta/domain';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';

/**
 * Rotas de LEITURA do financeiro empresarial (Fase 02C-2), só com `financeiro:ler`.
 * Saldo = saldo inicial confirmado + movimentos POSTERIORES à fronteira; sem base → desconhecido.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

export async function saldoDaConta(db: D1Database, empresaId: string, contaId: string) {
  const inicial = await db
    .prepare(`SELECT * FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ? AND vigente = 1`)
    .bind(empresaId, contaId)
    .first<{ data_referencia: string; valor_centavos: number; numero: number }>();
  const movs = await db
    .prepare(
      `SELECT id, tipo, data_caixa, valor_centavos, delta_centavos, estorno_de FROM movimentos_financeiros WHERE empresa_id = ? AND conta_id = ? ORDER BY data_caixa, criado_em, id`,
    )
    .bind(empresaId, contaId)
    .all<{ id: string; data_caixa: string; delta_centavos: number }>();
  const saldo = saldoConta(
    inicial
      ? { dataReferencia: inicial.data_referencia, valorCentavos: inicial.valor_centavos }
      : null,
    movs.results.map((m) => ({ dataCaixa: m.data_caixa, deltaCentavos: m.delta_centavos })),
  );
  return {
    saldo,
    saldo_inicial: inicial,
    movimentos: movs.results.map((m) => ({
      ...m,
      incluido_no_saldo_inicial: inicial ? m.data_caixa <= inicial.data_referencia : false,
    })),
  };
}

export function registrarRotas02C2(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/financeiro/contas', autenticado, permissao('financeiro:ler'), async (c) => {
    const contas = await db(c)
      .prepare(`SELECT * FROM contas_financeiras WHERE empresa_id = ? ORDER BY nome_normalizado`)
      .bind(u(c).empresaId)
      .all<{ id: string }>();
    const r = [];
    for (const conta of contas.results)
      r.push({ ...conta, saldo: (await saldoDaConta(db(c), u(c).empresaId, conta.id)).saldo });
    return c.json({ contas: r });
  });

  app.get('/api/financeiro/contas/:id', autenticado, permissao('financeiro:ler'), async (c) => {
    const conta = await db(c)
      .prepare(`SELECT * FROM contas_financeiras WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first();
    if (!conta) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const historico = await db(c)
      .prepare(
        `SELECT * FROM saldos_iniciais WHERE empresa_id = ? AND conta_id = ? ORDER BY numero`,
      )
      .bind(u(c).empresaId, conta.id)
      .all();
    return c.json({
      conta,
      ...(await saldoDaConta(db(c), u(c).empresaId, conta.id as string)),
      saldos_iniciais: historico.results,
    });
  });

  app.get('/api/financeiro/titulos', autenticado, permissao('financeiro:ler'), async (c) => {
    const natureza = c.req.query('natureza') ?? null;
    const r = await db(c)
      .prepare(
        `SELECT t.*, (SELECT COALESCE(SUM(pa.valor_centavos), 0) FROM parcelas pa WHERE pa.empresa_id = t.empresa_id AND pa.titulo_id = t.id)
                  + (SELECT COALESCE(SUM(aj.valor_centavos), 0) FROM parcela_ajustes aj JOIN parcelas p2 ON p2.id = aj.parcela_id AND p2.empresa_id = aj.empresa_id WHERE aj.empresa_id = t.empresa_id AND p2.titulo_id = t.id) AS devido_centavos,
                (SELECT COALESCE(SUM(al.valor_centavos), 0) FROM alocacoes al JOIN parcelas p3 ON p3.id = al.parcela_id AND p3.empresa_id = al.empresa_id WHERE al.empresa_id = t.empresa_id AND p3.titulo_id = t.id) AS alocado_centavos
           FROM titulos t WHERE t.empresa_id = ? AND (? IS NULL OR t.natureza = ?) ORDER BY t.competencia, t.criado_em, t.id LIMIT 500`,
      )
      .bind(u(c).empresaId, natureza, natureza)
      .all();
    return c.json({ titulos: r.results });
  });

  app.get('/api/financeiro/titulos/:id', autenticado, permissao('financeiro:ler'), async (c) => {
    const e = u(c).empresaId;
    const titulo = await db(c)
      .prepare(`SELECT * FROM titulos WHERE empresa_id = ? AND id = ?`)
      .bind(e, c.req.param('id'))
      .first();
    if (!titulo) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [parcelas, ajustes, alocacoes] = await Promise.all([
      db(c)
        .prepare(
          `SELECT pa.*, pa.valor_centavos + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) AS liquido_centavos,
                  (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS alocado_centavos
             FROM parcelas pa WHERE pa.empresa_id = ? AND pa.titulo_id = ? ORDER BY pa.numero`,
        )
        .bind(e, titulo.id)
        .all(),
      db(c)
        .prepare(
          `SELECT aj.* FROM parcela_ajustes aj JOIN parcelas pa ON pa.id = aj.parcela_id AND pa.empresa_id = aj.empresa_id WHERE aj.empresa_id = ? AND pa.titulo_id = ? ORDER BY aj.criado_em, aj.id`,
        )
        .bind(e, titulo.id)
        .all(),
      db(c)
        .prepare(
          `SELECT al.* FROM alocacoes al JOIN parcelas pa ON pa.id = al.parcela_id AND pa.empresa_id = al.empresa_id WHERE al.empresa_id = ? AND pa.titulo_id = ? ORDER BY al.criado_em, al.id`,
        )
        .bind(e, titulo.id)
        .all(),
    ]);
    return c.json({
      titulo,
      parcelas: parcelas.results,
      ajustes: ajustes.results,
      alocacoes: alocacoes.results,
    });
  });

  app.get('/api/financeiro/movimentos', autenticado, permissao('financeiro:ler'), async (c) => {
    const tipo = c.req.query('tipo') ?? null;
    const r = await db(c)
      .prepare(
        `SELECT * FROM movimentos_financeiros WHERE empresa_id = ? AND (? IS NULL OR tipo = ?) ORDER BY data_caixa DESC, criado_em DESC, id LIMIT 500`,
      )
      .bind(u(c).empresaId, tipo, tipo)
      .all();
    return c.json({ movimentos: r.results });
  });
}
