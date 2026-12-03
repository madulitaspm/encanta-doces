import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { fusoDaEmpresa } from '../central/consultas';
import { ErroCentral } from '../central/tipos';
import { apurarMetas } from '../metas/servico';

/**
 * Rotas de LEITURA de conteúdo (calendário editorial, campanhas, histórico) e metas/conquistas.
 * Nada é publicado nem enviado; a escrita só existe pela Central de aprovações.
 * Conteúdo: `conteudo:ler`. Metas (valores financeiros): `financeiro:ler` (só a proprietária).
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

export function registrarRotasConclusao(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/conteudos', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, versao, criado_em, atualizado_em
           FROM conteudos WHERE empresa_id = ? ORDER BY CASE WHEN data_prevista IS NULL THEN 1 ELSE 0 END, data_prevista, titulo LIMIT 500`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ conteudos: r.results });
  });

  /**
   * Gestão de usuários (área da proprietária): lista os usuários da PRÓPRIA empresa, com perfil e
   * situação de acesso. Usa a autorização administrativa EXISTENTE `configuracoes:alterar`
   * (só a proprietária), verificada aqui no servidor. Não devolve dados de clientes, tokens,
   * hashes nem chaves: só contagens e datas. Convidar e revogar usam as rotas /api/acesso/*.
   */
  app.get('/api/acesso/usuarios', autenticado, permissao('configuracoes:alterar'), async (c) => {
    const agora = relogio();
    const empresa = u(c).empresaId;
    const [us, cr, se, cv] = await db(c).batch([
      db(c)
        .prepare(
          `SELECT id, identificador, perfil, ativo FROM usuarios WHERE empresa_id = ? ORDER BY perfil, identificador`,
        )
        .bind(empresa),
      db(c)
        .prepare(
          `SELECT usuario_id AS u, COUNT(*) AS n FROM credenciais_acesso WHERE revogada_em IS NULL AND usuario_id IN (SELECT id FROM usuarios WHERE empresa_id = ?) GROUP BY usuario_id`,
        )
        .bind(empresa),
      db(c)
        .prepare(
          `SELECT usuario_id AS u, COUNT(*) AS n, MAX(ultimo_uso_em) AS ultimo FROM sessoes_web WHERE revogada_em IS NULL AND expira_em > ? AND usuario_id IN (SELECT id FROM usuarios WHERE empresa_id = ?) GROUP BY usuario_id`,
        )
        .bind(agora, empresa),
      db(c)
        .prepare(
          `SELECT usuario_id AS u, MAX(expira_em) AS expira FROM convites_acesso WHERE usado_em IS NULL AND revogado_em IS NULL AND expira_em > ? AND usuario_id IN (SELECT id FROM usuarios WHERE empresa_id = ?) GROUP BY usuario_id`,
        )
        .bind(agora, empresa),
    ]);
    const mapa = <T extends { u: string }>(r: D1Result | undefined) =>
      new Map(((r?.results ?? []) as T[]).map((x) => [x.u, x]));
    const creds = mapa<{ u: string; n: number }>(cr);
    const sess = mapa<{ u: string; n: number; ultimo: number | null }>(se);
    const conv = mapa<{ u: string; expira: number }>(cv);
    return c.json({
      usuarios: (
        (us?.results ?? []) as {
          id: string;
          identificador: string;
          perfil: string;
          ativo: number;
        }[]
      ).map((x) => ({
        identificador: x.identificador,
        perfil: x.perfil,
        ativo: x.ativo === 1,
        aparelhos: creds.get(x.id)?.n ?? 0,
        sessoes_abertas: sess.get(x.id)?.n ?? 0,
        ultimo_acesso_em: sess.get(x.id)?.ultimo ?? null,
        convite_pendente_ate: conv.get(x.id)?.expira ?? null,
        voce: x.id === u(c).id,
      })),
    });
  });

  const historico = (tabela: 'conteudos' | 'metas', perm: Permissao) =>
    app.get(`/api/${tabela}/:id/historico`, autenticado, permissao(perm), async (c) => {
      const existe = await db(c)
        .prepare(`SELECT 1 AS x FROM ${tabela} WHERE empresa_id = ? AND id = ?`)
        .bind(u(c).empresaId, c.req.param('id'))
        .first();
      if (!existe) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const r = await db(c)
        .prepare(
          `SELECT versao, dados, proposta_id, criado_em FROM registro_historico WHERE empresa_id = ? AND tabela = ? AND registro_id = ? ORDER BY versao DESC LIMIT 200`,
        )
        .bind(u(c).empresaId, tabela, c.req.param('id'))
        .all<{ versao: number; dados: string; proposta_id: string; criado_em: number }>();
      return c.json({
        versoes: r.results.map((v) => ({ ...v, dados: JSON.parse(v.dados) as unknown })),
      });
    });
  historico('conteudos', 'conteudo:ler');
  historico('metas', 'financeiro:ler');

  app.get('/api/metas', autenticado, permissao('financeiro:ler'), async (c) => {
    const fuso = await fusoDaEmpresa(db(c), u(c).empresaId);
    const metas = await apurarMetas(db(c), u(c).empresaId, fuso);
    return c.json({
      calculado_sem_ia: true,
      metas,
      conquistas: metas.filter((m) => m.conquista).map((m) => m.id),
    });
  });
}
