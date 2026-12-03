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
