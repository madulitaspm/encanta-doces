import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { Configuracao, Env } from '../config';
import { pode, type Permissao, type PrincipalUsuario } from '../auth/rbac';
import { ErroCentral } from '../central/tipos';
import { consultaFts } from '../agentes/memoria';
import { criarPesquisaSeAutorizada } from '../agentes/pesquisa-tavily';
import { politicaDoPerfil } from '../protecao/politica';
import { montarCopy, montarEstudio, revisarTexto } from '../social/copy';
import { decidirEnvio, TARIFADAS_BLOQUEADAS } from '../social/whatsapp';
import { situacaoDoContato } from '../social/whatsapp-ingestao';
import { estadoDoToken } from '../social/token-meta';
import { LIMITE_DIRETO_BYTES, validarArquivo } from '../social/arquivos';
import { chaveDoObjeto, configR2DoAmbiente, urlParaPublicacao } from '../social/midia-r2';
import { extrairEventos, verificarAssinatura } from '../social/whatsapp';
import { registrarEventosWhatsapp } from '../social/whatsapp-ingestao';

/**
 * M01–M14 (desenvolvimento local; integrações externas DESATIVADAS). Leituras e o simulador de mensagem
 * recebida; qualquer decisão (agendar, cancelar, resolver) passa pela Central via /api/entradas.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;
const PLATAFORMAS = ['instagram', 'facebook', 'whatsapp'] as const;

export function registrarRotasSocial(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
) {
  const u = (c: C) => c.get('usuario');
  const db = (c: C) => c.env.DB;

  app.get('/api/social/contas', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT c.id, c.plataforma, c.nome, c.modo, c.ativa, k.expira_em, k.verificado_em
           FROM social_contas c LEFT JOIN social_credenciais k ON k.empresa_id = c.empresa_id AND k.conta_id = c.id
          WHERE c.empresa_id = ? ORDER BY c.nome`,
      )
      .bind(u(c).empresaId)
      .all<{
        id: string;
        plataforma: string;
        nome: string;
        modo: string;
        ativa: number;
        expira_em: number | null;
        verificado_em: number | null;
      }>();
    const agora = relogio();
    return c.json({
      modo: c.get('config').socialModo,
      contas: r.results.map(({ expira_em, verificado_em, ...conta }) => ({
        ...conta,
        token: {
          estado: estadoDoToken(expira_em, agora, verificado_em !== null),
          expira_em,
        },
      })),
    });
  });

  app.get('/api/social/publicacoes', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT p.id, p.conteudo_id, p.conta_id, p.plataforma, p.legenda, p.material_id, p.agendada_para, p.estado,
                p.id_externo, p.motivo AS observacao, p.hash_aprovado, k.titulo, p.formato,
                (SELECT COUNT(*) FROM social_publicacao_midias x WHERE x.publicacao_id = p.id) AS total_midias
           FROM social_publicacoes p LEFT JOIN conteudos k ON k.empresa_id = p.empresa_id AND k.id = p.conteudo_id
          WHERE p.empresa_id = ? ORDER BY p.agendada_para DESC LIMIT 500`,
      )
      .bind(u(c).empresaId)
      .all();
    return c.json({ modo: c.get('config').socialModo, publicacoes: r.results });
  });

  /** Painel: situação da fila, pendências que exigem a proprietária e caixa de mensagens. */
  app.get('/api/social/painel', autenticado, permissao('conteudo:ler'), async (c) => {
    const emp = u(c).empresaId;
    const estados = await db(c)
      .prepare(
        `SELECT estado, COUNT(*) AS n FROM social_publicacoes WHERE empresa_id = ? GROUP BY estado`,
      )
      .bind(emp)
      .all<{ estado: string; n: number }>();
    const proximas = await db(c)
      .prepare(
        `SELECT id, plataforma, agendada_para FROM social_publicacoes WHERE empresa_id = ? AND estado = 'agendada' AND agendada_para >= ? ORDER BY agendada_para LIMIT 5`,
      )
      .bind(emp, relogio())
      .all();
    const novas = await db(c)
      .prepare(
        `SELECT COUNT(*) AS n FROM social_mensagens WHERE empresa_id = ? AND estado = 'nova'`,
      )
      .bind(emp)
      .first<{ n: number }>();
    const sugestoes = await db(c)
      .prepare(
        `SELECT tipo, item_id, detalhes FROM social_sugestoes WHERE empresa_id = ? AND estado = 'aberta' ORDER BY tipo, criado_em LIMIT 50`,
      )
      .bind(emp)
      .all<{ tipo: string; item_id: string; detalhes: string }>();
    return c.json({
      sugestoes: sugestoes.results.map((x) => ({
        tipo: x.tipo,
        item_id: x.item_id,
        detalhes: JSON.parse(x.detalhes) as unknown,
      })),
      tokens_a_renovar: (
        await db(c)
          .prepare(
            `SELECT c.id, c.nome, k.expira_em FROM social_contas c JOIN social_credenciais k ON k.empresa_id = c.empresa_id AND k.conta_id = c.id
              WHERE c.empresa_id = ? AND c.ativa = 1 AND k.expira_em IS NOT NULL AND k.expira_em < ? ORDER BY k.expira_em`,
          )
          .bind(emp, relogio() + 7 * 86_400_000)
          .all<{ id: string; nome: string; expira_em: number }>()
      ).results,
      modo: c.get('config').socialModo,
      aviso: 'Integrações externas desativadas: nada é publicado nem enviado fora do sistema.',
      publicacoes_por_estado: Object.fromEntries(estados.results.map((e) => [e.estado, e.n])),
      exigem_decisao: estados.results
        .filter((e) => ['incerta', 'requer_intervencao'].includes(e.estado))
        .reduce((a, e) => a + e.n, 0),
      proximas: proximas.results,
      mensagens_novas: novas?.n ?? 0,
    });
  });

  /** Métricas coletadas: totais só de origem `api`; dado simulado aparece marcado e fora dos totais. */
  app.get('/api/social/metricas', autenticado, permissao('conteudo:ler'), async (c) => {
    const r = await db(c)
      .prepare(
        `SELECT m.publicacao_id, m.coletada_em, m.origem, m.alcance, m.curtidas, m.comentarios, m.compartilhamentos
           FROM social_metricas m WHERE m.empresa_id = ? ORDER BY m.coletada_em DESC LIMIT 200`,
      )
      .bind(u(c).empresaId)
      .all<{ origem: string; alcance: number | null }>();
    const reais = r.results.filter((m) => m.origem === 'api');
    return c.json({
      metricas: r.results,
      total_real: reais.length
        ? { alcance: reais.reduce((a, m) => a + (m.alcance ?? 0), 0), registros: reais.length }
        : null,
      aviso:
        'Dados "simulado" não são resultados reais e ficam fora dos totais. O sistema não atribui vendas a publicações: vendas só valem com a evidência registrada em Métricas.',
    });
  });

  /** Caixa unificada (redes + atendimentos) com busca FTS5 opcional. */
  app.get('/api/atendimento/central', autenticado, permissao('clientes:ler'), async (c) => {
    const emp = u(c).empresaId;
    const busca = (c.req.query('q') ?? '').trim();
    if (busca.length > 200) throw new ErroCentral(400, 'BUSCA_INVALIDA');
    const fts = busca ? consultaFts(busca) : '';
    if (busca && !fts) return c.json({ itens: [], busca });
    const redes = fts
      ? await db(c)
          .prepare(
            `SELECT m.id, m.conta_id, m.plataforma, m.contato_externo, m.texto, m.recebida_em, m.estado, m.cliente_id
               FROM social_mensagens_fts JOIN social_mensagens m ON m.rowid = social_mensagens_fts.rowid
              WHERE m.empresa_id = ? AND social_mensagens_fts MATCH ? ORDER BY m.recebida_em DESC LIMIT 100`,
          )
          .bind(emp, fts)
          .all()
      : await db(c)
          .prepare(
            `SELECT id, conta_id, plataforma, contato_externo, texto, recebida_em, estado, cliente_id FROM social_mensagens WHERE empresa_id = ? ORDER BY recebida_em DESC LIMIT 100`,
          )
          .bind(emp)
          .all();
    const atend = fts
      ? await db(c)
          .prepare(
            `SELECT a.id, a.cliente_id, k.cliente_nome, a.canal, a.data, a.observacoes, a.status
               FROM atendimentos_fts JOIN atendimentos a ON a.rowid = atendimentos_fts.rowid
               JOIN clientes k ON k.id = a.cliente_id AND k.empresa_id = a.empresa_id
              WHERE a.empresa_id = ? AND atendimentos_fts MATCH ? ORDER BY a.data DESC LIMIT 100`,
          )
          .bind(emp, fts)
          .all()
      : await db(c)
          .prepare(
            `SELECT a.id, a.cliente_id, k.cliente_nome, a.canal, a.data, a.observacoes, a.status
               FROM atendimentos a JOIN clientes k ON k.id = a.cliente_id AND k.empresa_id = a.empresa_id
              WHERE a.empresa_id = ? ORDER BY a.data DESC, a.criado_em DESC LIMIT 100`,
          )
          .bind(emp)
          .all();
    return c.json({
      busca: busca || null,
      mensagens_rede: redes.results,
      atendimentos: atend.results,
      aviso: 'Nada é enviado por esta tela. Respostas são rascunhos revisados por você.',
    });
  });

  /** Só no modo simulado: registra uma mensagem recebida FICTÍCIA (equivale ao webhook, que segue desativado). */
  app.post('/api/social/simulador/mensagem', autenticado, permissao('clientes:ler'), async (c) => {
    if (c.get('config').socialModo !== 'simulado') throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const corpo = z
      .object({
        plataforma: z.enum(PLATAFORMAS),
        conta_id: z.string().min(1).max(64),
        contato: z.string().trim().min(1).max(200),
        texto: z.string().trim().min(1).max(4000),
        id_externo: z.string().trim().min(1).max(200),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const emp = u(c).empresaId;
    const conta = await db(c)
      .prepare(
        `SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ? AND plataforma = ? AND ativa = 1`,
      )
      .bind(emp, corpo.data.conta_id, corpo.data.plataforma)
      .first();
    if (!conta) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const r = await db(c)
      .prepare(
        `INSERT INTO social_mensagens (id, empresa_id, conta_id, plataforma, id_externo, contato_externo, texto, recebida_em, estado, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'nova', ?) ON CONFLICT (empresa_id, plataforma, id_externo) DO NOTHING`,
      )
      .bind(
        crypto.randomUUID(),
        emp,
        corpo.data.conta_id,
        corpo.data.plataforma,
        corpo.data.id_externo,
        corpo.data.contato,
        corpo.data.texto,
        relogio(),
        relogio(),
      )
      .run();
    return c.json({ criada: r.meta.changes === 1, simulado: true }, 201);
  });

  /**
   * Só no modo simulado: recebe um corpo de webhook do WhatsApp COM assinatura (x-hub-signature-256) e o
   * processa pelo mesmo caminho do webhook real. Segredo = WHATSAPP_APP_SECRET (segredo do Worker).
   * O endpoint público do webhook segue desativado até autorização específica.
   */
  app.post(
    '/api/social/simulador/webhook-whatsapp',
    autenticado,
    permissao('clientes:ler'),
    async (c) => {
      if (c.get('config').socialModo !== 'simulado') throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const bruto = await c.req.text();
      const ok = await verificarAssinatura(
        bruto,
        c.req.header('x-hub-signature-256'),
        c.env.WHATSAPP_APP_SECRET,
      );
      if (!ok) throw new ErroCentral(403, 'ASSINATURA_INVALIDA');
      let json: unknown;
      try {
        json = JSON.parse(bruto);
      } catch {
        throw new ErroCentral(400, 'CORPO_INVALIDO');
      }
      const ev = extrairEventos(json);
      if (!ev) throw new ErroCentral(400, 'CORPO_INVALIDO');
      const contaId = z.string().min(1).max(64).safeParse(c.req.query('conta_id'));
      if (!contaId.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
      const conta = await db(c)
        .prepare(
          `SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ? AND plataforma = 'whatsapp' AND ativa = 1`,
        )
        .bind(u(c).empresaId, contaId.data)
        .first();
      if (!conta) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const r = await registrarEventosWhatsapp(db(c), u(c).empresaId, contaId.data, ev, relogio());
      return c.json({ ...r, simulado: true });
    },
  );

  /** WhatsApp: janela de atendimento, atendimento humano, entrega e custos informados pela Meta (só leitura). */
  app.get('/api/social/whatsapp/resumo', autenticado, permissao('clientes:ler'), async (c) => {
    const emp = u(c).empresaId;
    const agora = relogio();
    const conv = await db(c)
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN ultima_do_cliente_em > ? THEN 1 ELSE 0 END) AS janela_aberta,
                SUM(CASE WHEN atendimento = 'humano' THEN 1 ELSE 0 END) AS humano
           FROM whatsapp_conversas WHERE empresa_id = ?`,
      )
      .bind(agora - 24 * 60 * 60 * 1000, emp)
      .first<{ total: number; janela_aberta: number | null; humano: number | null }>();
    const st = await db(c)
      .prepare(
        `SELECT status, COUNT(*) AS n FROM whatsapp_status WHERE empresa_id = ? GROUP BY status`,
      )
      .bind(emp)
      .all<{ status: string; n: number }>();
    const custo = await db(c)
      .prepare(
        `SELECT categoria, COUNT(*) AS n FROM whatsapp_status
          WHERE empresa_id = ? AND status = 'sent' AND cobravel = 1 AND ocorrido_em >= ? GROUP BY categoria`,
      )
      .bind(emp, agora - 30 * 24 * 60 * 60 * 1000)
      .all<{ categoria: string | null; n: number }>();
    return c.json({
      conversas: {
        total: conv?.total ?? 0,
        janela_aberta: conv?.janela_aberta ?? 0,
        atendimento_humano: conv?.humano ?? 0,
      },
      entrega: Object.fromEntries(st.results.map((r) => [r.status, r.n])),
      mensagens_cobraveis_30_dias: custo.results.map((r) => ({
        categoria: r.categoria ?? 'sem_categoria',
        quantidade: r.n,
      })),
      observacao:
        'Quantidades informadas pela Meta. Valores em reais dependem da tabela de preços contratada: não calculados nem estimados.',
    });
  });

  /**
   * Biblioteca de mídias — validação NO SERVIDOR: tipo pelos bytes, tamanho e SHA-256 calculado aqui.
   * Com `?guardar=1` e o binding privado `MIDIAS`, grava por conteúdo (o R2 recusa corpo cujo hash difere).
   * Sem o binding nada é gravado: o armazenamento remoto segue desativado.
   */
  app.post('/api/materiais/arquivos/validar', autenticado, permissao('conteudo:ler'), async (c) => {
    if (!pode(u(c), 'entradas:criar')) throw new ErroCentral(403, 'SEM_PERMISSAO');
    const declarado = Number(c.req.header('content-length') ?? '0');
    if (declarado > LIMITE_DIRETO_BYTES) throw new ErroCentral(422, 'ARQUIVO_GRANDE_DEMAIS');
    const bytes = await c.req.arrayBuffer();
    const r = await validarArquivo(bytes, c.req.header('content-type'));
    if (!r.ok)
      throw new ErroCentral(r.motivo === 'GRANDE_DEMAIS' ? 422 : 400, `ARQUIVO_${r.motivo}`);
    const material = await db(c)
      .prepare(
        `SELECT id, nome FROM materiais WHERE empresa_id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo' LIMIT 1`,
      )
      .bind(u(c).empresaId, r.sha256)
      .first<{ id: string; nome: string }>();
    let guardado = false;
    let aviso: string | null = null;
    if (c.req.query('guardar') === '1') {
      if (!c.env.MIDIAS) aviso = 'ARMAZENAMENTO_DESATIVADO';
      else {
        await c.env.MIDIAS.put(chaveDoObjeto(u(c).empresaId, r.sha256), bytes, {
          sha256: r.sha256,
          httpMetadata: { contentType: r.tipo },
        });
        guardado = true;
      }
    }
    return c.json({
      sha256: r.sha256,
      tipo: r.tipo,
      tamanho: r.tamanho,
      material_aprovado: material ?? null,
      guardado,
      aviso,
    });
  });

  /** Confirma, pelo binding (sem assinatura S3), que o objeto existe e tem o tamanho esperado. */
  app.post(
    '/api/materiais/arquivos/confirmar',
    autenticado,
    permissao('conteudo:ler'),
    async (c) => {
      const corpo = z
        .object({ sha256: z.string().regex(/^[0-9a-f]{64}$/) })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
      if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
      if (!c.env.MIDIAS) return c.json({ armazenado: false, aviso: 'ARMAZENAMENTO_DESATIVADO' });
      const o = await c.env.MIDIAS.head(chaveDoObjeto(u(c).empresaId, corpo.data.sha256));
      return c.json({ armazenado: o !== null, tamanho: o?.size ?? null });
    },
  );

  /** URL temporária (S3 assinada) de um material APROVADO e ATIVO da própria empresa; senão 404. */
  app.get(
    '/api/materiais/arquivos/:sha256/url',
    autenticado,
    permissao('conteudo:ler'),
    async (c) => {
      const m = await urlParaPublicacao(
        db(c),
        configR2DoAmbiente(c.env),
        u(c).empresaId,
        c.req.param('sha256'),
      );
      if (!m) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      return c.json({ url: m.url, tipo: m.tipo, expira_em_s: 900 });
    },
  );

  /** Só no modo simulado: registra a validade FICTÍCIA do token de uma conta (o token real nunca vai ao D1). */
  app.post('/api/social/simulador/token', autenticado, permissao('conteudo:ler'), async (c) => {
    if (c.get('config').socialModo !== 'simulado') throw new ErroCentral(404, 'NAO_ENCONTRADO');
    if (!pode(u(c), 'entradas:criar')) throw new ErroCentral(403, 'SEM_PERMISSAO');
    const corpo = z
      .object({ conta_id: z.string().min(1).max(64), dias: z.number().int().min(-30).max(120) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const conta = await db(c)
      .prepare(`SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ?`)
      .bind(u(c).empresaId, corpo.data.conta_id)
      .first();
    if (!conta) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const agora = relogio();
    await db(c)
      .prepare(
        `INSERT INTO social_credenciais (conta_id, empresa_id, expira_em, verificado_em, origem) VALUES (?, ?, ?, ?, 'simulado')
         ON CONFLICT (empresa_id, conta_id) DO UPDATE SET expira_em = excluded.expira_em, verificado_em = excluded.verificado_em`,
      )
      .bind(corpo.data.conta_id, u(c).empresaId, agora + corpo.data.dias * 86_400_000, agora)
      .run();
    return c.json(
      { estado: estadoDoToken(agora + corpo.data.dias * 86_400_000, agora, true), simulado: true },
      201,
    );
  });

  /**
   * WhatsApp (simulado): decide e REGISTRA um envio sem enviar nada. Regras: consentimento revogado e
   * atendimento humano bloqueiam; texto livre só na janela de 24 h; modelo (possivelmente tarifado) fica
   * BLOQUEADO até autorização expressa (WHATSAPP_TARIFADAS_AUTORIZADAS=1 — as tarifas vigentes devem ser
   * conferidas na documentação oficial antes; nenhum valor é presumido aqui).
   */
  app.post('/api/social/whatsapp/enviar', autenticado, permissao('clientes:ler'), async (c) => {
    if (c.get('config').socialModo !== 'simulado') throw new ErroCentral(404, 'NAO_ENCONTRADO');
    if (!pode(u(c), 'entradas:criar')) throw new ErroCentral(403, 'SEM_PERMISSAO');
    const corpo = z
      .object({
        conta_id: z.string().min(1).max(64),
        contato: z.string().trim().min(1).max(200),
        tipo: z.enum(['texto_livre', 'modelo']),
        texto: z.string().trim().min(1).max(4096),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const emp = u(c).empresaId;
    const conta = await db(c)
      .prepare(
        `SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ? AND plataforma = 'whatsapp' AND ativa = 1`,
      )
      .bind(emp, corpo.data.conta_id)
      .first();
    if (!conta) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const agora = relogio();
    const situacao = await situacaoDoContato(db(c), emp, corpo.data.contato);
    let d = decidirEnvio(situacao, corpo.data.tipo, agora, 'humano');
    if (d.permitido && corpo.data.tipo === 'modelo' && c.env.WHATSAPP_TARIFADAS_AUTORIZADAS !== '1')
      d = { permitido: false, motivo: TARIFADAS_BLOQUEADAS };
    await db(c)
      .prepare(
        `INSERT INTO whatsapp_envios (id, empresa_id, conta_id, contato_externo, tipo, conteudo, estado, explicacao, criado_por, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        emp,
        corpo.data.conta_id,
        corpo.data.contato,
        corpo.data.tipo,
        corpo.data.texto,
        d.permitido ? 'simulada' : 'bloqueada',
        d.permitido ? null : d.motivo,
        u(c).id,
        agora,
      )
      .run();
    return c.json(
      {
        estado: d.permitido ? 'simulada' : 'bloqueada',
        explicacao: d.permitido ? null : d.motivo,
        simulado: true,
      },
      d.permitido ? 201 : 200,
    );
  });

  /** Troca o atendimento da conversa entre o assistente e uma pessoa (a pessoa assume; o assistente se cala). */
  app.post(
    '/api/social/whatsapp/atendimento',
    autenticado,
    permissao('clientes:ler'),
    async (c) => {
      if (!pode(u(c), 'entradas:criar')) throw new ErroCentral(403, 'SEM_PERMISSAO');
      const corpo = z
        .object({
          contato: z.string().trim().min(1).max(200),
          atendimento: z.enum(['assistente', 'humano']),
        })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
      if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
      const r = await db(c)
        .prepare(
          `UPDATE whatsapp_conversas SET atendimento = ?, atualizado_em = ? WHERE empresa_id = ? AND contato_externo = ?`,
        )
        .bind(corpo.data.atendimento, relogio(), u(c).empresaId, corpo.data.contato)
        .run();
      if (r.meta.changes < 1) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      return c.json({ atendimento: corpo.data.atendimento });
    },
  );

  /** Histórico de uma conversa: mensagens recebidas e envios (simulados ou bloqueados), em ordem. */
  app.get('/api/social/whatsapp/conversa', autenticado, permissao('clientes:ler'), async (c) => {
    const contato = z.string().trim().min(1).max(200).safeParse(c.req.query('contato'));
    if (!contato.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const emp = u(c).empresaId;
    const [rec, env] = await Promise.all([
      db(c)
        .prepare(
          `SELECT texto, recebida_em AS em FROM social_mensagens WHERE empresa_id = ? AND plataforma = 'whatsapp' AND contato_externo = ? ORDER BY recebida_em DESC LIMIT 100`,
        )
        .bind(emp, contato.data)
        .all<{ texto: string; em: number }>(),
      db(c)
        .prepare(
          `SELECT conteudo AS texto, criado_em AS em, estado, explicacao, tipo FROM whatsapp_envios WHERE empresa_id = ? AND contato_externo = ? ORDER BY criado_em DESC LIMIT 100`,
        )
        .bind(emp, contato.data)
        .all<{
          texto: string;
          em: number;
          estado: string;
          explicacao: string | null;
          tipo: string;
        }>(),
    ]);
    const s = await situacaoDoContato(db(c), emp, contato.data);
    return c.json({
      situacao: {
        janela_aberta: s.ultimaDoClienteEm !== null && relogio() - s.ultimaDoClienteEm < 86_400_000,
        consentimento: s.consentimento,
        atendimento: s.atendimento,
      },
      mensagens: [
        ...rec.results.map((m) => ({ sentido: 'recebida' as const, texto: m.texto, em: m.em })),
        ...env.results.map((m) => ({
          sentido: 'enviada' as const,
          texto: m.texto,
          em: m.em,
          estado: m.estado,
          explicacao: m.explicacao,
          tipo: m.tipo,
        })),
      ].sort((a, b) => a.em - b.em),
    });
  });

  /** Copywriting estruturado (provedor simulado/determinístico; nada é gravado). */
  app.post('/api/social/copy', autenticado, permissao('conteudo:ler'), async (c) => {
    const corpo = z
      .object({
        objetivo: z.enum(['divulgar', 'promocao', 'recompra', 'combo']),
        plataforma: z.enum(PLATAFORMAS),
        produto_id: z.string().min(1).max(64).optional(),
        tom: z.enum(['carinhoso', 'direto', 'festivo']).default('carinhoso'),
        detalhe: z.string().trim().min(3).max(500).optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const emp = u(c).empresaId;
    if (corpo.data.produto_id && !pode(u(c), 'cardapio:ler'))
      throw new ErroCentral(403, 'SEM_PERMISSAO');
    const produto = corpo.data.produto_id
      ? await db(c)
          .prepare(`SELECT nome FROM produtos WHERE empresa_id = ? AND id = ?`)
          .bind(emp, corpo.data.produto_id)
          .first<{ nome: string }>()
      : null;
    if (corpo.data.produto_id && !produto) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const empresa = await db(c)
      .prepare(`SELECT nome FROM empresas WHERE id = ?`)
      .bind(emp)
      .first<{ nome: string }>();
    return c.json(
      montarCopy({
        objetivo: corpo.data.objetivo,
        plataforma: corpo.data.plataforma,
        produto: produto?.nome ?? null,
        empresa: empresa?.nome ?? null,
        tom: corpo.data.tom,
        detalhe: corpo.data.detalhe ?? null,
      }),
    );
  });

  /**
   * F01: Estúdio de Copywriting. Formatos × estruturas (AIDA/PAS/BAB/FAB), revisão e variação.
   * Só lê dados do sistema (produto, preço vigente, campanha) e o que foi informado; não grava.
   */
  app.post('/api/social/copy/estudio', autenticado, permissao('conteudo:ler'), async (c) => {
    const corpo = z
      .object({
        acao: z.enum(['criar', 'variar', 'revisar']).default('criar'),
        formato: z
          .enum(['legenda', 'reels', 'stories', 'carrossel', 'venda', 'whatsapp', 'objecao'])
          .default('legenda'),
        estrutura: z.enum(['livre', 'aida', 'pas', 'bab', 'fab']).default('livre'),
        objetivo: z.enum(['divulgar', 'promocao', 'recompra', 'combo']).default('divulgar'),
        plataforma: z.enum(PLATAFORMAS).default('instagram'),
        produto_id: z.string().min(1).max(64).optional(),
        campanha_id: z.string().min(1).max(64).optional(),
        publico: z.string().trim().min(2).max(120).optional(),
        tom: z.enum(['carinhoso', 'direto', 'festivo']).default('carinhoso'),
        detalhe: z.string().trim().min(3).max(500).optional(),
        objecao: z.string().trim().min(3).max(300).optional(),
        incluir_preco: z.boolean().default(false),
        texto: z.string().trim().min(1).max(4000).optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!corpo.success) throw new ErroCentral(400, 'CORPO_INVALIDO');
    const d = corpo.data;
    if (d.acao === 'revisar') {
      if (!d.texto) throw new ErroCentral(400, 'CORPO_INVALIDO');
      return c.json({ acao: 'revisar', ...revisarTexto(d.texto, d.plataforma) });
    }
    const emp = u(c).empresaId;
    if ((d.produto_id || d.incluir_preco) && !pode(u(c), 'cardapio:ler'))
      throw new ErroCentral(403, 'SEM_PERMISSAO');
    // N2: preço de venda só para quem a política de proteção permite.
    if (d.incluir_preco && !politicaDoPerfil(u(c).perfil).precoDeVenda)
      throw new ErroCentral(403, 'SEM_PERMISSAO');
    const produto = d.produto_id
      ? await db(c)
          .prepare(
            `SELECT p.nome, (SELECT preco_centavos FROM precos_produto x WHERE x.empresa_id = p.empresa_id AND x.produto_id = p.id ORDER BY registrado_em DESC, id DESC LIMIT 1) AS preco
               FROM produtos p WHERE p.empresa_id = ? AND p.id = ?`,
          )
          .bind(emp, d.produto_id)
          .first<{ nome: string; preco: number | null }>()
      : null;
    if (d.produto_id && !produto) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const campanha = d.campanha_id
      ? await db(c)
          .prepare(
            `SELECT titulo FROM conteudos WHERE empresa_id = ? AND id = ? AND categoria = 'campanha'`,
          )
          .bind(emp, d.campanha_id)
          .first<{ titulo: string }>()
      : null;
    if (d.campanha_id && !campanha) throw new ErroCentral(404, 'NAO_ENCONTRADO');
    const empresa = await db(c)
      .prepare(`SELECT nome FROM empresas WHERE id = ?`)
      .bind(emp)
      .first<{ nome: string }>();
    const preco = d.incluir_preco ? (produto?.preco ?? null) : null;
    const base = {
      objetivo: d.objetivo,
      plataforma: d.plataforma,
      produto: produto?.nome ?? null,
      empresa: empresa?.nome ?? null,
      detalhe: d.detalhe ?? null,
      formato: d.formato,
      estrutura: d.estrutura,
      publico: d.publico ?? null,
      campanha: campanha?.titulo ?? null,
      precoCentavos: preco,
      objecao: d.objecao ?? null,
    };
    const aviso =
      d.incluir_preco && preco === null
        ? 'O produto não tem preço vigente registrado: o preço não foi incluído (nada foi inventado).'
        : null;
    if (d.acao === 'variar') {
      const tons = ['carinhoso', 'direto', 'festivo'] as const;
      return c.json({
        acao: 'variar',
        aviso,
        variacoes: tons.map((tom) => ({ tom, ...montarEstudio({ ...base, tom }) })),
      });
    }
    return c.json({ acao: 'criar', aviso, ...montarEstudio({ ...base, tom: d.tom }) });
  });

  /** Tendências (M12): usa os controles existentes do Tavily; sem ativação não consulta nada. */
  app.get('/api/social/tendencias', autenticado, permissao('conteudo:ler'), async (c) => {
    const ativa = criarPesquisaSeAutorizada(c.env) !== null;
    return c.json({
      disponivel: false,
      explicacao: ativa
        ? 'A pesquisa está autorizada, mas só os Guardiões habilitados a consultam, pela ferramenta de pesquisa (com limite de créditos).'
        : 'Pesquisa externa desativada (Tavily não autorizado): nenhuma tendência é inventada.',
    });
  });
}
