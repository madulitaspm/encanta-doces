import { z } from 'zod';
import type { Context, Hono, MiddlewareHandler } from 'hono';
import { dataLocal, gerarPixCopiaECola } from '@encanta/domain';
import type { Configuracao, Env } from '../config';
import type { Permissao, PrincipalUsuario } from '../auth/rbac';
import { fusoDaEmpresa } from '../central/consultas';
import { ErroCentral } from '../central/tipos';
import { apurarParcela, resumirPorCliente, type ParcelaBruta } from '../caderneta/extrato';
import { MODELO_PADRAO, decidirLembrete, montarMensagem } from '../caderneta/lembrete';

/**
 * Caderneta Encantada — LEITURA. Reaproveita clientes, pedidos, títulos a receber, parcelas,
 * ajustes e alocações já existentes; não cria tabela nem fila. Exige `financeiro:ler` E
 * `clientes:ler` (o nome do cliente é dado protegido). Nada é enviado nem gravado aqui.
 */
type Ambiente = { Bindings: Env; Variables: { config: Configuracao; usuario: PrincipalUsuario } };
type C = Context<Ambiente>;

const SQL_PARCELAS = `
  SELECT pc.cliente_id AS clienteId, pa.id AS parcelaId, t.origem_id AS pedidoId, pa.numero AS numero,
         pa.vencimento AS vencimento,
         pa.valor_centavos + (SELECT COALESCE(SUM(aj.valor_centavos), 0) FROM parcela_ajustes aj
            WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id) AS liquidoCentavos,
         (SELECT COALESCE(SUM(al.valor_centavos), 0) FROM alocacoes al
            WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS alocadoCentavos
    FROM parcelas pa
    JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
    JOIN pedido_clientes pc ON pc.pedido_id = t.origem_id AND pc.empresa_id = t.empresa_id
   WHERE t.empresa_id = ? AND t.natureza = 'receber' AND t.origem_tipo = 'pedido' AND t.estado = 'aberto'
     AND (? IS NULL OR pc.cliente_id = ?)
   ORDER BY pa.vencimento, pa.numero, pa.id LIMIT 2000`;

const PARAM_PIX = z.object({
  chave: z.string().min(1).max(77),
  nome: z.string().min(1).max(60),
  cidade: z.string().min(1).max(40),
  valor_centavos: z.coerce.number().int().positive().max(99_999_999_999).optional(),
  txid: z.string().max(25).optional(),
});

export function registrarRotasCaderneta(
  app: Hono<Ambiente>,
  autenticado: MiddlewareHandler<Ambiente>,
  permissao: (p: Permissao) => MiddlewareHandler<Ambiente>,
  relogio: () => number,
) {
  const u = (c: C) => c.get('usuario');
  const hojeDe = async (c: C) =>
    dataLocal(relogio(), await fusoDaEmpresa(c.env.DB, u(c).empresaId));
  const parcelas = async (c: C, cliente: string | null) =>
    (
      await c.env.DB.prepare(SQL_PARCELAS)
        .bind(u(c).empresaId, cliente, cliente)
        .all<ParcelaBruta>()
    ).results;

  app.get(
    '/api/caderneta',
    autenticado,
    permissao('financeiro:ler'),
    permissao('clientes:ler'),
    async (c) => {
      const hoje = await hojeDe(c);
      const resumo = resumirPorCliente(await parcelas(c, null), hoje);
      const nomes = new Map(
        (
          await c.env.DB.prepare(`SELECT id, cliente_nome FROM clientes WHERE empresa_id = ?`)
            .bind(u(c).empresaId)
            .all<{ id: string; cliente_nome: string }>()
        ).results.map((x) => [x.id, x.cliente_nome]),
      );
      return c.json({
        hoje,
        clientes: resumo.map((r) => ({ ...r, cliente_nome: nomes.get(r.clienteId) ?? null })),
      });
    },
  );

  app.get(
    '/api/caderneta/clientes/:id',
    autenticado,
    permissao('financeiro:ler'),
    permissao('clientes:ler'),
    async (c) => {
      const e = u(c).empresaId;
      const cliente = await c.env.DB.prepare(
        `SELECT id, cliente_nome FROM clientes WHERE empresa_id = ? AND id = ?`,
      )
        .bind(e, c.req.param('id'))
        .first<{ id: string; cliente_nome: string }>();
      if (!cliente) throw new ErroCentral(404, 'NAO_ENCONTRADO');
      const hoje = await hojeDe(c);
      const apuradas = (await parcelas(c, cliente.id)).map((p) => apurarParcela(p, hoje));
      const recebimentos = await c.env.DB.prepare(
        `SELECT al.id, al.parcela_id, al.valor_centavos, al.estorno_de, al.criado_em, mf.data_caixa
           FROM alocacoes al
           JOIN parcelas pa ON pa.id = al.parcela_id AND pa.empresa_id = al.empresa_id
           JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
           JOIN pedido_clientes pc ON pc.pedido_id = t.origem_id AND pc.empresa_id = t.empresa_id
           JOIN movimentos_financeiros mf ON mf.id = al.movimento_id AND mf.empresa_id = al.empresa_id
          WHERE al.empresa_id = ? AND pc.cliente_id = ? AND t.natureza = 'receber'
          ORDER BY mf.data_caixa, al.criado_em, al.id LIMIT 500`,
      )
        .bind(e, cliente.id)
        .all();
      const abertas = apuradas.filter((p) => p.saldoCentavos > 0);
      return c.json({
        hoje,
        cliente,
        parcelas: apuradas,
        recebimentos: recebimentos.results,
        resumo: resumirPorCliente(apuradas, hoje)[0] ?? {
          clienteId: cliente.id,
          pendenteCentavos: 0,
          vencidoCentavos: 0,
          parcelasPendentes: abertas.length,
          proximoVencimento: null,
        },
      });
    },
  );

  /**
   * PRÉVIA dos lembretes de cobrança pelo WhatsApp (Mensageiro dos Encantos prepara; nada é enviado).
   * Aplica `decidirLembrete` (consentimento, vencimento, saldo atual, atendimento humano, janela de
   * 24 h e custo) e monta a mensagem. O envio permanece DESATIVADO: não há envio tarifado autorizado,
   * a integração oficial da Meta não está configurada e não há registro de lembretes já enviados.
   * O contato do cliente nunca sai na resposta.
   */
  app.get(
    '/api/caderneta/lembretes',
    autenticado,
    permissao('financeiro:ler'),
    permissao('clientes:ler'),
    async (c) => {
      const e = u(c).empresaId;
      const agora = relogio();
      const hoje = await hojeDe(c);
      const comPix = c.req.query('com_pix') === '1';
      const resumo = resumirPorCliente(await parcelas(c, null), hoje);
      const clientes = await c.env.DB.prepare(
        `SELECT id, cliente_nome, cliente_contato FROM clientes WHERE empresa_id = ? AND ativo = 1`,
      )
        .bind(e)
        .all<{ id: string; cliente_nome: string; cliente_contato: string | null }>();
      const porId = new Map(clientes.results.map((x) => [x.id, x]));
      const itens = [];
      for (const r of resumo) {
        const cli = porId.get(r.clienteId);
        if (!cli || r.pendenteCentavos <= 0) continue;
        const contato = cli.cliente_contato?.trim() || null;
        let consentimento: 'concedido' | 'revogado' | 'desconhecido' = 'desconhecido';
        let atendimento: 'assistente' | 'humano' = 'assistente';
        let dentroDaJanela = false;
        if (contato) {
          const k = await c.env.DB.prepare(
            `SELECT estado FROM whatsapp_consentimentos WHERE empresa_id = ? AND contato_externo = ?
              ORDER BY registrado_em DESC, id DESC LIMIT 1`,
          )
            .bind(e, contato)
            .first<{ estado: 'concedido' | 'revogado' }>();
          if (k) consentimento = k.estado;
          const v = await c.env.DB.prepare(
            `SELECT ultima_do_cliente_em, atendimento FROM whatsapp_conversas WHERE empresa_id = ? AND contato_externo = ?`,
          )
            .bind(e, contato)
            .first<{ ultima_do_cliente_em: number; atendimento: 'assistente' | 'humano' }>();
          if (v) {
            atendimento = v.atendimento;
            dentroDaJanela = agora - v.ultima_do_cliente_em < 24 * 3_600_000;
          }
        }
        const decisao = decidirLembrete({
          saldoCentavos: r.pendenteCentavos,
          vencimento: r.vencidoCentavos > 0 ? hoje : (r.proximoVencimento ?? '9999-12-31'),
          hoje,
          consentimento,
          atendimento,
          jaEnviadoParaEstaData: false,
          envioSeriaTarifado: !dentroDaJanela,
          tarifadoAutorizado: false,
          temChavePix: comPix,
        });
        itens.push({
          clienteId: r.clienteId,
          cliente_nome: cli.cliente_nome,
          pendenteCentavos: r.pendenteCentavos,
          vencidoCentavos: r.vencidoCentavos,
          temContatoWhatsapp: contato !== null,
          decisao,
          mensagem: montarMensagem(MODELO_PADRAO, cli.cliente_nome, r.pendenteCentavos),
        });
      }
      c.header('cache-control', 'no-store');
      return c.json({
        hoje,
        envio: 'desativado',
        motivoDoEnvioDesativado:
          'Nenhum envio tarifado está autorizado e a integração oficial da WhatsApp Cloud API não está configurada.',
        itens,
      });
    },
  );

  /**
   * Pix Copia e Cola (BR Code do Banco Central) para um valor. Determinístico e sem efeito: não
   * grava a chave nem chama serviço externo. A chave vem na consulta, por isso a resposta é
   * `no-store`.
   */
  app.get(
    '/api/caderneta/pix',
    autenticado,
    permissao('financeiro:ler'),
    permissao('clientes:ler'),
    (c) => {
      const q = PARAM_PIX.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
      if (!q.success) throw new ErroCentral(400, 'PIX_PARAMETROS_INVALIDOS');
      const r = gerarPixCopiaECola({
        chave: q.data.chave,
        nome: q.data.nome,
        cidade: q.data.cidade,
        ...(q.data.valor_centavos !== undefined ? { valorCentavos: q.data.valor_centavos } : {}),
        ...(q.data.txid ? { txid: q.data.txid } : {}),
      });
      if (!r.ok) throw new ErroCentral(400, `PIX_${r.erro}`);
      c.header('cache-control', 'no-store');
      return c.json({ payload: r.payload });
    },
  );
}
