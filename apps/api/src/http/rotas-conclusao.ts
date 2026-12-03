import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { fusoDaEmpresa } from '../central/consultas';
import { ErroCentral } from '../central/tipos';
import { CATEGORIAS_MATERIAL } from '@encanta/schemas';
import { apurarMetas } from '../metas/servico';
import { agrupar, registrosDeMetricas, somar, type Agrupamento } from '../conteudo/metricas';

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

  /**
   * Relatório financeiro do período (caixa e saldos em aberto), TODO calculado aqui em SQL sobre
   * os registros aprovados. Transferências entre contas não são receita nem despesa. Datas
   * `de`/`ate` (AAAA-MM-DD, opcionais) filtram a data de caixa dos movimentos. Só `financeiro:ler`.
   */
  app.get('/api/financeiro/relatorio', autenticado, permissao('financeiro:ler'), async (c) => {
    const data = /^\d{4}-[01]\d-[0-3]\d$/;
    const de = c.req.query('de') ?? null;
    const ate = c.req.query('ate') ?? null;
    if ((de !== null && !data.test(de)) || (ate !== null && !data.test(ate)))
      throw new ErroCentral(422, 'periodo_invalido', { dica: 'Use datas no formato AAAA-MM-DD.' });
    const e = u(c).empresaId;
    const porTipo = await db(c)
      .prepare(
        `SELECT tipo, COUNT(*) AS quantidade, COALESCE(SUM(delta_centavos), 0) AS delta_centavos
           FROM movimentos_financeiros
          WHERE empresa_id = ? AND (? IS NULL OR data_caixa >= ?) AND (? IS NULL OR data_caixa <= ?)
          GROUP BY tipo ORDER BY tipo`,
      )
      .bind(e, de, de, ate, ate)
      .all<{ tipo: string; quantidade: number; delta_centavos: number }>();
    const abertos = await db(c)
      .prepare(
        `SELECT t.natureza AS natureza, COUNT(*) AS titulos,
                COALESCE(SUM(
                  (SELECT COALESCE(SUM(pa.valor_centavos), 0) FROM parcelas pa WHERE pa.empresa_id = t.empresa_id AND pa.titulo_id = t.id)
                  + (SELECT COALESCE(SUM(aj.valor_centavos), 0) FROM parcela_ajustes aj JOIN parcelas p2 ON p2.id = aj.parcela_id AND p2.empresa_id = aj.empresa_id WHERE aj.empresa_id = t.empresa_id AND p2.titulo_id = t.id)
                  - (SELECT COALESCE(SUM(al.valor_centavos), 0) FROM alocacoes al JOIN parcelas p3 ON p3.id = al.parcela_id AND p3.empresa_id = al.empresa_id WHERE al.empresa_id = t.empresa_id AND p3.titulo_id = t.id)
                ), 0) AS em_aberto_centavos
           FROM titulos t WHERE t.empresa_id = ? GROUP BY t.natureza ORDER BY t.natureza`,
      )
      .bind(e)
      .all<{ natureza: string; titulos: number; em_aberto_centavos: number }>();
    const neutro = (t: string) => t.startsWith('transferencia');
    let entradas = 0;
    let saidas = 0;
    for (const m of porTipo.results) {
      if (neutro(m.tipo)) continue;
      if (m.delta_centavos > 0) entradas += m.delta_centavos;
      else saidas += -m.delta_centavos;
    }
    return c.json({
      periodo: { de, ate },
      entradas_centavos: entradas,
      saidas_centavos: saidas,
      resultado_centavos: entradas - saidas,
      por_tipo: porTipo.results,
      titulos_em_aberto: abertos.results,
      observacao:
        'Resultado de caixa do período (sem transferências entre contas). Valores em aberto = parcelas + ajustes − alocações.',
    });
  });

  /**
   * Gestão da memória dos Guardiões: cada pessoa vê e pode apagar SOMENTE as próprias notas
   * (nunca as de outra pessoa, nem de outro perfil). Apagar não toca em dado empresarial: são
   * lembretes curtos que o Guardião gravou a pedido da própria pessoa.
   */
  app.get('/api/minha-memoria', autenticado, permissao('sessao:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, guardiao, conteudo, criado_em FROM agente_memorias
          WHERE empresa_id = ? AND usuario_id = ? ORDER BY criado_em DESC, id DESC LIMIT 300`,
      )
      .bind(u(c).empresaId, u(c).id)
      .all();
    c.header('cache-control', 'no-store');
    return c.json({ memorias: r.results });
  });
  app.post('/api/minha-memoria/:id/esquecer', autenticado, permissao('sessao:ler'), async (c) => {
    const r = await db(c)
      .prepare(`DELETE FROM agente_memorias WHERE id = ? AND empresa_id = ? AND usuario_id = ?`)
      .bind(c.req.param('id'), u(c).empresaId, u(c).id)
      .run();
    if ((r.meta.changes ?? 0) === 0) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    c.header('cache-control', 'no-store');
    return c.json({ esquecida: true });
  });

  app.get('/api/conteudos', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, produto_id, meta_id, versao, criado_em, atualizado_em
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

  /**
   * Clientes e atendimentos: leitura com `clientes:ler` (proprietária e Atendimento). Os campos
   * seguem os nomes protegidos (cliente_*, canal, observacoes), então a camada de proteção os
   * remove de qualquer perfil sem acesso; histórico de pedidos vem do vínculo `pedido_id`.
   */
  app.get('/api/clientes', autenticado, permissao('clientes:ler'), async (c) => {
    const b = (c.req.query('busca') ?? '').trim().toLowerCase().slice(0, 100);
    const busca = b === '' ? null : b;
    const r = await db(c)
      .prepare(
        `SELECT id, cliente_nome, cliente_contato, cliente_observacoes, canal, ativo, versao, atualizado_em
           FROM clientes WHERE empresa_id = ? AND (? IS NULL OR instr(lower(cliente_nome), ?) > 0) ORDER BY cliente_nome LIMIT 500`,
      )
      .bind(u(c).empresaId, busca, busca)
      .all();
    return c.json({ clientes: r.results });
  });
  app.get('/api/atendimentos', autenticado, permissao('clientes:ler'), async (c) => {
    const clienteId = c.req.query('cliente_id')?.slice(0, 64) || null;
    const r = await db(c)
      .prepare(
        `SELECT a.id, a.cliente_id, k.cliente_nome, a.canal, a.data, a.observacoes, a.cliente_mensagem_rascunho, a.status, a.pedido_id, a.versao
           FROM atendimentos a JOIN clientes k ON k.id = a.cliente_id AND k.empresa_id = a.empresa_id
          WHERE a.empresa_id = ? AND (? IS NULL OR a.cliente_id = ?) ORDER BY a.data DESC, a.criado_em DESC LIMIT 500`,
      )
      .bind(u(c).empresaId, clienteId, clienteId)
      .all();
    return c.json({ atendimentos: r.results });
  });

  /**
   * D04: métricas manuais por conteúdo, campanha, plataforma e período (`conteudo:ler`). Somente
   * registros aprovados na Central; valor não informado nunca vira zero; sem atribuição de vendas.
   */
  app.get('/api/metricas-conteudo', autenticado, permissao('conteudo:ler'), async (c) => {
    const q = (k: string) => c.req.query(k) || null;
    const data = /^\d{4}-[01]\d-[0-3]\d$/;
    const de = q('de');
    const ate = q('ate');
    if ((de && !data.test(de)) || (ate && !data.test(ate)))
      throw new ErroCentral(422, 'periodo_invalido', { dica: 'Use datas no formato AAAA-MM-DD.' });
    const por = q('agrupar');
    if (por && !['conteudo', 'campanha', 'plataforma', 'periodo'].includes(por))
      throw new ErroCentral(422, 'agrupamento_invalido');
    const regs = await registrosDeMetricas(db(c), u(c).empresaId, {
      conteudoId: q('conteudo_id'),
      campanhaId: q('campanha_id'),
      plataforma: q('plataforma'),
      de,
      ate,
    });
    return c.json({
      calculado_sem_ia: true,
      registros: regs,
      ...somar(regs),
      grupos: por ? agrupar(regs, por as Agrupamento) : undefined,
      aviso:
        'Números informados à mão pela proprietária. Campo vazio = não informado (não é zero). Conversões só com a evidência registrada.',
    });
  });

  /**
   * D03: biblioteca de materiais (catálogo de metadados; o sistema não guarda nem serve arquivos).
   * Pesquisa por texto (nome, descrição, etiquetas), categoria, natureza (referência × aprovado),
   * situação e conteúdo vinculado. `conteudo:ler`.
   */
  const COLUNAS_MATERIAL = `m.id, m.categoria, m.natureza, m.nome, m.descricao, m.etiquetas, m.formato_arquivo, m.localizacao, m.sha256, m.status, m.versao, m.criado_em, m.atualizado_em`;
  app.get('/api/materiais', autenticado, permissao('conteudo:ler'), async (c) => {
    const q = (k: string) => c.req.query(k) || null;
    const categoria = q('categoria');
    const natureza = q('natureza');
    const status = q('status');
    if (categoria && !CATEGORIAS_MATERIAL.includes(categoria as never))
      throw new ErroCentral(422, 'categoria_invalida');
    if (natureza && !['referencia', 'aprovado'].includes(natureza))
      throw new ErroCentral(422, 'natureza_invalida');
    if (status && !['ativo', 'arquivado'].includes(status))
      throw new ErroCentral(422, 'status_invalido');
    const busca = (q('busca') ?? '').toLowerCase().slice(0, 100);
    const padrao = `%${busca.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
    const r = await db(c)
      .prepare(
        `SELECT ${COLUNAS_MATERIAL} FROM materiais m
          WHERE m.empresa_id = ?
            AND (? IS NULL OR m.categoria = ?) AND (? IS NULL OR m.natureza = ?) AND (? IS NULL OR m.status = ?)
            AND (? = '' OR lower(m.nome || ' ' || COALESCE(m.descricao, '') || ' ' || COALESCE(m.etiquetas, '')) LIKE ? ESCAPE '\\')
            AND (? IS NULL OR EXISTS (SELECT 1 FROM conteudo_materiais v WHERE v.empresa_id = m.empresa_id AND v.material_id = m.id AND v.conteudo_id = ?))
          ORDER BY m.categoria, m.nome LIMIT 500`,
      )
      .bind(
        u(c).empresaId,
        categoria,
        categoria,
        natureza,
        natureza,
        status,
        status,
        busca,
        padrao,
        q('conteudo_id'),
        q('conteudo_id'),
      )
      .all();
    return c.json({ materiais: r.results });
  });

  app.get('/api/materiais/:id', autenticado, permissao('conteudo:ler'), async (c) => {
    const e = u(c).empresaId;
    const m = await db(c)
      .prepare(`SELECT ${COLUNAS_MATERIAL} FROM materiais m WHERE m.empresa_id = ? AND m.id = ?`)
      .bind(e, c.req.param('id'))
      .first();
    if (!m) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const [v, h] = await db(c).batch([
      db(c)
        .prepare(
          `SELECT c.id, c.titulo, c.categoria FROM conteudo_materiais v JOIN conteudos c ON c.empresa_id = v.empresa_id AND c.id = v.conteudo_id WHERE v.empresa_id = ? AND v.material_id = ? ORDER BY c.titulo`,
        )
        .bind(e, c.req.param('id')),
      db(c)
        .prepare(
          `SELECT versao, dados, proposta_id, criado_em FROM materiais_historico WHERE empresa_id = ? AND material_id = ? ORDER BY versao DESC LIMIT 200`,
        )
        .bind(e, c.req.param('id')),
    ]);
    return c.json({
      material: m,
      conteudos: v!.results,
      versoes: (h!.results as { dados: string }[]).map((x) => ({
        ...x,
        dados: JSON.parse(x.dados) as unknown,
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
