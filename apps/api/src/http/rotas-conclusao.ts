import { z } from 'zod';
import { conferirCampanhas } from '../conteudo/conferencia';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { pode } from '../auth/rbac';
import { fusoDaEmpresa } from '../central/consultas';
import { SQL_LOTE_LIBERADO } from '../central/efeitos-estoque';
import { ErroCentral } from '../central/tipos';
import { naoEncontrado, podeNaSala, privado, salasDoPerfil } from '../conversas/servico';
import {
  avancarCorteMemoria,
  buscarNotas,
  CATEGORIAS_MEMORIA,
  ConteudoMemoria,
  guardarNota,
  importanciaDaNota,
  normalizarMemoria,
} from '../agentes/memoria';
import { executarLote, guardaCondicao } from '../db/lote';
import { CATEGORIAS_MATERIAL } from '@encanta/schemas';
import {
  analisarRecompra,
  calcularRfm,
  valoresDePedidosPorCliente,
  datasDePedidosPorCliente,
  possiveisDuplicidades,
} from '../clientes/analise';
import { dataLocal } from '@encanta/domain';
import { prepararMensagem } from '../clientes/modelos';
import { apurarDivergencias } from '../inventario/calculo';
import { montarConfiguracao, type ParametrosLeitura } from '../empresa/configuracao';
import { apurarMetas } from '../metas/servico';
import {
  analiseDeCampanhas,
  oportunidadesDeEstoque,
  periodoValido,
  recompraERetencao,
  ritmoContraMeta,
  sugestoesDeVenda,
} from '../comercial/inteligencia';
import { rankingRentabilidadeHistorica } from '../lucro/rentabilidade';
import { consultarMetricas, type Agrupamento } from '../conteudo/metricas';

const feedback = z
  .object({
    guardiao: z.string().max(30),
    categoria: z.enum(CATEGORIAS_MEMORIA),
    conteudo: ConteudoMemoria,
    assunto: ConteudoMemoria.pipe(z.string().max(80)).optional(),
  })
  .strict();
const corrigirNota = feedback
  .omit({ guardiao: true })
  .extend({ versao: z.number().int().positive() })
  .strict();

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

  // Memória privada e feedback explícito, sob o mesmo acesso às salas do Conselho.
  app.get('/api/minha-memoria', autenticado, permissao('sessao:ler'), async (c) => {
    privado(c);
    const { empresaId, id, perfil } = u(c);
    const guardiao = c.req.query('guardiao');
    if (guardiao && !podeNaSala(perfil, guardiao)) throw naoEncontrado();
    const salas = guardiao ? [guardiao] : salasDoPerfil(perfil);
    const busca = (c.req.query('busca') ?? '').slice(0, 150);
    const notas = (
      await Promise.all(
        salas.map((sala) => buscarNotas(db(c), empresaId, id, sala, busca, busca ? 30 : 100)),
      )
    ).flat();
    if (!busca)
      notas.sort((a, b) => (b.atualizado_em ?? b.criado_em) - (a.atualizado_em ?? a.criado_em));
    return c.json({ memorias: notas.slice(0, 300) });
  });

  app.post('/api/minha-memoria', autenticado, permissao('sessao:ler'), async (c) => {
    privado(c);
    const b = feedback.safeParse(await c.req.json().catch(() => null));
    if (!b.success) throw new ErroCentral(400, 'ENTRADA_INVALIDA');
    const { empresaId, id, perfil } = u(c);
    if (!podeNaSala(perfil, b.data.guardiao)) throw naoEncontrado();
    const guardada = await guardarNota(
      db(c),
      empresaId,
      id,
      b.data.guardiao,
      b.data.conteudo,
      b.data.categoria,
      'feedback',
      relogio(),
      undefined,
      b.data.assunto,
    );
    if (!guardada) throw new ErroCentral(409, 'MEMORIA_ASSUNTO_CONFLITANTE');
    return c.json({ guardada: true }, 201);
  });

  const notaPropria = async (c: C) => {
    privado(c);
    const { empresaId, id, perfil } = u(c);
    const nota = await db(c)
      .prepare(
        `SELECT id, guardiao FROM agente_memorias
      WHERE id = ? AND empresa_id = ? AND usuario_id = ?`,
      )
      .bind(c.req.param('id'), empresaId, id)
      .first<{ id: string; guardiao: string }>();
    if (!nota || !podeNaSala(perfil, nota.guardiao)) throw naoEncontrado();
    return nota;
  };

  app.post('/api/minha-memoria/:id/corrigir', autenticado, permissao('sessao:ler'), async (c) => {
    const nota = await notaPropria(c);
    const b = corrigirNota.safeParse(await c.req.json().catch(() => null));
    if (!b.success) throw new ErroCentral(400, 'ENTRADA_INVALIDA');
    const { empresaId, id } = u(c);
    const agora = relogio();
    const { conteudo, categoria, versao, assunto } = b.data;
    const escopo = [nota.id, empresaId, id, versao];
    const resultado = await executarLote(db(c), [
      guardaCondicao(
        db(c),
        'memoria_versao',
        `SELECT 1 FROM agente_memorias
        WHERE id = ? AND empresa_id = ? AND usuario_id = ? AND versao = ?`,
        ...escopo,
      ),
      db(c)
        .prepare(
          `UPDATE agente_memorias SET conteudo = ?, categoria = ?, importancia = ?,
          chave_normalizada = ?, origem = 'feedback', versao = versao + 1, atualizado_em = ?,
          assunto = COALESCE(?, assunto), chave_assunto = COALESCE(?, chave_assunto)
        WHERE id = ? AND empresa_id = ? AND usuario_id = ? AND versao = ?`,
        )
        .bind(
          conteudo,
          categoria,
          importanciaDaNota(categoria),
          normalizarMemoria(conteudo),
          agora,
          assunto ?? null,
          assunto ? normalizarMemoria(assunto) : null,
          ...escopo,
        ),
      avancarCorteMemoria(db(c), empresaId, id, nota.guardiao, agora),
    ]);
    if (!resultado.ok) {
      if (resultado.motivo === 'GUARDA_FALHOU') throw new ErroCentral(409, 'VERSAO_OBSOLETA');
      if (resultado.motivo === 'RESTRICAO') throw new ErroCentral(409, 'NOTA_REPETIDA');
      throw new Error(resultado.erro);
    }
    return c.json({ guardada: true });
  });

  app.post('/api/minha-memoria/:id/esquecer', autenticado, permissao('sessao:ler'), async (c) => {
    const nota = await notaPropria(c);
    const { empresaId, id } = u(c);
    await db(c).batch([
      db(c)
        .prepare(`DELETE FROM agente_memorias WHERE id = ? AND empresa_id = ? AND usuario_id = ?`)
        .bind(nota.id, empresaId, id),
      avancarCorteMemoria(db(c), empresaId, id, nota.guardiao, relogio()),
    ]);
    return c.json({ esquecida: true });
  });

  app.get('/api/conteudos', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, categoria, titulo, plataforma, formato, data_prevista, legenda, objetivo, status, campanha_id, produto_id, meta_id, versao, criado_em, atualizado_em
           FROM conteudos WHERE empresa_id = ? ORDER BY CASE WHEN data_prevista IS NULL THEN 1 ELSE 0 END, data_prevista, titulo LIMIT 500`,
      )
      .bind(u(c).empresaId)
      .all<{ produto_id: string | null }>();
    // A mesma política de liberação aplicada a pedidos; a consulta é de estoque atual.
    const comEstoque = pode(u(c), 'estoque:ler');
    const ids = [...new Set(r.results.flatMap((x) => (x.produto_id ? [x.produto_id] : [])))];
    const disponiveis = new Set<string>();
    if (comEstoque && ids.length > 0) {
      const empresa = u(c).empresaId;
      const hoje = dataLocal(relogio(), await fusoDaEmpresa(db(c), empresa));
      const lotes = await db(c)
        .prepare(
          `SELECT DISTINCT produto_id FROM lotes
            WHERE empresa_id = ? AND item_tipo = 'produto'
              AND produto_id IN (SELECT value FROM json_each(?))
              AND saldo_milesimos - reservado_milesimos >= 1000
              AND (fabricado_em IS NULL OR fabricado_em <= ?)
              AND ${SQL_LOTE_LIBERADO}`,
        )
        .bind(empresa, JSON.stringify(ids), hoje, hoje)
        .all<{ produto_id: string }>();
      for (const lote of lotes.results) disponiveis.add(lote.produto_id);
    }
    return c.json({
      conteudos: r.results.map((x) => ({
        ...x,
        estoque_produto:
          x.produto_id && comEstoque
            ? disponiveis.has(x.produto_id)
              ? 'disponivel'
              : 'sem_estoque'
            : null,
      })),
    });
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
          `SELECT usuario_id AS u, COUNT(*) AS n, MAX(ultimo_uso_em) AS ultimo FROM sessoes_todas WHERE revogada_em IS NULL AND expira_em > ? AND usuario_id IN (SELECT id FROM usuarios WHERE empresa_id = ?) GROUP BY usuario_id`,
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
  /**
   * D05: análise de clientes por identificador (`clientes:ler`). Histórico de compras (pedidos
   * vinculados), recorrência e recompra, e possíveis duplicidades. Só leitura; nada é unido.
   */
  /**
   * Rastreio de lote (inspirado em rastreio de recolhimento): do lote de INSUMO às produções que o
   * consumiram, aos lotes de produto gerados e às entregas feitas com eles. Só leitura, sobre
   * registros imutáveis. Pedidos (ids/datas) só aparecem para quem tem `pedidos:ler`; nunca há dados
   * de cliente aqui. `estoque:ler`.
   */
  app.get('/api/estoque/lotes/:id/rastreio', autenticado, permissao('estoque:ler'), async (c) => {
    const e = u(c).empresaId;
    const id = c.req.param('id');
    const lote = await db(c)
      .prepare(`SELECT id, item_tipo, estado FROM lotes WHERE empresa_id = ? AND id = ?`)
      .bind(e, id)
      .first<{ id: string; item_tipo: string; estado: string }>();
    if (!lote) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const comPedidos = pode(u(c), 'pedidos:ler');
    const producoes = await db(c)
      .prepare(
        `SELECT DISTINCT p.id, p.lote_produto_id
           FROM producao_consumos pc JOIN producoes p ON p.empresa_id = pc.empresa_id AND p.id = pc.producao_id
          WHERE pc.empresa_id = ? AND pc.lote_id = ? ORDER BY p.id LIMIT 200`,
      )
      .bind(e, id)
      .all<{ id: string; lote_produto_id: string | null }>();
    // Lotes de produto: os gerados pelas produções acima (se o lote consultado é de insumo) ou ele próprio.
    const lotesProduto = [
      ...new Set(
        lote.item_tipo === 'produto'
          ? [id]
          : producoes.results.map((p) => p.lote_produto_id).filter((x): x is string => !!x),
      ),
    ];
    const entregas: {
      lote_produto_id: string;
      entrega_id: string;
      data_efetiva: string;
      quantidade: number;
      pedido_id: string | null;
    }[] = [];
    for (const lp of lotesProduto) {
      const r = await db(c)
        .prepare(
          `SELECT ei.lote_id AS lote_produto_id, en.id AS entrega_id, en.data_efetiva, ei.quantidade, en.pedido_id
             FROM entrega_itens ei JOIN entregas en ON en.empresa_id = ei.empresa_id AND en.id = ei.entrega_id
            WHERE ei.empresa_id = ? AND ei.lote_id = ? ORDER BY en.data_efetiva, en.id LIMIT 200`,
        )
        .bind(e, lp)
        .all<(typeof entregas)[number]>();
      for (const x of r.results)
        entregas.push({ ...x, pedido_id: comPedidos ? x.pedido_id : null });
    }
    return c.json({
      calculado_sem_ia: true,
      lote: { id: lote.id, tipo: lote.item_tipo, estado: lote.estado },
      producoes: producoes.results,
      lotes_de_produto: lotesProduto,
      entregas,
      pedidos_ocultos: !comPedidos && entregas.length > 0,
      aviso:
        'Rastreio sobre registros aprovados. Se o produto não foi entregue por entrega registrada, não aparece aqui.',
    });
  });

  /** D06: configuração dos canais (texto de apoio ao Mensageiro). `clientes:ler`. Nada é enviado. */
  app.get('/api/canais', autenticado, permissao('clientes:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT canal, tom, horario_atendimento, mensagem_saudacao, mensagem_fora_horario, mensagem_encerramento, orientacoes, versao, atualizado_em
           FROM canais_config WHERE empresa_id = ? ORDER BY canal`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({
      canais: r.results,
      nao_configurados: ['whatsapp', 'instagram', 'email'].filter(
        (k) => !(r.results as { canal: string }[]).some((x) => x.canal === k),
      ),
    });
  });

  app.get('/api/clientes/analise', autenticado, permissao('clientes:ler'), async (c) => {
    const e = u(c).empresaId;
    const hoje = dataLocal(relogio(), await fusoDaEmpresa(db(c), e));
    const minimo = Math.max(2, Math.min(50, Number(c.req.query('min') ?? 2) || 2));
    const [cl, datas] = await Promise.all([
      db(c)
        .prepare(
          `SELECT id, cliente_nome, cliente_contato, ativo FROM clientes WHERE empresa_id = ? ORDER BY cliente_nome LIMIT 1000`,
        )
        .bind(e)
        .all<{ id: string; cliente_nome: string; cliente_contato: string | null; ativo: number }>(),
      datasDePedidosPorCliente(db(c), e),
    ]);
    // Valores só para quem pode ver valores de pedidos (N4); sem permissão, RFM sem o "M".
    const verValores = pode(u(c), 'pedidos:valores');
    const valores = verValores ? await valoresDePedidosPorCliente(db(c), e) : null;
    const base = cl.results
      .filter((x) => x.ativo === 1)
      .map((x) => {
        const r = analisarRecompra(datas.get(x.id) ?? [], hoje);
        return { id: x.id, nome: x.cliente_nome, ...r, recorrente: r.pedidos >= minimo };
      });
    const rfm = new Map(
      calcularRfm(
        base.map((b) => ({
          id: b.id,
          pedidos: b.pedidos,
          dias_desde_ultimo: b.dias_desde_ultimo,
          valor_centavos: valores ? (valores.get(b.id) ?? 0) : null,
        })),
      ).map((r) => [r.id, r]),
    );
    const clientes = base.map((b) => ({ ...b, rfm: rfm.get(b.id) }));
    return c.json({
      calculado_sem_ia: true,
      criterio_recorrente: `${minimo} ou mais pedidos vinculados (ajustável por ?min=)`,
      criterio_segmentos:
        'Notas 1–3 por tercil da própria base (recência, frequência e valor); sem limites fixos. Valor = soma combinada dos pedidos, não faturamento.',
      hoje,
      clientes,
      sem_vinculo: clientes.filter((x) => x.pedidos === 0).length,
      duplicidades: possiveisDuplicidades(cl.results),
      aviso:
        'Duplicidades são apenas sinais (mesmo contato ou mesmo nome). Nada é unido automaticamente.',
    });
  });

  app.get('/api/clientes/:id/historico', autenticado, permissao('clientes:ler'), async (c) => {
    c.header('cache-control', 'no-store');
    const e = u(c).empresaId;
    const verPedidos = pode(u(c), 'pedidos:ler');
    const id = c.req.param('id');
    const cliente = await db(c)
      .prepare(`SELECT id, cliente_nome FROM clientes WHERE empresa_id = ? AND id = ?`)
      .bind(e, id)
      .first<{ id: string; cliente_nome: string }>();
    if (!cliente) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const hoje = dataLocal(relogio(), await fusoDaEmpresa(db(c), e));
    const [pedidos, atend, datas] = await Promise.all([
      verPedidos
        ? db(c)
            .prepare(
              `SELECT p.id, p.data_pedido, p.data_entrega_prevista, p.estado, p.canal,
                  (SELECT COUNT(*) FROM pedido_itens i WHERE i.empresa_id = p.empresa_id AND i.pedido_id = p.id) AS itens
             FROM pedido_clientes v JOIN pedidos p ON p.empresa_id = v.empresa_id AND p.id = v.pedido_id
            WHERE v.empresa_id = ? AND v.cliente_id = ? ORDER BY p.data_pedido DESC LIMIT 200`,
            )
            .bind(e, id)
            .all()
        : null,
      db(c)
        .prepare(
          `SELECT id, canal, data, status, CASE WHEN ? THEN pedido_id ELSE NULL END AS pedido_id FROM atendimentos WHERE empresa_id = ? AND cliente_id = ? ORDER BY data DESC LIMIT 200`,
        )
        .bind(verPedidos ? 1 : 0, e, id)
        .all(),
      verPedidos ? datasDePedidosPorCliente(db(c), e, id) : null,
    ]);
    return c.json({
      cliente: { id: cliente.id, nome: cliente.cliente_nome },
      pedidos: pedidos?.results ?? [],
      atendimentos: atend.results,
      recompra: datas ? analisarRecompra(datas.get(id) ?? [], hoje) : null,
    });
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

  /** D09: conferência de campanhas × metas × resultados informados (sem atribuir vendas). */
  app.get('/api/campanhas/conferencia', autenticado, permissao('conteudo:ler'), async (c) =>
    c.json({
      calculado_sem_ia: true,
      campanhas: await conferirCampanhas(db(c), u(c).empresaId),
      aviso:
        'Conferência de planejamento e registros. O sistema não atribui vendas a campanhas; conversões valem só com a evidência registrada.',
    }),
  );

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
    const resultado = await consultarMetricas(
      db(c),
      u(c).empresaId,
      {
        conteudoId: q('conteudo_id'),
        campanhaId: q('campanha_id'),
        plataforma: q('plataforma'),
        de,
        ate,
      },
      por as Agrupamento | null,
    );
    return c.json({
      calculado_sem_ia: true,
      ...resultado,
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
            AND (? IS NULL OR EXISTS (SELECT 1 FROM conteudo_materiais v JOIN conteudos k ON k.empresa_id = v.empresa_id AND k.id = v.conteudo_id
                  WHERE v.empresa_id = m.empresa_id AND v.material_id = m.id AND k.produto_id = ?))
            AND (? IS NULL OR EXISTS (SELECT 1 FROM conteudo_materiais v JOIN conteudos k ON k.empresa_id = v.empresa_id AND k.id = v.conteudo_id
                  WHERE v.empresa_id = m.empresa_id AND v.material_id = m.id AND (k.id = ? OR k.campanha_id = ?)))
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
        q('produto_id'),
        q('produto_id'),
        q('campanha_id'),
        q('campanha_id'),
        q('campanha_id'),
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

  // Limites das sugestões automáticas: sem valor = regra INATIVA (nenhum padrão de negócio presumido).
  app.get('/api/automacao/limites', autenticado, permissao('clientes:ler'), async (c) => {
    const lim = await db(c)
      .prepare(`SELECT chave, valor, versao FROM limites_automaticos WHERE empresa_id = ?`)
      .bind(u(c).empresaId)
      .all<{ chave: string; valor: number; versao: number }>();
    const por = new Map(lim.results.map((l) => [l.chave, l]));
    return c.json({
      limites: [
        ['mensagem_sem_resposta_horas', 'horas'],
        ['conteudo_sem_agenda_dias', 'dias'],
      ].map(([chave, unidade]) => ({
        chave,
        unidade,
        valor: por.get(chave as string)?.valor ?? null,
        versao: por.get(chave as string)?.versao ?? null,
        ativo: por.has(chave as string),
      })),
    });
  });

  // R07: histórico de execuções da fila (D1 + Cron). Só estrutura: sem payload nem texto de erro.
  // `interrompidas` = em execução com lease vencido; o Cron as retoma sozinho (efeitos idempotentes).
  app.get('/api/automacao/historico', autenticado, permissao('auditoria:ler'), async (c) => {
    const agora = Date.now();
    const r = await db(c)
      .prepare(
        `SELECT id, tipo, status, tentativas, max_tentativas, proxima_tentativa_em, atualizado_em,
                (ultimo_erro IS NOT NULL) AS com_erro,
                (status = 'executando' AND lease_ate IS NOT NULL AND lease_ate < ?2) AS interrompida
           FROM tarefas WHERE empresa_id = ?1 ORDER BY atualizado_em DESC, id LIMIT 100`,
      )
      .bind(u(c).empresaId, agora)
      .all<Record<string, number | string>>();
    const porStatus: Record<string, number> = {};
    for (const t of r.results) porStatus[String(t.status)] = (porStatus[String(t.status)] ?? 0) + 1;
    return c.json({
      limite: 100,
      por_status: porStatus,
      interrompidas: r.results.filter((t) => t.interrompida === 1).length,
      tarefas: r.results.map((t) => ({
        id: t.id,
        tipo: t.tipo,
        status: t.status,
        tentativas: t.tentativas,
        max_tentativas: t.max_tentativas,
        proxima_tentativa_em: t.proxima_tentativa_em,
        atualizado_em: t.atualizado_em,
        com_erro: t.com_erro === 1,
        interrompida: t.interrompida === 1,
      })),
    });
  });

  // R04/R08: inteligência comercial determinística (só leitura; comprovado × estimativa × correlação).
  app.get('/api/comercial/inteligencia', autenticado, permissao('financeiro:ler'), async (c) => {
    const e = u(c).empresaId;
    const periodo = {
      ...(c.req.query('inicio') ? { inicio: c.req.query('inicio')! } : {}),
      ...(c.req.query('fim') ? { fim: c.req.query('fim')! } : {}),
    };
    const hoje = c.req.query('data') ?? new Date().toISOString().slice(0, 10);
    const janela = Number(c.req.query('janela') ?? 7);
    if (!periodoValido(periodo) || !/^\d{4}-\d{2}-\d{2}$/.test(hoje))
      throw new ErroCentral(400, 'PERIODO_INVALIDO');
    if (!Number.isInteger(janela) || janela < 1 || janela > 31)
      throw new ErroCentral(400, 'JANELA_INVALIDA');
    const fuso = await fusoDaEmpresa(db(c), e);
    const metas = await apurarMetas(db(c), e, fuso);
    const ranking = await rankingRentabilidadeHistorica(db(c), e, periodo);
    const margens = new Map(
      ranking.ranking.map((l) => [
        l.produto_id,
        { nome: l.nome, margem_bruta_pb: l.margem_bruta_pb ?? null },
      ]),
    );
    const [vendas, recompra, estoque, campanhas] = await Promise.all([
      sugestoesDeVenda(db(c), e, periodo),
      recompraERetencao(db(c), e, hoje),
      oportunidadesDeEstoque(db(c), e, margens as never),
      analiseDeCampanhas(db(c), e, janela),
    ]);
    return c.json({
      calculado_sem_ia: true,
      legenda_evidencia: {
        comprovado: 'contado nos registros',
        estimativa: 'conta feita a partir de uma hipótese explícita',
        correlacao: 'coincidência de datas, não prova de causa',
      },
      vendas,
      recompra,
      ritmo_meta: ritmoContraMeta(metas, hoje),
      oportunidades_estoque: estoque,
      campanhas,
    });
  });

  // D10: configuração centralizada (leitura). Domínio financeiro só com `financeiro:ler`.
  app.get('/api/empresa/configuracao', autenticado, permissao('sessao:ler'), async (c) => {
    const e = u(c).empresaId;
    const n = async (tabela: string) =>
      (
        await db(c)
          .prepare(`SELECT COUNT(*) AS n FROM ${tabela} WHERE empresa_id = ?`)
          .bind(e)
          .first<{ n: number }>()
      )?.n ?? 0;
    const linhas = await db(c)
      .prepare(`SELECT dominio, dados, versao FROM empresa_config WHERE empresa_id = ?`)
      .bind(e)
      .all<{ dominio: string; dados: string; versao: number }>();
    const canais = await db(c)
      .prepare(`SELECT canal FROM canais_config WHERE empresa_id = ?`)
      .bind(e)
      .all<{ canal: string }>();
    const financeiro = pode(u(c), 'financeiro:ler');
    const parametros = financeiro
      ? ((await db(c)
          .prepare(
            `SELECT numero, provisorio, valor_hora_centavos, taxa_percentual_pb, tarifa_fixa_centavos, imposto_pb, criterio_rateio, unidades_mes, horas_mes, limite_alerta_pb, despesas_fixas
               FROM parametros_custo WHERE empresa_id = ? AND vigente = 1`,
          )
          .bind(e)
          .first<ParametrosLeitura>()) ?? null)
      : undefined;
    return c.json(
      montarConfiguracao({
        linhas: linhas.results,
        canais: canais.results,
        parametros,
        contagens: {
          insumos: await n('insumos'),
          receitas: await n('receitas'),
          produtos: await n('produtos'),
          contas: await n('contas_financeiras'),
          clientes: await n('clientes'),
        },
        pesquisaExterna: c.env.PESQUISA_EXTERNA === 'ligada' || c.env.PESQUISA_EXTERNA === 'true',
      }),
    );
  });

  // D11: inventário físico (leitura). Escrita só por proposta na Central.
  app.get('/api/estoque/inventarios', autenticado, permissao('estoque:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT i.id, i.estado, i.observacao, i.aberto_em, i.encerrado_em,
                (SELECT COUNT(*) FROM inventario_base b WHERE b.inventario_id = i.id) AS lotes,
                (SELECT COUNT(DISTINCT lote_id) FROM inventario_contagens k WHERE k.inventario_id = i.id) AS contados
           FROM inventarios i WHERE i.empresa_id = ? ORDER BY i.aberto_em DESC LIMIT 100`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ inventarios: r.results });
  });

  app.get('/api/estoque/inventarios/:id', autenticado, permissao('estoque:ler'), async (c) => {
    const e = u(c).empresaId;
    const id = c.req.param('id');
    const inv = await db(c)
      .prepare(
        `SELECT id, estado, observacao, aberto_em, encerrado_em FROM inventarios WHERE empresa_id = ? AND id = ?`,
      )
      .bind(e, id)
      .first<{
        id: string;
        estado: string;
        observacao: string | null;
        aberto_em: number;
        encerrado_em: number | null;
      }>();
    if (!inv) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    // Ordem de contagem sugerida: FEFO (vence primeiro), sem validade por último.
    const base = await db(c)
      .prepare(
        `SELECT b.lote_id, b.item_tipo, COALESCE(i.nome, p.nome) AS item, i.dimensao, b.validade, b.validade_status, b.saldo_milesimos, b.reservado_milesimos,
                l.saldo_milesimos AS saldo_atual_milesimos, l.versao AS versao_atual
           FROM inventario_base b
           LEFT JOIN insumos i ON i.empresa_id = b.empresa_id AND i.id = b.insumo_id
           LEFT JOIN produtos p ON p.empresa_id = b.empresa_id AND p.id = b.produto_id
           LEFT JOIN lotes l ON l.empresa_id = b.empresa_id AND l.id = b.lote_id
          WHERE b.empresa_id = ? AND b.inventario_id = ?
          ORDER BY b.validade IS NULL, b.validade, b.lote_id`,
      )
      .bind(e, id)
      .all<{
        lote_id: string;
        item: string | null;
        dimensao: string | null;
        validade: string | null;
        validade_status: string;
        saldo_milesimos: number;
        reservado_milesimos: number;
        saldo_atual_milesimos: number | null;
        versao_atual: number | null;
        item_tipo: string;
      }>();
    const contagens = await db(c)
      .prepare(
        `SELECT id, lote_id, numero, quantidade_milesimos, justificativa, evidencia, destino, saldo_referencia_milesimos, versao_lote_referencia FROM inventario_contagens k
          WHERE empresa_id = ? AND inventario_id = ? AND numero = (SELECT MAX(numero) FROM inventario_contagens x WHERE x.inventario_id = k.inventario_id AND x.lote_id = k.lote_id)`,
      )
      .bind(e, id)
      .all<import('../inventario/calculo').ContagemLote & { numero: number }>();
    const gravadas = await db(c)
      .prepare(
        `SELECT d.lote_id, d.esperado_milesimos, d.contado_milesimos, d.diferenca_milesimos, d.destino, d.movimento_id, d.justificativa,
                EXISTS (SELECT 1 FROM movimentos_estoque m WHERE m.empresa_id = d.empresa_id AND m.id = d.movimento_id) AS ajuste_aplicado
           FROM inventario_divergencias d WHERE d.empresa_id = ? AND d.inventario_id = ?`,
      )
      .bind(e, id)
      .all();
    const ap = apurarDivergencias(
      base.results.map((b) => ({ lote_id: b.lote_id, saldo_milesimos: b.saldo_milesimos })),
      contagens.results,
      new Map(
        base.results.flatMap((b) =>
          b.saldo_atual_milesimos == null || b.versao_atual == null
            ? []
            : [[b.lote_id, { saldo: b.saldo_atual_milesimos, versao: b.versao_atual }] as const],
        ),
      ),
    );
    const cont = new Map(contagens.results.map((k) => [k.lote_id, k]));
    const divergentesNoEncerramento = new Set(gravadas.results.map((d) => d.lote_id));
    return c.json({
      calculado_sem_ia: true,
      inventario: inv,
      lotes: base.results.map(({ versao_atual: _versao, ...b }) => {
        const k = cont.get(b.lote_id);
        const contagem = k
          ? {
              lote_id: k.lote_id,
              numero: k.numero,
              quantidade_milesimos: k.quantidade_milesimos,
              justificativa: k.justificativa,
              evidencia: k.evidencia,
              destino: k.destino,
              saldo_referencia_milesimos: k.saldo_referencia_milesimos,
            }
          : null;
        const situacao = !k
          ? 'nao_contado'
          : inv.estado === 'encerrado'
            ? divergentesNoEncerramento.has(b.lote_id)
              ? 'divergente'
              : k.quantidade_milesimos === (k.saldo_referencia_milesimos ?? b.saldo_milesimos)
                ? 'sem_divergencia'
                : 'movimentado_apos_abertura'
            : ap.movimentadosAposAbertura.includes(b.lote_id)
              ? 'movimentado_apos_abertura'
              : ap.semDivergencia.includes(b.lote_id)
                ? 'sem_divergencia'
                : 'divergente';
        return { ...b, contagem, situacao };
      }),
      apuracao: ap,
      divergencias_registradas: gravadas.results,
    });
  });

  // D06: respostas rápidas (modelos). Preparar = preencher variáveis autorizadas; NUNCA envia.
  app.get('/api/respostas-rapidas', autenticado, permissao('clientes:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT id, canal, titulo, texto, ativa, versao FROM respostas_rapidas WHERE empresa_id = ? ORDER BY titulo LIMIT 200`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ respostas: r.results });
  });

  app.get(
    '/api/respostas-rapidas/:id/preparar',
    autenticado,
    permissao('clientes:ler'),
    async (c) => {
      c.header('cache-control', 'no-store');
      const e = u(c).empresaId;
      const modelo = await db(c)
        .prepare(
          `SELECT id, titulo, texto, canal, ativa FROM respostas_rapidas WHERE empresa_id = ? AND id = ?`,
        )
        .bind(e, c.req.param('id'))
        .first<{
          id: string;
          titulo: string;
          texto: string;
          canal: string | null;
          ativa: number;
        }>();
      if (!modelo || modelo.ativa !== 1) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const pedidoId = c.req.query('pedido_id') ?? null;
      const clienteInformado = c.req.query('cliente_id') ?? null;
      if (pedidoId !== null && !pode(u(c), 'pedidos:ler'))
        throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const ped =
        pedidoId !== null
          ? await db(c)
              .prepare(
                `SELECT p.id, p.data_entrega_prevista, v.cliente_id
               FROM pedidos p
               LEFT JOIN pedido_clientes v ON v.empresa_id = p.empresa_id AND v.pedido_id = p.id
              WHERE p.empresa_id = ? AND p.id = ?`,
              )
              .bind(e, pedidoId)
              .first<{
                id: string;
                data_entrega_prevista: string | null;
                cliente_id: string | null;
              }>()
          : null;
      if (
        pedidoId !== null &&
        (!ped || (clienteInformado !== null && clienteInformado !== ped.cliente_id))
      )
        throw new ErroCentral(404, 'NAO_ENCONTRADO');
      // A combinação precisa do vínculo aprovado, não de nome ou suposição. Pedido sozinho pode
      // preencher produto/data sem inventar cliente; a variável de cliente fica visível nesse caso.
      const clienteId = ped ? ped.cliente_id : clienteInformado;
      const cliente = clienteId
        ? await db(c)
            .prepare(`SELECT cliente_nome FROM clientes WHERE empresa_id = ? AND id = ?`)
            .bind(e, clienteId)
            .first<{ cliente_nome: string }>()
        : null;
      if (clienteId !== null && !cliente) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const produtos = ped
        ? await db(c)
            .prepare(
              `SELECT DISTINCT pr.nome FROM pedido_itens i JOIN produtos pr ON pr.empresa_id = i.empresa_id AND pr.id = i.produto_id
              WHERE i.empresa_id = ? AND i.pedido_id = ? ORDER BY pr.nome LIMIT 10`,
            )
            .bind(e, ped.id)
            .all<{ nome: string }>()
        : null;
      const cfg = async (dominio: string) => {
        const l = await db(c)
          .prepare(`SELECT dados FROM empresa_config WHERE empresa_id = ? AND dominio = ?`)
          .bind(e, dominio)
          .first<{ dados: string }>();
        return l ? (JSON.parse(l.dados) as Record<string, unknown>) : {};
      };
      const canal = modelo.canal
        ? await db(c)
            .prepare(
              `SELECT horario_atendimento FROM canais_config WHERE empresa_id = ? AND canal = ?`,
            )
            .bind(e, modelo.canal)
            .first<{ horario_atendimento: string | null }>()
        : null;
      const ident = await cfg('identificacao');
      const br = (d: string | null | undefined) => (d ? d.split('-').reverse().join('/') : null);
      return c.json({
        preparado_sem_envio: true,
        aviso: 'Rascunho para revisão. Nada foi enviado.',
        modelo: {
          id: modelo.id,
          titulo: modelo.titulo,
          canal: modelo.canal,
          ativa: modelo.ativa === 1,
        },
        ...prepararMensagem(modelo.texto, {
          nome_cliente: cliente?.cliente_nome ?? null,
          nome_empresa: typeof ident.nome_fantasia === 'string' ? ident.nome_fantasia : null,
          produto:
            produtos && produtos.results.length
              ? produtos.results.map((p) => p.nome).join(', ')
              : null,
          data_entrega: br(ped?.data_entrega_prevista ?? null),
          horario_atendimento: canal?.horario_atendimento ?? null,
        }),
      });
    },
  );
}
