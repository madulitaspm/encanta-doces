import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { GUARDIOES } from '@encanta/guardians';
import type { Permissao } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { registrarEntrada } from '../entradas/servico';
import {
  liberarLeituraDeTerceiros,
  naoEncontrado,
  podeNaSala,
  privado,
  salasDoPerfil,
  situacaoDaEntrada,
  type Ambiente,
  type C,
  type OpcoesApp,
} from '../conversas/servico';
import { fatiar, lerPagina } from './paginacao';

/**
 * Rotas da Fase 03E: Conselho dos Guardiões (conversas por autoria, C5) e revisão da trilha de
 * leitura (C6). Sem permissões novas: `entradas:criar`/`entradas:ler` (C11: Atendimento e
 * Marketing seguem negados) e `auditoria:ler` (proprietária). A IA é a SIMULADA existente: o texto
 * vira uma entrada comum, interpretada só por fixtures, e todo efeito passa pela Central.
 */
const CorpoConversa = z.object({ sala: z.string().min(1).max(40) }).strict();
const CorpoMensagem = z
  .object({
    texto: z.string().trim().min(1).max(4000),
    chave_idempotencia: z.string().trim().min(8).max(60).optional(),
  })
  .strict();

const corpo = async <T>(c: C, schema: z.ZodType<T>): Promise<T> => {
  const r = schema.safeParse(await c.req.json().catch(() => undefined));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 10) });
  return r.data;
};

export function registrarRotas03E(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
  opcoes: OpcoesApp = {},
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/conselho/salas', autenticado, permissao('entradas:ler'), (c) => {
    privado(c);
    return c.json({
      salas: salasDoPerfil(u(c).perfil).map((id) => ({ id, nome: GUARDIOES[id].titulo })),
    });
  });

  app.post('/api/conversas', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, CorpoConversa);
    // Sala inexistente ou fora do perfil: o mesmo 404 (não revela quais salas existem).
    if (!podeNaSala(u(c).perfil, b.sala)) throw naoEncontrado();
    const id = crypto.randomUUID();
    const agora = relogio();
    await db(c)
      .prepare(
        `INSERT INTO conversas (id, empresa_id, sala, autor_id, criado_em) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(id, u(c).empresaId, b.sala, u(c).id, agora)
      .run();
    return c.json({ id, sala: b.sala, criado_em: agora }, 201);
  });

  app.get('/api/conversas', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const pg = lerPagina(c, { padrao: 50, maximo: 100, partesDoCursor: 2 });
    const [cEm, cId] = pg.cursor ?? [null, null];
    const r = await db(c)
      .prepare(
        `SELECT c.id, c.sala, c.criado_em,
                (SELECT COUNT(*) FROM mensagens m WHERE m.empresa_id = c.empresa_id AND m.conversa_id = c.id) AS total_mensagens
           FROM conversas c
          WHERE c.empresa_id = ?1 AND c.autor_id = ?2
            AND (?3 IS NULL OR c.criado_em < CAST(?3 AS INTEGER) OR (c.criado_em = CAST(?3 AS INTEGER) AND c.id > ?4))
          ORDER BY c.criado_em DESC, c.id LIMIT ?5`,
      )
      .bind(u(c).empresaId, u(c).id, cEm, cId, pg.limite + 1)
      .all<{ id: string; sala: string; criado_em: number; total_mensagens: number }>();
    const { itens, proximo_cursor } = fatiar(r.results, pg.limite, (x) => [
      String(x.criado_em),
      x.id,
    ]);
    return c.json({
      // `oculta`: a sala deixou de ser permitida ao perfil; o conteúdo não é mais entregue.
      conversas: itens.map((x) => ({ ...x, oculta: !podeNaSala(u(c).perfil, x.sala) })),
      proximo_cursor,
    });
  });

  app.get('/api/conversas/:id', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const conv = await db(c)
      .prepare(
        `SELECT id, sala, autor_id, criado_em FROM conversas WHERE empresa_id = ? AND id = ?`,
      )
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ id: string; sala: string; autor_id: string; criado_em: number }>();
    if (!conv) throw naoEncontrado();
    if (conv.autor_id !== u(c).id)
      await liberarLeituraDeTerceiros(
        c,
        opcoes,
        { tipo: 'conversa', id: conv.id, autorId: conv.autor_id },
        relogio(),
      );
    // Permissão removida: a conversa continua sendo dela, mas o conteúdo fica oculto.
    const oculta = conv.autor_id === u(c).id && !podeNaSala(u(c).perfil, conv.sala);
    const ms = await db(c)
      .prepare(
        `SELECT id, conteudo, entrada_id, criado_em FROM mensagens WHERE empresa_id = ? AND conversa_id = ? ORDER BY criado_em, id LIMIT 200`,
      )
      .bind(u(c).empresaId, conv.id)
      .all<{ id: string; conteudo: string; entrada_id: string | null; criado_em: number }>();
    const mensagens = [];
    for (const m of ms.results) {
      const s =
        !oculta && m.entrada_id
          ? await situacaoDaEntrada(db(c), u(c).empresaId, m.entrada_id, u(c).perfil)
          : null;
      mensagens.push({
        id: m.id,
        criado_em: m.criado_em,
        conteudo: oculta ? null : m.conteudo,
        conteudo_oculto: oculta,
        entrada: s,
      });
    }
    return c.json({
      conversa: { id: conv.id, sala: conv.sala, criado_em: conv.criado_em, oculta },
      mensagens,
    });
  });

  app.post('/api/conversas/:id/mensagens', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, CorpoMensagem);
    const conv = await db(c)
      .prepare(`SELECT id, sala, autor_id FROM conversas WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, c.req.param('id'))
      .first<{ id: string; sala: string; autor_id: string }>();
    // Só a autora/o autor escreve; sala fora do perfil também é 404 (uniforme).
    if (!conv || conv.autor_id !== u(c).id || !podeNaSala(u(c).perfil, conv.sala))
      throw naoEncontrado();
    if (b.chave_idempotencia) {
      const antes = await db(c)
        .prepare(
          `SELECT id, entrada_id FROM mensagens WHERE empresa_id = ? AND conversa_id = ? AND chave_idempotencia = ?`,
        )
        .bind(u(c).empresaId, conv.id, b.chave_idempotencia)
        .first<{ id: string; entrada_id: string | null }>();
      if (antes)
        return c.json({ mensagem_id: antes.id, entrada_id: antes.entrada_id, reenvio: true }, 200);
    }
    const agora = relogio();
    const e = await registrarEntrada(
      db(c),
      u(c),
      {
        tipo: 'texto',
        texto: b.texto,
        ...(b.chave_idempotencia
          ? { chave_idempotencia: `${conv.id}:${b.chave_idempotencia}` }
          : {}),
      },
      agora,
    );
    const id = crypto.randomUUID();
    await db(c)
      .prepare(
        `INSERT INTO mensagens (id, empresa_id, conversa_id, autor_id, conteudo, entrada_id, chave_idempotencia, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        u(c).empresaId,
        conv.id,
        u(c).id,
        b.texto,
        e.entrada_id,
        b.chave_idempotencia ?? null,
        agora,
      )
      .run();
    return c.json({ mensagem_id: id, entrada_id: e.entrada_id, reenvio: false }, 202);
  });

  // C6: revisão da trilha de leitura pela proprietária (só ids; nunca o conteúdo lido).
  app.get('/api/auditoria/leituras', autenticado, permissao('auditoria:ler'), async (c) => {
    privado(c);
    const r = await db(c)
      .prepare(
        `SELECT id, leitor_id, alvo_tipo, alvo_id, autor_id, ocorrido_em FROM auditoria_leituras WHERE empresa_id = ? ORDER BY ocorrido_em DESC, id LIMIT 100`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ leituras: r.results });
  });
}
