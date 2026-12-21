import { resumoComercial } from '../hotmart/webhook';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Env } from '../config';
import type { Configuracao } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { fundadoraObrigatoria } from '../acesso/fundadora';
import { permitirTentativa } from '../acesso/limitador';
import { hashDe, novoId } from '../acesso/nucleo';
import { diaUTC } from '../agentes/consumo';

type Variaveis = { config: Configuracao; usuario: PrincipalUsuario };
type Amb = { Bindings: Env; Variables: Variaveis };
type C = Context<Amb>;

const TIPOS = ['bug', 'sugestao', 'reclamacao', 'duvida'] as const;
const STATUS = ['aberto', 'em_analise', 'respondido', 'resolvido', 'descartado'] as const;
const PRIORIDADES = ['baixa', 'normal', 'alta', 'urgente'] as const;

const ConferenciaDeIdentidade = z
  .object({
    verificacao: z.enum(['pessoalmente', 'contato_conhecido']),
    observacao: z.string().trim().max(120).optional(),
  })
  .strict();

const Novo = z
  .object({
    tipo: z.enum(TIPOS),
    titulo: z.string().trim().min(3).max(120),
    descricao: z.string().trim().min(1).max(4000),
  })
  .strict();
const Texto = z.object({ texto: z.string().trim().min(1).max(4000) }).strict();
const Responder = z
  .object({ texto: z.string().trim().min(1).max(4000), status: z.enum(STATUS).optional() })
  .strict();
const Classificar = z
  .object({ status: z.enum(STATUS).optional(), prioridade: z.enum(PRIORIDADES).optional() })
  .strict()
  .refine((b) => b.status !== undefined || b.prioridade !== undefined);
const Cota = z.object({ limite_neurons_dia: z.number().int().min(0).max(10000) }).strict();

const COLUNAS = `id, empresa_id, autor_id, tipo, titulo, descricao, status, prioridade, criado_em, atualizado_em`;

/**
 * Central de suporte (qualquer pessoa autenticada, só da PRÓPRIA empresa) e painel da Fundadora.
 * A Fundadora é decidida no servidor (`fundadoraObrigatoria`); para as demais as rotas administrativas
 * respondem 404 uniforme. O painel nunca devolve dados empresariais (pedidos, finanças, receitas):
 * só contagens, nomes de empresa, chamados enviados ao suporte e consumo de IA.
 */
export function registrarRotasAdministracao(
  app: Hono<Amb>,
  autenticado: MiddlewareHandler<Amb>,
  permissao: (p: Permissao) => MiddlewareHandler<Amb>,
  relogio: () => number,
): void {
  const db = (c: C) => c.env.DB;
  const u = (c: C) => c.get('usuario');
  const privado = (c: C) => c.header('cache-control', 'no-store');
  const corpo = async <T>(c: C, s: z.ZodType<T>): Promise<T | null> => {
    const r = s.safeParse(await c.req.json().catch(() => undefined));
    return r.success ? r.data : null;
  };
  const audit = (c: C, acao: string, entidade: string, id: string, motivo?: string) =>
    db(c)
      .prepare(
        `INSERT INTO auditoria (id, ocorrido_em, ator_tipo, ator_id, acao, entidade, entidade_id, fonte, motivo)
         VALUES (?, ?, 'usuario', ?, ?, ?, ?, 'suporte', ?)`,
      )
      .bind(novoId(), relogio(), u(c).id, acao, entidade, id, motivo ?? null)
      .run();

  // ---------- suporte: a pessoa e a própria empresa ----------
  app.post('/api/suporte/chamados', autenticado, permissao('sessao:ler'), async (c) => {
    privado(c);
    const b = await corpo(c, Novo);
    if (!b) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
    const agora = relogio();
    if (
      !(await permitirTentativa(db(c), {
        acao: 'chamado',
        origem: u(c).id,
        limite: 10,
        janelaMs: 3_600_000,
        agora,
      }))
    )
      return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
    const id = novoId();
    await db(c)
      .prepare(
        `INSERT INTO chamados (id, empresa_id, autor_id, tipo, titulo, descricao, criado_em, atualizado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, u(c).empresaId, u(c).id, b.tipo, b.titulo, b.descricao, agora, agora)
      .run();
    await audit(c, 'chamado.aberto', 'chamado', id);
    return c.json({ id }, 201);
  });

  app.get('/api/suporte/chamados', autenticado, permissao('sessao:ler'), async (c) => {
    privado(c);
    const r = await db(c)
      .prepare(
        `SELECT ${COLUNAS} FROM chamados WHERE empresa_id = ? ORDER BY atualizado_em DESC, id LIMIT 100`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ chamados: r.results });
  });

  const detalhe = async (c: C, id: string, empresaId: string | null) => {
    const ch = await db(c)
      .prepare(
        `SELECT ${COLUNAS} FROM chamados WHERE id = ? ${empresaId ? 'AND empresa_id = ?' : ''}`,
      )
      .bind(...(empresaId ? [id, empresaId] : [id]))
      .first();
    if (!ch) return null;
    const rs = await db(c)
      .prepare(
        `SELECT id, autoria, texto, criado_em FROM chamado_respostas WHERE chamado_id = ? ORDER BY criado_em, id`,
      )
      .bind(id)
      .all();
    return { ...ch, respostas: rs.results };
  };

  app.get('/api/suporte/chamados/:id', autenticado, permissao('sessao:ler'), async (c) => {
    privado(c);
    const d = await detalhe(c, c.req.param('id'), u(c).empresaId);
    return d ? c.json(d) : c.json({ erro: 'NAO_ENCONTRADO' }, 404);
  });

  app.post(
    '/api/suporte/chamados/:id/respostas',
    autenticado,
    permissao('sessao:ler'),
    async (c) => {
      privado(c);
      const b = await corpo(c, Texto);
      if (!b) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const agora = relogio();
      const id = c.req.param('id');
      const ch = await db(c)
        .prepare(`SELECT status FROM chamados WHERE id = ? AND empresa_id = ?`)
        .bind(id, u(c).empresaId)
        .first<{ status: string }>();
      if (!ch) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
      if (ch.status === 'resolvido' || ch.status === 'descartado')
        return c.json({ erro: 'CHAMADO_ENCERRADO' }, 409);
      await db(c).batch([
        db(c)
          .prepare(
            `INSERT INTO chamado_respostas (id, chamado_id, empresa_id, autor_id, autoria, texto, criado_em)
             VALUES (?, ?, ?, ?, 'usuario', ?, ?)`,
          )
          .bind(novoId(), id, u(c).empresaId, u(c).id, b.texto, agora),
        db(c)
          .prepare(
            `UPDATE chamados SET atualizado_em = ?, status = CASE WHEN status = 'respondido' THEN 'aberto' ELSE status END WHERE id = ? AND empresa_id = ?`,
          )
          .bind(agora, id, u(c).empresaId),
      ]);
      return c.json({ ok: true }, 201);
    },
  );

  // ---------- administração da Fundadora ----------
  // Comercial (Hotmart): só a Fundadora; `?teste=1` mostra SOMENTE os registros de teste. E-mails vêm mascarados.
  app.get(
    '/api/administracao/comercial',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      return c.json(await resumoComercial(db(c), c.req.query('teste') === '1', relogio()));
    },
  );

  app.get(
    '/api/administracao/resumo',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const dia = diaUTC(relogio());
      const [cont, ch, ia] = await Promise.all([
        db(c)
          .prepare(
            `SELECT (SELECT COUNT(*) FROM empresas WHERE ficticia = 0) AS empresas,
                    (SELECT COUNT(*) FROM usuarios WHERE ativo = 1) AS usuarios_ativos,
                    (SELECT COUNT(*) FROM usuarios WHERE ativo = 0) AS usuarios_inativos`,
          )
          .first(),
        db(c).prepare(`SELECT status, COUNT(*) AS n FROM chamados GROUP BY status`).all(),
        db(c)
          .prepare(
            `SELECT chamadas, neurons_reservados, neurons_estimados FROM agente_consumo_global WHERE dia = ?`,
          )
          .bind(dia)
          .first(),
      ]);
      return c.json({
        dia_utc: dia,
        ...cont,
        chamados_por_status: Object.fromEntries(
          (ch.results as { status: string; n: number }[]).map((x) => [x.status, x.n]),
        ),
        ia_hoje: ia ?? { chamadas: 0, neurons_reservados: 0, neurons_estimados: 0 },
      });
    },
  );

  // Métricas agregadas da plataforma (Fundadora). SÓ contagens e datas: nenhum dado empresarial
  // (pedidos, valores, clientes, conversas) é lido aqui. O que não é medido é dito como indisponível.
  app.get(
    '/api/administracao/metricas',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const agora = relogio();
      const DIA = 86_400_000;
      const desde30 = agora - 29 * DIA;
      const desde14 = diaUTC(agora - 13 * DIA);
      const [cad, usu, ia, resp, tab, ch30, funil, segs] = await Promise.all([
        db(c)
          .prepare(
            `SELECT u.criado_em FROM usuarios u JOIN empresas e ON e.id = u.empresa_id
              WHERE e.ficticia = 0 AND u.criado_em >= ?`,
          )
          .bind(desde30)
          .all(),
        db(c)
          .prepare(
            `SELECT u.id, u.perfil, u.ativo, u.autocadastro, u.criado_em, e.nome AS empresa,
                    (SELECT MAX(s.ultimo_uso_em) FROM sessoes_todas s WHERE s.usuario_id = u.id) AS ultimo_acesso_em,
                    (SELECT pedido_em FROM pedidos_redefinicao r WHERE r.usuario_id = u.id) AS pedido_redefinicao_em
               FROM usuarios u JOIN empresas e ON e.id = u.empresa_id
              WHERE e.ficticia = 0 ORDER BY u.criado_em DESC, u.id LIMIT 200`,
          )
          .all(),
        db(c)
          .prepare(
            `SELECT dia, chamadas, neurons_reservados, neurons_estimados
               FROM agente_consumo_global WHERE dia >= ? ORDER BY dia`,
          )
          .bind(desde14)
          .all(),
        db(c)
          .prepare(
            `SELECT guardiao, estado, COUNT(*) AS n, COALESCE(SUM(neurons_estimados), 0) AS neurons
               FROM agente_respostas WHERE criado_em >= ? GROUP BY guardiao, estado`,
          )
          .bind(agora - 7 * DIA)
          .all(),
        db(c)
          .prepare(`SELECT COUNT(*) AS n FROM tabula_rodadas WHERE criado_em >= ?`)
          .bind(agora - 7 * DIA)
          .first(),
        db(c)
          .prepare(`SELECT COUNT(*) AS n FROM chamados WHERE criado_em >= ?`)
          .bind(desde30)
          .first(),
        // Funil do cadastro em duas etapas: só contagens (etapa 1 = conta criada; etapa 2 = perfil concluído).
        db(c)
          .prepare(
            `SELECT COUNT(*) AS iniciados,
                    COALESCE(SUM(CASE WHEN p.concluido_em IS NOT NULL THEN 1 ELSE 0 END), 0) AS concluidos
               FROM usuarios u JOIN empresas e ON e.id = u.empresa_id
               LEFT JOIN empresa_perfil p ON p.empresa_id = u.empresa_id
              WHERE e.ficticia = 0 AND u.autocadastro = 1`,
          )
          .first(),
        db(c)
          .prepare(
            `SELECT j.value AS ramo, COUNT(*) AS n
               FROM empresa_perfil p JOIN empresas e ON e.id = p.empresa_id, json_each(p.ramos) j
              WHERE p.concluido_em IS NOT NULL AND e.ficticia = 0 GROUP BY j.value ORDER BY n DESC`,
          )
          .all(),
      ]);
      const f = (funil ?? { iniciados: 0, concluidos: 0 }) as {
        iniciados: number;
        concluidos: number;
      };
      const porDia = new Map<string, number>();
      for (const r of cad.results as { criado_em: number }[]) {
        const d = diaUTC(r.criado_em);
        porDia.set(d, (porDia.get(d) ?? 0) + 1);
      }
      const cadastros = Array.from({ length: 30 }, (_, i) => {
        const d = diaUTC(desde30 + i * DIA);
        return { dia: d, novos: porDia.get(d) ?? 0 };
      });
      const guardioes: Record<
        string,
        { respondidas: number; falhas: number; indisponiveis: number; neurons: number }
      > = {};
      for (const r of resp.results as {
        guardiao: string;
        estado: string;
        n: number;
        neurons: number;
      }[]) {
        const g = (guardioes[r.guardiao] ??= {
          respondidas: 0,
          falhas: 0,
          indisponiveis: 0,
          neurons: 0,
        });
        if (r.estado === 'respondida') g.respondidas += r.n;
        else if (r.estado === 'falhou') g.falhas += r.n;
        else if (r.estado === 'indisponivel') g.indisponiveis += r.n;
        g.neurons += r.neurons;
      }
      return c.json({
        gerado_em: agora,
        cadastros_30_dias: cadastros,
        usuarios: usu.results,
        ia_14_dias: ia.results,
        guardioes_7_dias: guardioes,
        tabula_rodadas_7_dias: (tab as { n: number } | null)?.n ?? 0,
        chamados_30_dias: (ch30 as { n: number } | null)?.n ?? 0,
        funil_cadastro: {
          iniciados: f.iniciados,
          concluidos: f.concluidos,
          pendentes: f.iniciados - f.concluidos,
          // Sem cadastros, a taxa não existe (nunca 0%).
          taxa_conclusao_pct:
            f.iniciados > 0 ? Math.round((f.concluidos / f.iniciados) * 100) : null,
        },
        segmentos: segs.results,
        // Honestidade: o que ainda não é medido pelo sistema.
        indisponivel: {
          erros_da_aplicacao: 'Sem registro de erros próprio; use os logs do Worker na Cloudflare.',
          backups: 'Rotina de backup ainda não executada; nenhum backup para monitorar.',
          saude_da_plataforma:
            'Sem verificação ativa; a Cloudflare mostra o estado do Worker e do D1.',
        },
      });
    },
  );

  app.get(
    '/api/administracao/empresas',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const dia = diaUTC(relogio());
      const r = await db(c)
        .prepare(
          `SELECT e.id, e.nome, e.tema, e.criado_em,
                  (SELECT COUNT(*) FROM usuarios x WHERE x.empresa_id = e.id AND x.ativo = 1) AS usuarios_ativos,
                  (SELECT COUNT(*) FROM chamados h WHERE h.empresa_id = e.id AND h.status IN ('aberto','em_analise')) AS chamados_abertos,
                  COALESCE((SELECT neurons_reservados FROM agente_consumo a WHERE a.empresa_id = e.id AND a.dia = ?), 0) AS neurons_hoje,
                  (SELECT limite_neurons_dia FROM ia_cotas_empresa q WHERE q.empresa_id = e.id) AS cota_neurons_dia
             FROM empresas e WHERE e.ficticia = 0 ORDER BY e.criado_em, e.id LIMIT 500`,
        )
        .bind(dia)
        .all();
      return c.json({ dia_utc: dia, empresas: r.results });
    },
  );

  app.post(
    '/api/administracao/empresas/:id/cota',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const b = await corpo(c, Cota);
      if (!b) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const id = c.req.param('id');
      const e = await db(c).prepare(`SELECT 1 AS ok FROM empresas WHERE id = ?`).bind(id).first();
      if (!e) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
      await db(c)
        .prepare(
          `INSERT INTO ia_cotas_empresa (empresa_id, limite_neurons_dia, definido_em, definido_por)
           VALUES (?, ?, ?, ?)
           ON CONFLICT (empresa_id) DO UPDATE SET limite_neurons_dia = excluded.limite_neurons_dia,
             definido_em = excluded.definido_em, definido_por = excluded.definido_por`,
        )
        .bind(id, b.limite_neurons_dia, relogio(), u(c).id)
        .run();
      await audit(c, 'ia.cota_definida', 'empresa', id);
      return c.json({ ok: true, limite_neurons_dia: b.limite_neurons_dia });
    },
  );

  app.get(
    '/api/administracao/chamados',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const st = c.req.query('status');
      if (st !== undefined && !(STATUS as readonly string[]).includes(st))
        return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const r = await db(c)
        .prepare(
          `SELECT h.id, h.tipo, h.titulo, h.status, h.prioridade, h.criado_em, h.atualizado_em, e.nome AS empresa
             FROM chamados h JOIN empresas e ON e.id = h.empresa_id
            ${st ? 'WHERE h.status = ?' : ''}
            ORDER BY CASE h.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
                     h.atualizado_em DESC, h.id LIMIT 200`,
        )
        .bind(...(st ? [st] : []))
        .all();
      return c.json({ chamados: r.results });
    },
  );

  app.get(
    '/api/administracao/chamados/:id',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const d = await detalhe(c, c.req.param('id'), null);
      return d ? c.json(d) : c.json({ erro: 'NAO_ENCONTRADO' }, 404);
    },
  );

  app.post(
    '/api/administracao/chamados/:id/responder',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const b = await corpo(c, Responder);
      if (!b) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const id = c.req.param('id');
      const ch = await db(c)
        .prepare(`SELECT empresa_id FROM chamados WHERE id = ?`)
        .bind(id)
        .first<{ empresa_id: string }>();
      if (!ch) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
      const agora = relogio();
      await db(c).batch([
        db(c)
          .prepare(
            `INSERT INTO chamado_respostas (id, chamado_id, empresa_id, autor_id, autoria, texto, criado_em)
             VALUES (?, ?, ?, ?, 'fundadora', ?, ?)`,
          )
          .bind(novoId(), id, ch.empresa_id, u(c).id, b.texto, agora),
        db(c)
          .prepare(`UPDATE chamados SET status = ?, atualizado_em = ? WHERE id = ?`)
          .bind(b.status ?? 'respondido', agora, id),
      ]);
      await audit(c, 'chamado.respondido', 'chamado', id);
      return c.json({ ok: true }, 201);
    },
  );

  app.post(
    '/api/administracao/chamados/:id/classificar',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      const b = await corpo(c, Classificar);
      if (!b) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const id = c.req.param('id');
      const r = await db(c)
        .prepare(
          `UPDATE chamados SET status = COALESCE(?, status), prioridade = COALESCE(?, prioridade), atualizado_em = ? WHERE id = ?`,
        )
        .bind(b.status ?? null, b.prioridade ?? null, relogio(), id)
        .run();
      if ((r.meta?.changes ?? 0) !== 1) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
      await audit(c, 'chamado.classificado', 'chamado', id);
      return c.json({ ok: true });
    },
  );

  // Redefinição ASSISTIDA de senha (sem e-mail): gera um código de uso único (30 min) para a pessoa,
  // que a Fundadora entrega fora do sistema. O código só aparece nesta resposta; no banco fica o hash.
  const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 símbolos: sem viés no sorteio
  app.post(
    '/api/administracao/usuarios/:id/codigo-redefinicao',
    autenticado,
    permissao('sessao:ler'),
    fundadoraObrigatoria,
    async (c) => {
      privado(c);
      // A emissão exige declarar como a identidade foi conferida; saber o e-mail, sozinho, não basta (fica na auditoria).
      const conferencia = await corpo(c, ConferenciaDeIdentidade);
      if (!conferencia) return c.json({ erro: 'REQUISICAO_INVALIDA' }, 400);
      const agora = relogio();
      if (
        !(await permitirTentativa(db(c), {
          acao: 'emitir-redefinicao',
          origem: u(c).id,
          limite: 10,
          janelaMs: 3_600_000,
          agora,
        }))
      )
        return c.json({ erro: 'MUITAS_TENTATIVAS' }, 429);
      const id = c.req.param('id');
      const alvo = await db(c)
        .prepare(
          `SELECT u.id FROM usuarios u
             JOIN credenciais_senha s ON s.usuario_id = u.id
            WHERE u.id = ? AND u.ativo = 1 AND u.id <> ?
              AND NOT EXISTS (SELECT 1 FROM fundadora f WHERE f.usuario_id = u.id)`,
        )
        .bind(id, u(c).id)
        .first<{ id: string }>();
      if (!alvo) return c.json({ erro: 'NAO_ENCONTRADO' }, 404);
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      const codigo = Array.from(bytes, (b) => ALFABETO[b & 31]).join('');
      await db(c)
        .prepare(
          `UPDATE redefinicoes_senha SET usado_em = ? WHERE usuario_id = ? AND usado_em IS NULL`,
        )
        .bind(agora, alvo.id)
        .run();
      await db(c)
        .prepare(
          `INSERT INTO redefinicoes_senha (id, usuario_id, token_hash, criado_por, criado_em, expira_em)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(novoId(), alvo.id, await hashDe(codigo), u(c).id, agora, agora + 30 * 60_000)
        .run();
      await db(c)
        .prepare(`DELETE FROM pedidos_redefinicao WHERE usuario_id = ?`)
        .bind(alvo.id)
        .run();
      await audit(
        c,
        'senha.redefinicao_emitida',
        'usuario',
        alvo.id,
        `identidade conferida: ${conferencia.verificacao}${conferencia.observacao ? ` — ${conferencia.observacao}` : ''}`,
      );
      return c.json({ codigo: codigo.replace(/(.{4})(?=.)/g, '$1-'), valido_por_minutos: 30 });
    },
  );
}
