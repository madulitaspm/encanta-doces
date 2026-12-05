import { calcularRendimento, POLITICA_PROVISORIA } from '@encanta/domain';
import { IDS_GUARDIOES } from '@encanta/guardians';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { aprovarConjunto, decidir, retomarExecucao } from '../central/decisoes';
import { ErroCentral } from '../central/tipos';
import { registrarEntrada } from '../entradas/servico';
import { calcularFicha, versaoCalculavelDoBanco } from '../fichas/calculo';
import { MemoriaEmpresa } from '../memoria/memoria';
import { fatiar, lerPagina } from './paginacao';
import {
  liberarLeituraDeTerceiros,
  naoEncontrado,
  privado,
  situacaoDaEntrada,
  type OpcoesApp,
} from '../conversas/servico';

/**
 * Rotas da Fase 02A. Empresa e usuário SEMPRE do contexto autenticado; IDs de outra
 * empresa respondem 404 (sem revelar existência). Uma única Central canônica (/api/aprovacoes)
 * para os ambientes Planner e Conselho (Q11).
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

const Versao = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const CorpoEntrada = z
  .object({
    tipo: z.enum(['estruturada', 'texto']),
    conteudo: z.unknown().optional(),
    texto: z.string().max(20_000).optional(),
    chave_idempotencia: z.string().trim().min(8).max(100).optional(),
  })
  .strict();
const CorpoDecisao = z
  .object({
    acao: z.enum(['aprovar', 'rejeitar', 'adiar', 'revisar', 'retomar', 'manter_preco']),
    versao: Versao,
    motivo: z.string().trim().max(1_000).optional(),
  })
  .strict();
const CorpoLote = z
  .object({
    propostas: z
      .array(z.object({ id: z.string().min(1).max(64), versao: Versao }).strict())
      .min(1)
      .max(100),
    motivo: z.string().trim().max(1_000).optional(),
  })
  .strict();
const CorpoCorrecao = z
  .object({
    conteudo: z.unknown(),
    versoes: z.record(Versao),
    chave_idempotencia: z.string().trim().min(8).max(100).optional(),
  })
  .strict();
const CorpoRendimento = z
  .object({
    versao_id: z.string().min(1).max(64),
    unidades: z.number().int().positive().max(1_000_000),
    somente_receitas_inteiras: z.boolean().optional(),
  })
  .strict();

async function corpo<T>(c: C, schema: z.ZodType<T>): Promise<T> {
  const r = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 10) });
  return r.data;
}

const jsonSeguro = (v: unknown) =>
  JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
const parse = (s: unknown) => (typeof s === 'string' ? JSON.parse(s) : s);

export function registrarRotas02A(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
  opcoes: OpcoesApp = {},
) {
  const u = (c: C) => c.get('usuario');
  const memoria = (c: C) => new MemoriaEmpresa(c.env.DB, u(c).empresaId);

  // ---------- entradas ----------
  app.post('/api/entradas', autenticado, permissao('entradas:criar'), async (c) => {
    const b = await corpo(c, CorpoEntrada);
    const r = await registrarEntrada(
      c.env.DB,
      u(c),
      {
        tipo: b.tipo,
        conteudo: b.conteudo,
        ...(b.texto !== undefined ? { texto: b.texto } : {}),
        ...(b.chave_idempotencia ? { chave_idempotencia: b.chave_idempotencia } : {}),
      },
      relogio(),
    );
    return c.json(r, r.reenvio ? 200 : 202);
  });

  app.get('/api/entradas/:id', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    // C7/N3: entrada de TERCEIROS não é lida por ninguém (nem pela proprietária) sem a trilha de
    // leitura funcional; inexistente, de outra empresa e de outra pessoa dão o MESMO 404.
    const dono = await c.env.DB.prepare(
      `SELECT autor_id FROM entradas WHERE empresa_id = ? AND id = ?`,
    )
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ autor_id: string }>();
    if (!dono) throw naoEncontrado();
    if (dono.autor_id !== u(c).id)
      await liberarLeituraDeTerceiros(
        c,
        opcoes,
        { tipo: 'entrada', id: c.req.param('id'), autorId: dono.autor_id },
        relogio(),
      );
    const s = await situacaoDaEntrada(c.env.DB, u(c).empresaId, c.req.param('id'), u(c).perfil);
    if (!s) throw naoEncontrado();
    return c.json(s);
  });

  // ---------- memória (leitura sem IA) ----------
  app.get('/api/memoria/insumos', autenticado, permissao('memoria:ler'), async (c) =>
    c.json({ insumos: await memoria(c).listarInsumos(c.req.query('busca')) }),
  );
  app.get('/api/memoria/insumos/:id', autenticado, permissao('memoria:ler'), async (c) => {
    const m = memoria(c);
    const i = await m.insumoPorId(c.req.param('id'));
    if (!i) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    // Histórico de custos: só a proprietária. As leituras de custo que Produção precisa (ficha
    // técnica) são feitas DENTRO do servidor pela operação `ficha_tecnica` (C1), nunca por esta rota.
    const completo = u(c).perfil === 'proprietaria';
    return c.json({
      insumo: i,
      aliases: await m.aliasesDoInsumo(i.id),
      ...(completo ? { historico_precos: await m.historicoPrecos(i.id) } : {}),
    });
  });
  app.get('/api/memoria/receitas', autenticado, permissao('receitas:ler'), async (c) =>
    c.json({ receitas: await memoria(c).listarReceitas(c.req.query('busca')) }),
  );
  // Cardápio (SOMENTE LEITURA): produtos e preço de venda vigente, pela permissão EXISTENTE `cardapio:ler`.
  // O preço sai só para quem o filtro de saída permite (a proprietária); outros perfis recebem os nomes.
  app.get('/api/memoria/produtos', autenticado, permissao('cardapio:ler'), async (c) =>
    c.json({ produtos: await memoria(c).listarProdutos(c.req.query('busca')) }),
  );
  app.get('/api/memoria/receitas/:id', autenticado, permissao('receitas:ler'), async (c) => {
    const m = memoria(c);
    const r = await m.receitaPorId(c.req.param('id'));
    if (!r) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const versoes = [];
    for (const v of await m.versoesDaReceita(r.id))
      versoes.push({
        ...v,
        itens: await m.itensDaVersao(v.id),
        fichas: (await m.fichasDaVersao(v.id)).map((f) => ({
          ...f,
          faltantes: parse(f.faltantes),
          premissas: parse(f.premissas),
          componentes: parse(f.componentes),
        })),
      });
    const produtoPreco = r.produto_id ? await m.precoVigenteProduto(r.produto_id) : null;
    return c.json({ receita: r, preco_vigente_centavos: produtoPreco, versoes });
  });

  // ---------- cálculos (sem gravação) ----------
  app.post('/api/calculos/rendimento', autenticado, permissao('receitas:ler'), async (c) => {
    const b = await corpo(c, CorpoRendimento);
    const m = memoria(c);
    const v = await m.versao(b.versao_id);
    if (!v) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    if (v.rendimento_unidades === null) throw new ErroCentral(422, 'RENDIMENTO_A_CONFIRMAR');
    const itens = (await m.itensDaVersao(v.id)).map((i) => ({
      insumoId: i.insumo_id,
      dimensao: i.dimensao,
      quantidadeMilesimos: BigInt(i.quantidade_milesimos),
    }));
    const plano = calcularRendimento(
      itens,
      v.rendimento_unidades,
      b.unidades,
      POLITICA_PROVISORIA,
      { somenteReceitasInteiras: b.somente_receitas_inteiras ?? false },
    );
    return c.json(jsonSeguro({ plano, politica_arredondamento: 'PROVISORIA' }));
  });
  app.post('/api/calculos/ficha', autenticado, permissao('receitas:ler'), async (c) => {
    const b = await corpo(c, z.object({ versao_id: z.string().min(1).max(64) }).strict());
    const m = memoria(c);
    const v = await m.versao(b.versao_id);
    if (!v) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const ficha = await calcularFicha(m, versaoCalculavelDoBanco(v, await m.itensDaVersao(v.id)));
    return c.json({ simulacao_sem_gravacao: true, ficha });
  });

  // ---------- Central de Aprovações (única) ----------
  app.get('/api/aprovacoes', autenticado, permissao('aprovacoes:ler'), async (c) => {
    const estado = c.req.query('estado') ?? null;
    // Filtro por guardião: só ids conhecidos; a rota segue exigindo `aprovacoes:ler` e a empresa vem do usuário.
    const guardiao = c.req.query('guardiao') ?? null;
    if (guardiao !== null && !(IDS_GUARDIOES as readonly string[]).includes(guardiao))
      throw new ErroCentral(400, 'GUARDIAO_INVALIDO');
    const pg = lerPagina(c, { padrao: 200, maximo: 200, partesDoCursor: 2 });
    const [cursorEm, cursorId] = pg.cursor ?? [null, null];
    const empresa = u(c).empresaId;
    const [r, total] = await Promise.all([
      c.env.DB.prepare(
        `SELECT p.id, p.grupo_id, p.agente_id, p.action_type, p.objeto_tipo, p.objeto_id, p.estado_decisao, p.estado_execucao,
                p.versao, p.individual, p.bloqueios, g.titulo, p.criado_em AS pos_criado_em
           FROM propostas p JOIN grupos_aprovacao g ON g.id = p.grupo_id AND g.empresa_id = p.empresa_id
          WHERE p.empresa_id = ?1 AND (?2 IS NULL OR p.estado_decisao = ?2) AND (?3 IS NULL OR p.agente_id = ?3)
            AND (?4 IS NULL OR p.criado_em < CAST(?4 AS INTEGER) OR (p.criado_em = CAST(?4 AS INTEGER) AND p.id > ?5))
          ORDER BY p.criado_em DESC, p.id LIMIT ?6`,
      )
        .bind(empresa, estado, guardiao, cursorEm, cursorId, pg.limite + 1)
        .all<Record<string, unknown>>(),
      c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM propostas p WHERE p.empresa_id = ?1 AND (?2 IS NULL OR p.estado_decisao = ?2) AND (?3 IS NULL OR p.agente_id = ?3)`,
      )
        .bind(empresa, estado, guardiao)
        .first<{ n: number }>(),
    ]);
    const { itens, proximo_cursor } = fatiar(r.results, pg.limite, (p) => [
      String(p['pos_criado_em']),
      String(p['id']),
    ]);
    return c.json({
      propostas: itens.map(({ pos_criado_em: _pos, ...p }) => ({
        ...p,
        bloqueios: parse(p['bloqueios']),
      })),
      total: total?.n ?? 0,
      limite: pg.limite,
      proximo_cursor,
    });
  });
  app.get('/api/aprovacoes/grupos/:id', autenticado, permissao('aprovacoes:ler'), async (c) => {
    const emp = u(c).empresaId;
    const g = await c.env.DB.prepare(
      `SELECT * FROM grupos_aprovacao WHERE empresa_id = ? AND id = ?`,
    )
      .bind(emp, c.req.param('id'))
      .first<Record<string, unknown>>();
    if (!g) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const ps = await c.env.DB.prepare(
      `SELECT * FROM propostas WHERE empresa_id = ? AND grupo_id = ? ORDER BY criado_em, id`,
    )
      .bind(emp, g.id)
      .all<Record<string, unknown>>();
    const deps = await c.env.DB.prepare(
      `SELECT proposta_id, depende_de_id, inseparavel FROM proposta_dependencias WHERE empresa_id = ? AND proposta_id IN (SELECT id FROM propostas WHERE empresa_id = ? AND grupo_id = ?)`,
    )
      .bind(emp, emp, g.id)
      .all();
    return c.json({
      grupo: { ...g, perguntas: parse(g.perguntas) },
      propostas: ps.results.map((p) => ({
        ...p,
        payload: parse(p.payload),
        antes: parse(p.antes),
        depois: parse(p.depois),
        bloqueios: parse(p.bloqueios),
        faltantes: parse(p.faltantes),
      })),
      dependencias: deps.results,
    });
  });
  app.get('/api/aprovacoes/propostas/:id', autenticado, permissao('aprovacoes:ler'), async (c) => {
    const emp = u(c).empresaId;
    const p = await c.env.DB.prepare(`SELECT * FROM propostas WHERE empresa_id = ? AND id = ?`)
      .bind(emp, c.req.param('id'))
      .first<Record<string, unknown>>();
    if (!p) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const efeitos = await c.env.DB.prepare(
      `SELECT id, ordem, etapa, tipo, obrigatorio, excluivel, estado, concluido_em FROM proposta_efeitos WHERE empresa_id = ? AND proposta_id = ? ORDER BY ordem`,
    )
      .bind(emp, p.id)
      .all();
    const decisoes = await c.env.DB.prepare(
      `SELECT acao, usuario_id, versao_proposta, motivo, lote_id, criado_em FROM decisoes WHERE empresa_id = ? AND proposta_id = ? ORDER BY criado_em`,
    )
      .bind(emp, p.id)
      .all();
    const consultas = await c.env.DB.prepare(
      `SELECT DISTINCT consulta.nome, consulta.tipo
        FROM propostas alvo
        JOIN grupos_aprovacao grupo ON grupo.id = alvo.grupo_id AND grupo.empresa_id = alvo.empresa_id
        JOIN agente_chamadas envio ON envio.empresa_id = grupo.empresa_id AND envio.entrada_id = grupo.entrada_id
          AND envio.tipo = 'proposta' AND envio.estado = 'ok'
        JOIN agente_chamadas consulta ON consulta.empresa_id = envio.empresa_id
          AND consulta.resposta_id = envio.resposta_id AND consulta.ordem < envio.ordem
        WHERE alvo.empresa_id = ? AND alvo.id = ? AND consulta.estado = 'ok'
          AND consulta.tipo IN ('ferramenta', 'guardiao')
        ORDER BY consulta.tipo, consulta.nome LIMIT 20`,
    )
      .bind(emp, p.id)
      .all<{ nome: string; tipo: string }>();
    return c.json({
      proposta: {
        ...p,
        payload: parse(p.payload),
        antes: parse(p.antes),
        depois: parse(p.depois),
        bloqueios: parse(p.bloqueios),
        faltantes: parse(p.faltantes),
      },
      efeitos: efeitos.results,
      consultas_anteriores: consultas.results,
      decisoes: decisoes.results,
    });
  });
  app.post(
    '/api/aprovacoes/propostas/:id/decisao',
    autenticado,
    permissao('aprovacoes:decidir'),
    async (c) => {
      const b = await corpo(c, CorpoDecisao);
      // Rejeitar sem motivo é recusado no servidor (decisão da proprietária; a tela também exige).
      if (b.acao === 'rejeitar' && !b.motivo)
        throw new ErroCentral(400, 'MOTIVO_OBRIGATORIO', { campo: 'motivo' });
      return c.json(await decidir(c.env.DB, u(c), c.req.param('id'), b, relogio()));
    },
  );
  app.post('/api/aprovacoes/lote', autenticado, permissao('aprovacoes:decidir'), async (c) => {
    const b = await corpo(c, CorpoLote);
    return c.json(
      await aprovarConjunto(c.env.DB, u(c), b.propostas, {
        acao: 'aprovar',
        motivo: b.motivo,
        emLote: true,
        agora: relogio(),
      }),
    );
  });
  app.post(
    '/api/aprovacoes/grupos/:id/correcao',
    autenticado,
    permissao('aprovacoes:decidir'),
    async (c) => {
      const b = await corpo(c, CorpoCorrecao);
      const g = await c.env.DB.prepare(
        `SELECT id FROM grupos_aprovacao WHERE empresa_id = ? AND id = ?`,
      )
        .bind(u(c).empresaId, c.req.param('id'))
        .first();
      if (!g) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const r = await registrarEntrada(
        c.env.DB,
        u(c),
        {
          tipo: 'estruturada',
          conteudo: b.conteudo,
          corrige: { grupoId: c.req.param('id'), versoes: b.versoes },
          ...(b.chave_idempotencia ? { chave_idempotencia: b.chave_idempotencia } : {}),
        },
        relogio(),
      );
      return c.json(r, 202);
    },
  );
  app.post(
    '/api/aprovacoes/propostas/:id/execucao/retomar',
    autenticado,
    permissao('aprovacoes:decidir'),
    async (c) => c.json(await retomarExecucao(c.env.DB, u(c), c.req.param('id'), relogio()), 202),
  );
}
