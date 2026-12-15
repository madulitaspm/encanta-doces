import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { resolverAgentes } from '../agentes/manipulador';
import {
  conversorDoWorkersAI,
  excluir,
  listar,
  nomeSeguro,
  obter,
  receber,
  trechosDoAnexo,
  vinculoValido,
  type Conversor,
} from '../anexos/servico';
import { LIMITE_BYTES } from '../anexos/extracao';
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

/**
 * Anexos (fase 1): PDF, TXT e CSV. O arquivo original NÃO é guardado — só o texto extraído, em D1,
 * por empresa e por vínculo (conversa, rodada da Tábula ou importação do Livro de Encantamentos).
 * Sem permissão nova: `entradas:criar` envia e exclui; `entradas:ler` consulta. Tudo é privado da
 * pessoa que enviou (404 uniforme). O conteúdo é DADO para os Guardiões, nunca instrução.
 */
const Consulta = z
  .object({
    vinculo: z.enum(['conversa', 'rodada', 'livro']),
    id: z.string().min(1).max(80),
  })
  .strict();
const Envio = Consulta.extend({
  nome: z.string().min(1).max(300),
  paginas: z.coerce.number().int().min(1).max(500).optional(),
}).strict();

const consulta = <T>(c: C, s: z.ZodType<T>): T => {
  const r = s.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
  if (!r.success)
    throw new ErroCentral(400, 'ENTRADA_INVALIDA', { problemas: r.error.issues.slice(0, 5) });
  return r.data;
};

export function registrarRotasAnexos(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
  opcoes: OpcoesApp = {},
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;
  const conversor = (c: C): Conversor | null =>
    opcoes.conversor ??
    (resolverAgentes(c.env, c.get('config'), opcoes.agentes)
      ? conversorDoWorkersAI(c.env.AI)
      : null);
  const salaOk = (c: C) => (sala: string) => podeNaSala(u(c).perfil, sala);

  app.post('/api/anexos', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const q = consulta(c, Envio);
    const declarado = Number(c.req.header('content-length') ?? '0');
    if (declarado > LIMITE_BYTES)
      throw new ErroCentral(422, 'GRANDE_DEMAIS', { motivo: 'O arquivo passa de 10 MB.' });
    if (!(await vinculoValido(db(c), u(c).empresaId, u(c).id, q.vinculo, q.id, salaOk(c))))
      throw naoEncontrado();
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const anexo = await receber(
      {
        db: db(c),
        empresaId: u(c).empresaId,
        usuarioId: u(c).id,
        agora: relogio(),
        conversor: conversor(c),
      },
      {
        vinculo: q.vinculo,
        vinculoId: q.id,
        nome: nomeSeguro(q.nome),
        bytes,
        paginasDeclaradas: q.paginas ?? null,
      },
    );
    return c.json(anexo, 201);
  });

  app.get('/api/anexos', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const q = consulta(c, Consulta);
    if (!(await vinculoValido(db(c), u(c).empresaId, u(c).id, q.vinculo, q.id, salaOk(c))))
      throw naoEncontrado();
    return c.json({ anexos: await listar(db(c), u(c).empresaId, q.vinculo, q.id) });
  });

  app.get('/api/anexos/:id', autenticado, permissao('entradas:ler'), async (c) => {
    privado(c);
    const a = await obter(db(c), u(c).empresaId, c.req.param('id'));
    if (!a || a.autorId !== u(c).id) throw naoEncontrado();
    return c.json({
      ...a.anexo,
      trechos_texto: await trechosDoAnexo(db(c), u(c).empresaId, a.anexo.id),
    });
  });

  app.post('/api/anexos/:id/excluir', autenticado, permissao('entradas:criar'), async (c) => {
    privado(c);
    const ok = await excluir(
      {
        db: db(c),
        empresaId: u(c).empresaId,
        usuarioId: u(c).id,
        agora: relogio(),
        conversor: null,
      },
      c.req.param('id'),
    );
    if (!ok) throw naoEncontrado();
    return c.json({ ok: true });
  });
}
