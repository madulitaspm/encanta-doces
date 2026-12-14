import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Permissao } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import {
  naoEncontrado,
  podeNaSala,
  privado,
  type Ambiente,
  type C,
  type OpcoesApp,
} from '../conversas/servico';
import {
  avancarTabula,
  falasDaRodada,
  situacaoDaRodada,
  type RodadaTabula,
} from '../conversas/tabula';
import { resolverAgentes } from '../agentes/manipulador';

/**
 * Tábula coletiva: registro PERSISTENTE de cada rodada (participantes, respostas, falhas, síntese).
 * Sem permissão nova (`entradas:criar` para registrar, `entradas:ler` para consultar). Limites
 * no servidor: 1 a 7 participantes distintos (um por Guardião), no máximo 8 falas (7 + síntese),
 * 10 rodadas por pessoa por dia. Cada participante e cada fala só valem para as salas que o PERFIL
 * pode usar. O texto da fala é copiado pelo servidor de `agente_respostas` (conversa da própria
 * pessoa), nunca recebido do cliente. Rodadas são privadas: só quem as abriu as lê (404 uniforme).
 * Cada fala continua sendo uma conversa normal: consumo global e permissões do Conselho valem.
 */
const MAX_PARTICIPANTES = 7;
const MAX_RODADAS_DIA = 10;
const Abrir = z
  .object({
    pergunta: z.string().trim().min(1).max(1500),
    participantes: z.array(z.string().min(1).max(40)).min(1).max(MAX_PARTICIPANTES),
    sintese: z.boolean(),
  })
  .strict();
const Fala = z
  .object({
    sala: z.string().min(1).max(40),
    sintese: z.boolean().default(false),
    conversa_id: z.string().min(1).max(64).optional(),
    mensagem_id: z.string().min(1).max(64).optional(),
  })
  .strict();
const Avancar = z.object({ retomar: z.boolean().default(false) }).strict();
const Concluir = z.object({ estado: z.enum(['concluida', 'interrompida']) }).strict();

const corpo = async <T>(c: C, s: z.ZodType<T>): Promise<T> => {
  const r = s.safeParse(await c.req.json().catch(() => undefined));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 5) });
  return r.data;
};

export function registrarRotasTabula(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
  opcoes: OpcoesApp = {},
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  const minha = async (c: C) => {
    const r = await db(c)
      .prepare(
        `SELECT id, pergunta, participantes, com_sintese, estado, criado_em FROM tabula_rodadas WHERE empresa_id = ? AND id = ? AND autor_id = ?`,
      )
      .bind(u(c).empresaId, c.req.param('id'), u(c).id)
      .first<RodadaTabula>();
    if (!r) throw naoEncontrado();
    return r;
  };

  app.post('/api/tabula/rodadas', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const b = await corpo(c, Abrir);
    if (new Set(b.participantes).size !== b.participantes.length)
      throw new ErroCentral(400, 'PARTICIPANTE_REPETIDO');
    if (!b.participantes.every((s) => podeNaSala(u(c).perfil, s))) throw naoEncontrado();
    if (b.sintese && !podeNaSala(u(c).perfil, 'planner')) throw naoEncontrado();
    // Sem IA habilitada nenhuma reunião é aberta: antes ela ficava "em andamento" sem poder responder.
    if (!resolverAgentes(c.env, c.get('config'), opcoes.agentes))
      throw new ErroCentral(409, 'AGENTES_DESATIVADOS');
    const agora = relogio();
    const dia = await db(c)
      .prepare(
        `SELECT COUNT(*) AS n FROM tabula_rodadas WHERE empresa_id = ? AND autor_id = ? AND criado_em > ?`,
      )
      .bind(u(c).empresaId, u(c).id, agora - 86_400_000)
      .first<{ n: number }>();
    if ((dia?.n ?? 0) >= MAX_RODADAS_DIA) throw new ErroCentral(409, 'LIMITE_DE_RODADAS');
    const id = crypto.randomUUID();
    await db(c)
      .prepare(
        `INSERT INTO tabula_rodadas (id, empresa_id, autor_id, pergunta, participantes, com_sintese, estado, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, ?, ?, 'aberta', ?, ?)`,
      )
      .bind(
        id,
        u(c).empresaId,
        u(c).id,
        b.pergunta,
        JSON.stringify(b.participantes),
        b.sintese ? 1 : 0,
        agora,
        agora,
      )
      .run();
    return c.json({ id }, 201);
  });

  app.post(
    '/api/tabula/rodadas/:id/avancar',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const r = await minha(c);
      const b = await corpo(c, Avancar);
      if (!resolverAgentes(c.env, c.get('config'), opcoes.agentes))
        throw new ErroCentral(409, 'AGENTES_DESATIVADOS');
      return c.json(await avancarTabula(db(c), u(c), r, b.retomar === true, relogio()));
    },
  );

  app.post('/api/tabula/rodadas/:id/falas', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const r = await minha(c);
    if (r.estado !== 'aberta') throw new ErroCentral(409, 'RODADA_ENCERRADA');
    const b = await corpo(c, Fala);
    const participantes = JSON.parse(r.participantes) as string[];
    // Participante da rodada (ou o Sábio, só na síntese autorizada); nada fora da lista.
    const valida = b.sintese
      ? r.com_sintese === 1 && b.sala === 'planner'
      : participantes.includes(b.sala);
    if (!valida || !podeNaSala(u(c).perfil, b.sala)) throw naoEncontrado();
    if (
      await db(c)
        .prepare('SELECT 1 FROM tabula_etapas WHERE empresa_id = ? AND rodada_id = ? LIMIT 1')
        .bind(u(c).empresaId, r.id)
        .first()
    )
      throw new ErroCentral(409, 'RODADA_EM_PROCESSAMENTO');
    const existentes = await db(c)
      .prepare(
        `SELECT ordem, sala, sintese FROM tabula_falas WHERE empresa_id = ? AND rodada_id = ? ORDER BY ordem`,
      )
      .bind(u(c).empresaId, r.id)
      .all<{ ordem: number; sala: string; sintese: number }>();
    const falas = existentes.results;
    if (falas.length >= MAX_PARTICIPANTES + 1) throw new ErroCentral(409, 'LIMITE_DE_FALAS');
    if (falas.some((f) => f.sala === b.sala && f.sintese === (b.sintese ? 1 : 0)))
      throw new ErroCentral(409, 'FALA_REPETIDA');
    if (b.sintese && falas.filter((f) => f.sintese === 0).length === 0)
      throw new ErroCentral(409, 'SINTESE_SEM_FALAS');
    let estado = 'sem_resposta';
    let texto: string | null = null;
    if (b.conversa_id && b.mensagem_id) {
      // A resposta vem do banco, da conversa DA PRÓPRIA pessoa e da sala informada.
      const conv = await db(c)
        .prepare(
          `SELECT 1 AS x FROM mensagens m JOIN conversas k ON k.id = m.conversa_id AND k.empresa_id = m.empresa_id
            WHERE m.empresa_id = ? AND m.id = ? AND m.conversa_id = ? AND k.autor_id = ? AND k.sala = ?`,
        )
        .bind(u(c).empresaId, b.mensagem_id, b.conversa_id, u(c).id, b.sala)
        .first();
      if (!conv) throw naoEncontrado();
      const resp = (await db(c)
        .prepare(
          `SELECT estado, texto FROM agente_respostas WHERE empresa_id = ? AND mensagem_id = ?`,
        )
        .bind(u(c).empresaId, b.mensagem_id)
        .first<{ estado: string; texto: string | null }>()) ?? { estado: 'pendente', texto: null };
      estado = resp.estado === 'pendente' ? 'sem_resposta' : resp.estado;
      texto = resp.texto === null ? null : resp.texto.slice(0, 6000);
    }
    const ordem = falas.length + 1;
    await db(c)
      .prepare(
        `INSERT INTO tabula_falas (id, empresa_id, rodada_id, ordem, sala, sintese, conversa_id, mensagem_id, estado, texto, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        u(c).empresaId,
        r.id,
        ordem,
        b.sala,
        b.sintese ? 1 : 0,
        b.conversa_id ?? null,
        b.mensagem_id ?? null,
        estado,
        texto,
        relogio(),
      )
      .run();
    return c.json({ ordem, estado }, 201);
  });

  app.post(
    '/api/tabula/rodadas/:id/concluir',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const r = await minha(c);
      const b = await corpo(c, Concluir);
      if (r.estado !== 'aberta') throw new ErroCentral(409, 'RODADA_ENCERRADA');
      if (
        await db(c)
          .prepare('SELECT 1 FROM tabula_etapas WHERE empresa_id = ? AND rodada_id = ? LIMIT 1')
          .bind(u(c).empresaId, r.id)
          .first()
      )
        throw new ErroCentral(409, 'RODADA_EM_PROCESSAMENTO');
      await db(c)
        .prepare(
          `UPDATE tabula_rodadas SET estado = ?, atualizado_em = ? WHERE empresa_id = ? AND id = ?`,
        )
        .bind(b.estado, relogio(), u(c).empresaId, r.id)
        .run();
      return c.json({ ok: true });
    },
  );

  // Confirmação de leitura: só grava que a pessoa leu a fala. NÃO chama a IA nem avança processamento.
  app.post(
    '/api/tabula/rodadas/:id/falas/:ordem/lida',
    autenticado,
    permissao('entradas:criar'),
    async (c) => {
      privado(c);
      const r = await minha(c);
      const ordem = Number(c.req.param('ordem'));
      if (!Number.isInteger(ordem) || ordem < 1 || ordem > 8) throw naoEncontrado();
      const res = await db(c)
        .prepare(
          `INSERT OR IGNORE INTO tabula_leituras (empresa_id, rodada_id, ordem, lida_em)
           SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM tabula_falas WHERE empresa_id = ? AND rodada_id = ? AND ordem = ?)`,
        )
        .bind(u(c).empresaId, r.id, ordem, relogio(), u(c).empresaId, r.id, ordem)
        .run();
      const existe = await db(c)
        .prepare(
          `SELECT 1 AS x FROM tabula_leituras WHERE empresa_id = ? AND rodada_id = ? AND ordem = ?`,
        )
        .bind(u(c).empresaId, r.id, ordem)
        .first();
      if (!existe) throw naoEncontrado();
      return c.json({ ok: true, nova: (res.meta?.changes ?? 0) === 1 });
    },
  );

  app.get('/api/tabula/rodadas', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const r = await db(c)
      .prepare(
        `SELECT id, pergunta, participantes, com_sintese, estado, criado_em FROM tabula_rodadas WHERE empresa_id = ? AND autor_id = ? ORDER BY criado_em DESC LIMIT 50`,
      )
      .bind(u(c).empresaId, u(c).id)
      .all();
    return c.json({ rodadas: r.results });
  });

  app.get('/api/tabula/rodadas/:id', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const r = await minha(c);
    const falas = await falasDaRodada(db(c), u(c).empresaId, r.id);
    const situacao = await situacaoDaRodada(db(c), u(c).empresaId, r);
    // Falas de sala que o perfil não pode mais usar ficam ocultas (sem texto).
    return c.json({
      ...r,
      // Estado REAL de cada Guardião (aguardando, pensando, pronta, falhou) e falas já lidas.
      estados: situacao.estados,
      leituras: situacao.leituras,
      participantes: JSON.parse(r.participantes) as string[],
      falas: falas.map((x) =>
        podeNaSala(u(c).perfil, x.sala)
          ? x
          : {
              ...x,
              texto: null,
              conversa_id: null,
              mensagem_id: null,
              estado: 'oculta',
              fontes: [],
              proposta_encaminhada: false,
            },
      ),
    });
  });
}
