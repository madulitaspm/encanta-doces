import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Permissao } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { hojeDaEmpresa } from '../central/consultas';
import { comprometidoPorInsumo, liberadoPorInsumo } from '../estoque/comprometimento';
import { naoEncontrado, privado, type Ambiente, type C } from '../conversas/servico';

/**
 * Execução da produção (Operação): temporizador, pausa/retomada, checklists de ingredientes e de
 * preparo, rendimento real e histórico. NÃO movimenta estoque nem reserva lote: a baixa continua
 * só pela proposta "produção realizada" aprovada (lote, validade e idempotência do mecanismo
 * existente). Ingredientes e etapas vêm da receita vigente da produção PLANEJADA, nunca do cliente.
 * O tempo é do servidor: ativo e pausado nunca se contam em dobro (uma execução aberta por produção,
 * transições idempotentes, relógio único).
 */
const MAX_ETAPAS = 50;
const Iniciar = z.object({ producao_id: z.string().min(1).max(64) }).strict();
const Marcar = z
  .object({
    marcado: z.boolean(),
    quantidade_usada_milesimos: z.number().int().min(0).max(1_000_000_000).optional(),
  })
  .strict();
const Finalizar = z
  .object({
    unidades_reais: z.number().int().min(0).max(100_000),
    perdas_unidades: z.number().int().min(0).max(100_000).optional(),
    observacoes: z.string().trim().max(1000).optional(),
  })
  .strict();

interface Execucao {
  id: string;
  producao_id: string;
  autor_id: string;
  estado: 'em_andamento' | 'pausada' | 'finalizada' | 'cancelada';
  iniciada_em: number;
  retomada_em: number | null;
  pausa_desde: number | null;
  fim_em: number | null;
  ativo_ms: number;
  pausado_ms: number;
  unidades_previstas: number | null;
  unidades_reais: number | null;
  perdas_unidades: number | null;
  observacoes: string | null;
}

const corpo = async <T>(c: C, s: z.ZodType<T>): Promise<T> => {
  const r = s.safeParse(await c.req.json().catch(() => undefined));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 5) });
  return r.data;
};

/** Tempo ativo/pausado até `agora`, sem gravar nada. */
export function tempos(e: Execucao, agora: number): { ativoMs: number; pausadoMs: number } {
  const fim = e.fim_em ?? agora;
  return {
    ativoMs: e.ativo_ms + (e.retomada_em !== null ? Math.max(0, fim - e.retomada_em) : 0),
    pausadoMs: e.pausado_ms + (e.pausa_desde !== null ? Math.max(0, fim - e.pausa_desde) : 0),
  };
}

export function registrarRotasExecucao(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  const buscar = async (c: C): Promise<Execucao> => {
    const e = await db(c)
      .prepare(`SELECT * FROM producao_execucoes WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first<Execucao>();
    if (!e) throw naoEncontrado();
    return e;
  };

  const detalhe = async (c: C, e: Execucao) => {
    const itens = await db(c)
      .prepare(
        `SELECT i.tipo, i.ordem, i.rotulo, i.insumo_id, i.dimensao, i.quantidade_prevista_milesimos,
                i.confirmado, i.quantidade_usada_milesimos, i.confirmado_em, n.nome AS insumo_nome
           FROM producao_execucao_itens i
           LEFT JOIN insumos n ON n.empresa_id = i.empresa_id AND n.id = i.insumo_id
          WHERE i.empresa_id = ? AND i.execucao_id = ? ORDER BY i.tipo, i.ordem`,
      )
      .bind(u(c).empresaId, e.id)
      .all();
    const t = tempos(e, relogio());
    return {
      id: e.id,
      producao_id: e.producao_id,
      estado: e.estado,
      iniciada_em: e.iniciada_em,
      fim_em: e.fim_em,
      tempo_ativo_ms: t.ativoMs,
      tempo_pausado_ms: t.pausadoMs,
      unidades_previstas: e.unidades_previstas,
      unidades_reais: e.unidades_reais,
      perdas_unidades: e.perdas_unidades,
      observacoes: e.observacoes,
      itens: itens.results,
    };
  };

  const aberta = (e: Execucao) => {
    if (e.estado !== 'em_andamento' && e.estado !== 'pausada')
      throw new ErroCentral(409, 'EXECUCAO_ENCERRADA');
  };

  // Histórico (mais recentes primeiro).
  app.get('/api/producao/execucoes', autenticado, permissao('producao:ler'), async (c) => {
    privado(c);
    const r = await db(c)
      .prepare(
        `SELECT id, producao_id, estado, iniciada_em, fim_em, ativo_ms, pausado_ms, retomada_em, pausa_desde,
                unidades_previstas, unidades_reais, perdas_unidades, observacoes
           FROM producao_execucoes WHERE empresa_id = ? ORDER BY iniciada_em DESC, id LIMIT 50`,
      )
      .bind(u(c).empresaId)
      .all<Execucao>();
    const agora = relogio();
    return c.json({
      execucoes: r.results.map((e) => {
        const t = tempos(e, agora);
        return {
          id: e.id,
          producao_id: e.producao_id,
          estado: e.estado,
          iniciada_em: e.iniciada_em,
          fim_em: e.fim_em,
          tempo_ativo_ms: t.ativoMs,
          tempo_pausado_ms: t.pausadoMs,
          unidades_previstas: e.unidades_previstas,
          unidades_reais: e.unidades_reais,
          perdas_unidades: e.perdas_unidades,
          observacoes: e.observacoes,
        };
      }),
    });
  });

  app.get('/api/producao/execucoes/:id', autenticado, permissao('producao:ler'), async (c) => {
    privado(c);
    return c.json(await detalhe(c, await buscar(c)));
  });

  app.post('/api/producao/execucoes', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, Iniciar);
    const emp = u(c).empresaId;
    const prod = await db(c)
      .prepare(
        `SELECT p.id, p.receita_versao_id, p.unidades_planejadas, v.preparo
           FROM producoes p JOIN receita_versoes v ON v.id = p.receita_versao_id AND v.empresa_id = p.empresa_id
          WHERE p.empresa_id = ? AND p.id = ? AND p.estado = 'planejada'`,
      )
      .bind(emp, b.producao_id)
      .first<{
        id: string;
        receita_versao_id: string;
        unidades_planejadas: number | null;
        preparo: string | null;
      }>();
    if (!prod) throw naoEncontrado();
    const ingredientes = await db(c)
      .prepare(
        `SELECT ri.ordem, ri.insumo_id, ri.quantidade_milesimos, ri.dimensao, n.nome
           FROM receita_itens ri JOIN insumos n ON n.id = ri.insumo_id AND n.empresa_id = ri.empresa_id
          WHERE ri.empresa_id = ? AND ri.receita_versao_id = ? ORDER BY ri.ordem`,
      )
      .bind(emp, prod.receita_versao_id)
      .all<{
        ordem: number;
        insumo_id: string;
        quantidade_milesimos: number;
        dimensao: string;
        nome: string;
      }>();
    const etapas = (prod.preparo ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .slice(0, MAX_ETAPAS);
    const id = crypto.randomUUID();
    const agora = relogio();
    try {
      await db(c).batch([
        db(c)
          .prepare(
            `INSERT INTO producao_execucoes (id, empresa_id, producao_id, autor_id, estado, iniciada_em, retomada_em, unidades_previstas)
             VALUES (?, ?, ?, ?, 'em_andamento', ?, ?, ?)`,
          )
          .bind(id, emp, prod.id, u(c).id, agora, agora, prod.unidades_planejadas),
        ...ingredientes.results.map((i) =>
          db(c)
            .prepare(
              `INSERT INTO producao_execucao_itens (execucao_id, empresa_id, tipo, ordem, rotulo, insumo_id, dimensao, quantidade_prevista_milesimos)
               VALUES (?, ?, 'ingrediente', ?, ?, ?, ?, ?)`,
            )
            .bind(id, emp, i.ordem, i.nome, i.insumo_id, i.dimensao, i.quantidade_milesimos),
        ),
        ...etapas.map((rot, k) =>
          db(c)
            .prepare(
              `INSERT INTO producao_execucao_itens (execucao_id, empresa_id, tipo, ordem, rotulo) VALUES (?, ?, 'preparo', ?, ?)`,
            )
            .bind(id, emp, k + 1, rot.slice(0, 300)),
        ),
      ]);
    } catch {
      // Índice único parcial: já existe execução aberta desta produção (nunca duas).
      throw new ErroCentral(409, 'EXECUCAO_JA_ABERTA');
    }
    const criada = await db(c)
      .prepare(`SELECT * FROM producao_execucoes WHERE empresa_id = ? AND id = ?`)
      .bind(emp, id)
      .first<Execucao>();
    return c.json(await detalhe(c, criada as Execucao), 201);
  });

  app.post(
    '/api/producao/execucoes/:id/pausar',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const e = await buscar(c);
      aberta(e);
      if (e.estado === 'em_andamento') {
        const agora = relogio();
        await db(c)
          .prepare(
            `UPDATE producao_execucoes SET estado = 'pausada', ativo_ms = ativo_ms + MAX(0, ? - retomada_em),
               retomada_em = NULL, pausa_desde = ? WHERE empresa_id = ? AND id = ? AND estado = 'em_andamento'`,
          )
          .bind(agora, agora, u(c).empresaId, e.id)
          .run();
      }
      return c.json(await detalhe(c, await buscar(c)));
    },
  );

  app.post(
    '/api/producao/execucoes/:id/retomar',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const e = await buscar(c);
      aberta(e);
      if (e.estado === 'pausada') {
        const agora = relogio();
        await db(c)
          .prepare(
            `UPDATE producao_execucoes SET estado = 'em_andamento', pausado_ms = pausado_ms + MAX(0, ? - pausa_desde),
               pausa_desde = NULL, retomada_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'pausada'`,
          )
          .bind(agora, agora, u(c).empresaId, e.id)
          .run();
      }
      return c.json(await detalhe(c, await buscar(c)));
    },
  );

  app.post(
    '/api/producao/execucoes/:id/itens/:tipo/:ordem',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const e = await buscar(c);
      aberta(e);
      const tipo = c.req.param('tipo');
      const ordem = Number(c.req.param('ordem'));
      if ((tipo !== 'ingrediente' && tipo !== 'preparo') || !Number.isInteger(ordem) || ordem < 1)
        throw naoEncontrado();
      const b = await corpo(c, Marcar);
      if (tipo === 'preparo' && b.quantidade_usada_milesimos !== undefined)
        throw new ErroCentral(400, 'ENTRADA_INVALIDA');
      const item = await db(c)
        .prepare(
          `SELECT quantidade_prevista_milesimos AS prevista FROM producao_execucao_itens WHERE empresa_id = ? AND execucao_id = ? AND tipo = ? AND ordem = ?`,
        )
        .bind(u(c).empresaId, e.id, tipo, ordem)
        .first<{ prevista: number | null }>();
      if (!item) throw naoEncontrado();
      // Quantidade realmente usada: a informada, ou a prevista da receita; nunca ao desmarcar.
      const usada = !b.marcado
        ? null
        : tipo === 'ingrediente'
          ? (b.quantidade_usada_milesimos ?? item.prevista)
          : null;
      // Comprometimento: um ingrediente só pode ser confirmado se, descontado o que OUTRAS produções já
      // comprometeram, restar saldo liberado (regras de lote/validade) para a quantidade.
      let insumo: string | null = null;
      if (tipo === 'ingrediente' && b.marcado) {
        const it = await db(c)
          .prepare(
            `SELECT insumo_id FROM producao_execucao_itens WHERE empresa_id = ? AND execucao_id = ? AND tipo = 'ingrediente' AND ordem = ?`,
          )
          .bind(u(c).empresaId, e.id, ordem)
          .first<{ insumo_id: string }>();
        insumo = it?.insumo_id ?? null;
        if (insumo && usada !== null) {
          const [lib, comp] = await Promise.all([
            liberadoPorInsumo(
              db(c),
              u(c).empresaId,
              await hojeDaEmpresa(db(c), u(c).empresaId, relogio()),
            ),
            comprometidoPorInsumo(db(c), u(c).empresaId, { execucaoId: e.id, ordem }),
          ]);
          if ((lib.get(insumo) ?? 0) - (comp.get(insumo) ?? 0) < usada)
            throw new ErroCentral(409, 'ESTOQUE_INSUFICIENTE');
        }
      }
      await db(c)
        .prepare(
          `UPDATE producao_execucao_itens SET confirmado = ?, quantidade_usada_milesimos = ?, confirmado_em = ?
            WHERE empresa_id = ? AND execucao_id = ? AND tipo = ? AND ordem = ?`,
        )
        .bind(
          b.marcado ? 1 : 0,
          usada,
          b.marcado ? relogio() : null,
          u(c).empresaId,
          e.id,
          tipo,
          ordem,
        )
        .run();
      // Conferência posterior à escrita (fecha a janela de duas confirmações simultâneas): se, somadas
      // todas as produções, o comprometido passou do liberado, a confirmação é desfeita (falha segura).
      if (insumo && usada !== null) {
        const [lib, comp] = await Promise.all([
          liberadoPorInsumo(
            db(c),
            u(c).empresaId,
            await hojeDaEmpresa(db(c), u(c).empresaId, relogio()),
          ),
          comprometidoPorInsumo(db(c), u(c).empresaId),
        ]);
        if ((comp.get(insumo) ?? 0) > (lib.get(insumo) ?? 0)) {
          await db(c)
            .prepare(
              `UPDATE producao_execucao_itens SET confirmado = 0, quantidade_usada_milesimos = NULL, confirmado_em = NULL
                WHERE empresa_id = ? AND execucao_id = ? AND tipo = 'ingrediente' AND ordem = ?`,
            )
            .bind(u(c).empresaId, e.id, ordem)
            .run();
          throw new ErroCentral(409, 'ESTOQUE_INSUFICIENTE');
        }
      }
      return c.json(await detalhe(c, await buscar(c)));
    },
  );

  app.post(
    '/api/producao/execucoes/:id/finalizar',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const e = await buscar(c);
      aberta(e);
      const b = await corpo(c, Finalizar);
      const agora = relogio();
      await db(c)
        .prepare(
          `UPDATE producao_execucoes SET
             ativo_ms = ativo_ms + CASE WHEN retomada_em IS NOT NULL THEN MAX(0, ? - retomada_em) ELSE 0 END,
             pausado_ms = pausado_ms + CASE WHEN pausa_desde IS NOT NULL THEN MAX(0, ? - pausa_desde) ELSE 0 END,
             retomada_em = NULL, pausa_desde = NULL, estado = 'finalizada', fim_em = ?,
             unidades_reais = ?, perdas_unidades = ?, observacoes = ?
           WHERE empresa_id = ? AND id = ? AND estado IN ('em_andamento', 'pausada')`,
        )
        .bind(
          agora,
          agora,
          agora,
          b.unidades_reais,
          b.perdas_unidades ?? null,
          b.observacoes ?? null,
          u(c).empresaId,
          e.id,
        )
        .run();
      return c.json(await detalhe(c, await buscar(c)));
    },
  );

  app.post(
    '/api/producao/execucoes/:id/cancelar',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const e = await buscar(c);
      aberta(e);
      const agora = relogio();
      await db(c)
        .prepare(
          `UPDATE producao_execucoes SET
             ativo_ms = ativo_ms + CASE WHEN retomada_em IS NOT NULL THEN MAX(0, ? - retomada_em) ELSE 0 END,
             pausado_ms = pausado_ms + CASE WHEN pausa_desde IS NOT NULL THEN MAX(0, ? - pausa_desde) ELSE 0 END,
             retomada_em = NULL, pausa_desde = NULL, estado = 'cancelada', fim_em = ?
           WHERE empresa_id = ? AND id = ? AND estado IN ('em_andamento', 'pausada')`,
        )
        .bind(agora, agora, agora, u(c).empresaId, e.id)
        .run();
      return c.json(await detalhe(c, await buscar(c)));
    },
  );
}
