import { z } from 'zod';
import { permitirTentativa } from '../acesso/limitador';
import { novoId } from '../acesso/nucleo';

/**
 * Integração comercial com a Hotmart (webhooks v2.0.0).
 *  - Caminho exato `/webhooks/hotmart`, FORA de `/api/*`, DESLIGADO por padrão (404 como se não existisse).
 *  - Autenticidade: cabeçalho `X-HOTMART-HOTTOK` comparado em tempo constante com o segredo do Worker.
 *    Falhas repetidas por origem são limitadas.
 *  - Duplicados: o `id` do evento é a chave primária (reentrega responde 200 sem reaplicar).
 *  - Fora de ordem: evento com `creation_date` anterior ao último aplicado à mesma compra é registrado e ignorado.
 *  - Nada de cartão: só e-mail, códigos da Hotmart, valores e datas. Respostas sem detalhes.
 *  - Quem decide o acesso é o SERVIDOR (estado + `acesso_ate`); o cliente nunca informa o próprio estado.
 */
export interface AmbienteHotmart {
  DB?: D1Database | undefined;
  HOTMART_WEBHOOK_ATIVO?: string | undefined;
  HOTMART_HOTTOK?: string | undefined;
  /** Opcional: só eventos deste produto são aplicados. */
  HOTMART_PRODUTO_ID?: string | undefined;
  /** '1': tudo o que chegar é marcado como TESTE (separado dos números reais no painel). */
  HOTMART_MODO_TESTE?: string | undefined;
}
export const CAMINHO_WEBHOOK_HOTMART = '/webhooks/hotmart';
const LIMITE_CORPO = 256 * 1024;
const DIA = 86_400_000;
/** Tolerância após o fim do período pago quando a cobrança atrasa (inadimplência). */
export const CARENCIA_ATRASO_MS = 5 * DIA;
/** Sem data de próxima cobrança, considera um ciclo mensal com folga. */
const CICLO_PADRAO_MS = 35 * DIA;

export type EstadoCompra =
  | 'ativa'
  | 'atrasada'
  | 'cancelada'
  | 'reembolsada'
  | 'contestada'
  | 'expirada';

const resposta = (status: number, corpo = '') =>
  new Response(corpo, {
    status,
    headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
  });

const Texto = z.union([z.string(), z.number()]).transform((v) => String(v).trim());
const Evento = z
  .object({
    id: Texto.pipe(z.string().min(1).max(100)),
    creation_date: z.number().int().positive().max(9_999_999_999_999),
    event: z.string().min(1).max(60),
    data: z.record(z.unknown()).default({}),
  })
  .passthrough();

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const txt = (v: unknown, max = 200): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
};
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

export interface EventoNormalizado {
  id: string;
  evento: string;
  criadoNaHotmart: number;
  email: string | null;
  assinante: string | null;
  transacao: string | null;
  produtoId: string | null;
  valorCentavos: number | null;
  moeda: string | null;
  recorrencia: number | null;
  proximaCobranca: number | null;
}

export function normalizar(e: z.infer<typeof Evento>): EventoNormalizado {
  const d = obj(e.data);
  const compra = obj(d.purchase);
  const assinatura = obj(d.subscription);
  const assinanteObj = obj(d.subscriber);
  const assinanteDaAssinatura = obj(assinatura.subscriber);
  const produto = obj(d.product);
  const produtoDaAssinatura = obj(assinatura.product);
  const preco = obj(compra.price);
  const email =
    txt(obj(d.buyer).email, 254) ??
    txt(assinanteObj.email, 254) ??
    txt(assinanteDaAssinatura.email, 254);
  const valor = num(preco.value);
  return {
    id: e.id,
    evento: e.event,
    criadoNaHotmart: e.creation_date,
    email: email ? email.toLowerCase() : null,
    assinante: txt(assinanteObj.code, 80) ?? txt(assinanteDaAssinatura.code, 80),
    transacao: txt(compra.transaction, 80),
    produtoId: txt(produto.id, 40) ?? txt(produtoDaAssinatura.id, 40),
    valorCentavos: valor === null ? null : Math.round(valor * 100),
    moeda: txt(preco.currency_value, 8),
    recorrencia: num(compra.recurrence_number),
    proximaCobranca:
      num(compra.date_next_charge) ?? num(d.date_next_charge) ?? num(assinatura.date_next_charge),
  };
}

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
}
/** Tempo constante: compara os resumos SHA-256 (tamanho fixo), nunca as strings. */
export async function hottokConfere(recebido: string | null, esperado: string): Promise<boolean> {
  if (!recebido || !esperado) return false;
  const [a, b] = await Promise.all([digest(recebido), digest(esperado)]);
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i]! ^ b[i]!;
  return r === 0;
}

interface LinhaCompra {
  id: string;
  assinante_codigo: string | null;
  transacao: string | null;
  estado: EstadoCompra;
  acesso_ate: number | null;
  ultimo_evento_em: number;
}

export type ResultadoEvento = 'aplicado' | 'fora_de_ordem' | 'ignorado' | 'duplicado';

const EVENTOS_ATIVAM = new Set(['PURCHASE_APPROVED', 'PURCHASE_COMPLETE']);
const EVENTOS_DE_COMPRA = new Set([
  ...EVENTOS_ATIVAM,
  'PURCHASE_DELAYED',
  'PURCHASE_CANCELED',
  'PURCHASE_EXPIRED',
  'PURCHASE_PROTEST',
  'PURCHASE_REFUNDED',
  'PURCHASE_CHARGEBACK',
]);
const EVENTOS_DE_ASSINATURA = new Set([
  'SUBSCRIPTION_CANCELLATION',
  'UPDATE_SUBSCRIPTION_CHARGE_DATE',
]);

/** Aplica UM evento já autenticado. Idempotente por `id`; seguro contra reentrega e ordem trocada. */
export async function aplicarEvento(
  db: D1Database,
  ev: EventoNormalizado,
  opcoes: { teste: boolean; produtoId?: string | undefined; agora: number },
): Promise<{ resultado: ResultadoEvento; compraId?: string }> {
  const { agora } = opcoes;
  const teste = opcoes.teste ? 1 : 0;
  // Reserva o id do evento ANTES de qualquer efeito: duas entregas simultâneas, só uma segue.
  const reserva = await db
    .prepare(
      `INSERT INTO hotmart_eventos (id, evento, criado_na_hotmart, resultado, teste, recebido_em)
       VALUES (?, ?, ?, 'aplicado', ?, ?) ON CONFLICT (id) DO NOTHING`,
    )
    .bind(ev.id, ev.evento, ev.criadoNaHotmart, teste, agora)
    .run();
  if ((reserva.meta?.changes ?? 0) === 0) return { resultado: 'duplicado' };

  const registrar = async (
    resultado: Exclude<ResultadoEvento, 'duplicado'>,
    motivo: string | null,
    compraId: string | null,
  ) => {
    await db
      .prepare(`UPDATE hotmart_eventos SET resultado = ?, motivo = ?, compra_id = ? WHERE id = ?`)
      .bind(resultado, motivo, compraId, ev.id)
      .run();
    return compraId ? { resultado, compraId } : { resultado };
  };

  try {
    if (opcoes.produtoId && ev.produtoId && ev.produtoId !== opcoes.produtoId)
      return await registrar('ignorado', 'produto_diferente', null);
    if (!EVENTOS_DE_COMPRA.has(ev.evento) && !EVENTOS_DE_ASSINATURA.has(ev.evento))
      return await registrar('ignorado', 'sem_efeito', null);

    let linha: LinhaCompra | null = null;
    const colunas = `id, assinante_codigo, transacao, estado, acesso_ate, ultimo_evento_em`;
    if (ev.assinante)
      linha = await db
        .prepare(`SELECT ${colunas} FROM hotmart_compras WHERE assinante_codigo = ?`)
        .bind(ev.assinante)
        .first<LinhaCompra>();
    if (!linha && ev.transacao)
      linha = await db
        .prepare(`SELECT ${colunas} FROM hotmart_compras WHERE transacao = ?`)
        .bind(ev.transacao)
        .first<LinhaCompra>();
    // Eventos de assinatura sem código conhecido: só casam pelo e-mail quando há UMA compra com esse e-mail.
    if (!linha && !ev.transacao && ev.email) {
      const c = await db
        .prepare(`SELECT ${colunas} FROM hotmart_compras WHERE email = ? LIMIT 2`)
        .bind(ev.email)
        .all<LinhaCompra>();
      if (c.results.length === 1) linha = c.results[0]!;
    }

    if (linha && ev.criadoNaHotmart < linha.ultimo_evento_em)
      return await registrar('fora_de_ordem', 'mais_antigo_que_o_estado', linha.id);

    // Estado e acesso resultantes do evento.
    let estado: EstadoCompra;
    let acessoAte: number | null = linha?.acesso_ate ?? null;
    switch (ev.evento) {
      case 'PURCHASE_APPROVED':
      case 'PURCHASE_COMPLETE': {
        estado = 'ativa';
        const novo = ev.proximaCobranca ?? ev.criadoNaHotmart + CICLO_PADRAO_MS;
        acessoAte = Math.max(acessoAte ?? 0, novo);
        break;
      }
      case 'PURCHASE_DELAYED':
        estado = 'atrasada'; // acesso segue até `acesso_ate` + carência (decidido na consulta)
        break;
      case 'PURCHASE_CANCELED':
      case 'SUBSCRIPTION_CANCELLATION':
        estado = 'cancelada'; // mantém o período já pago
        if (ev.proximaCobranca) acessoAte = ev.proximaCobranca;
        break;
      case 'PURCHASE_EXPIRED':
        estado = 'expirada';
        acessoAte = null;
        break;
      case 'PURCHASE_PROTEST':
        estado = 'contestada';
        acessoAte = null;
        break;
      case 'PURCHASE_REFUNDED':
      case 'PURCHASE_CHARGEBACK':
        estado = 'reembolsada';
        acessoAte = null;
        break;
      default: {
        // UPDATE_SUBSCRIPTION_CHARGE_DATE: só atualiza o fim do período, sem mudar o estado.
        if (!linha) return await registrar('ignorado', 'compra_desconhecida', null);
        estado = linha.estado;
        if (ev.proximaCobranca && (estado === 'ativa' || estado === 'atrasada'))
          acessoAte = ev.proximaCobranca;
      }
    }

    if (!linha) {
      if (!ev.email) return await registrar('ignorado', 'sem_email', null);
      if (!EVENTOS_ATIVAM.has(ev.evento) && ev.evento !== 'PURCHASE_DELAYED')
        // Reembolso/cancelamento de algo que nunca vimos: registra o evento, não cria acesso.
        return await registrar('ignorado', 'compra_desconhecida', null);
      const id = novoId();
      await db
        .prepare(
          `INSERT INTO hotmart_compras (id, assinante_codigo, transacao, email, produto_id, estado, acesso_ate,
             valor_centavos, moeda, recorrencia, ultimo_evento_em, teste, criado_em, atualizado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          ev.assinante,
          ev.transacao,
          ev.email,
          ev.produtoId,
          estado,
          acessoAte,
          ev.valorCentavos,
          ev.moeda,
          ev.recorrencia,
          ev.criadoNaHotmart,
          teste,
          agora,
          agora,
        )
        .run();
      return await registrar('aplicado', null, id);
    }

    await db
      .prepare(
        `UPDATE hotmart_compras
            SET estado = ?, acesso_ate = ?, ultimo_evento_em = ?, atualizado_em = ?,
                assinante_codigo = COALESCE(assinante_codigo, ?),
                valor_centavos = COALESCE(?, valor_centavos), moeda = COALESCE(?, moeda),
                recorrencia = COALESCE(?, recorrencia)
          WHERE id = ?`,
      )
      .bind(
        estado,
        acessoAte,
        ev.criadoNaHotmart,
        agora,
        ev.assinante,
        ev.valorCentavos,
        ev.moeda,
        ev.recorrencia,
        linha.id,
      )
      .run();
    return await registrar('aplicado', null, linha.id);
  } catch (e) {
    // Falha inesperada: libera o id para que a REENTREGA da Hotmart seja processada (resposta 5xx).
    await db
      .prepare(`DELETE FROM hotmart_eventos WHERE id = ?`)
      .bind(ev.id)
      .run()
      .catch(() => {});
    throw e;
  }
}

/** Efeito pós-evento (ex.: e-mail com o link de cadastro). 'falha' => 5xx e a Hotmart reenvia o evento. */
export type AposAplicar = (compraId: string) => Promise<'ok' | 'falha'>;

export async function tratarWebhookHotmart(
  req: Request,
  env: AmbienteHotmart,
  agora: number = Date.now(),
  aposAplicar?: AposAplicar,
): Promise<Response> {
  if (env.HOTMART_WEBHOOK_ATIVO !== '1') return resposta(404);
  if (new URL(req.url).pathname !== CAMINHO_WEBHOOK_HOTMART) return resposta(404);
  if (req.method !== 'POST') return resposta(405);
  if (!env.DB || !env.HOTMART_HOTTOK || env.HOTMART_HOTTOK.length < 8) return resposta(503);
  const origem = req.headers.get('cf-connecting-ip') ?? 'local';
  if (!(await hottokConfere(req.headers.get('x-hotmart-hottok'), env.HOTMART_HOTTOK))) {
    const ainda = await permitirTentativa(env.DB, {
      acao: 'hotmart-hottok-invalido',
      origem,
      limite: 20,
      janelaMs: 3_600_000,
      agora,
    });
    return resposta(ainda ? 401 : 429);
  }
  const declarado = Number(req.headers.get('content-length') ?? '0');
  if (declarado > LIMITE_CORPO) return resposta(413);
  const bruto = await req.text();
  if (bruto.length > LIMITE_CORPO) return resposta(413);
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    return resposta(400);
  }
  const ev = Evento.safeParse(json);
  if (!ev.success) return resposta(400);
  try {
    const normal = normalizar(ev.data);
    const r = await aplicarEvento(env.DB, normal, {
      teste: env.HOTMART_MODO_TESTE === '1',
      produtoId: env.HOTMART_PRODUTO_ID,
      agora,
    });
    if (r.resultado === 'aplicado' && r.compraId && aposAplicar) {
      if ((await aposAplicar(r.compraId)) === 'falha') {
        // Libera o id do evento: a reentrega da Hotmart refaz o envio do e-mail (estado já é idempotente).
        await env.DB.prepare(`DELETE FROM hotmart_eventos WHERE id = ?`).bind(normal.id).run();
        return resposta(500);
      }
    }
  } catch {
    return resposta(500); // a Hotmart reenvia
  }
  return resposta(200, 'ok');
}

/* ---------- Consultas usadas por login, cadastro e painel ---------- */

/**
 * Situação comercial de uma empresa. Empresas SEM compra vinculada (a Encanta Doces, a fundadora, contas
 * anteriores ao módulo) nunca são afetadas: 'sem_compra'.
 */
export async function situacaoComercial(
  db: D1Database,
  empresaId: string,
  agora: number,
): Promise<'sem_compra' | 'liberado' | 'bloqueado'> {
  const r = await db
    .prepare(`SELECT estado, acesso_ate FROM hotmart_compras WHERE empresa_id = ?`)
    .bind(empresaId)
    .all<{ estado: EstadoCompra; acesso_ate: number | null }>();
  if (r.results.length === 0) return 'sem_compra';
  return r.results.some((c) => acessoVale(c.estado, c.acesso_ate, agora))
    ? 'liberado'
    : 'bloqueado';
}

export function acessoVale(estado: EstadoCompra, acessoAte: number | null, agora: number): boolean {
  if (acessoAte === null) return false;
  if (estado === 'ativa' || estado === 'cancelada') return agora <= acessoAte;
  if (estado === 'atrasada') return agora <= acessoAte + CARENCIA_ATRASO_MS;
  return false; // reembolsada, contestada, expirada
}

/** A compra que a cliente comprova no cadastro: e-mail igual, ainda não usada e com acesso válido. */
export async function compraParaCadastro(
  db: D1Database,
  email: string,
  transacao: string,
  agora: number,
): Promise<{ id: string } | null> {
  const c = await db
    .prepare(
      `SELECT id, estado, acesso_ate FROM hotmart_compras
        WHERE transacao = ? AND email = ? AND empresa_id IS NULL`,
    )
    .bind(transacao.trim(), email.trim().toLowerCase())
    .first<{ id: string; estado: EstadoCompra; acesso_ate: number | null }>();
  return c && acessoVale(c.estado, c.acesso_ate, agora) ? { id: c.id } : null;
}

/** Reivindica a compra para (empresa, usuário) de forma atômica: só uma requisição vence. */
export async function vincularCompra(
  db: D1Database,
  p: { compraId: string; empresaId: string; usuarioId: string; agora: number },
): Promise<boolean> {
  const r = await db
    .prepare(
      `UPDATE hotmart_compras SET empresa_id = ?, usuario_id = ?, vinculada_em = ?, atualizado_em = ?
        WHERE id = ? AND empresa_id IS NULL`,
    )
    .bind(p.empresaId, p.usuarioId, p.agora, p.agora, p.compraId)
    .run();
  return (r.meta?.changes ?? 0) === 1;
}
export async function desvincularCompra(db: D1Database, compraId: string): Promise<void> {
  await db
    .prepare(
      `UPDATE hotmart_compras SET empresa_id = NULL, usuario_id = NULL, vinculada_em = NULL WHERE id = ?`,
    )
    .bind(compraId)
    .run();
}

export interface ResumoComercial {
  teste: boolean;
  clientes_ativas: number;
  assinaturas: Record<EstadoCompra, number>;
  inadimplentes: number;
  cancelamentos: number;
  reembolsos: number;
  contestacoes: number;
  receita_recorrente_mensal_centavos: number;
  eventos_recentes: {
    evento: string;
    resultado: string;
    motivo: string | null;
    recebido_em: number;
    teste: boolean;
  }[];
  clientes: {
    id: string;
    email_parcial: string;
    estado: EstadoCompra;
    acesso_ate: number | null;
    acesso: 'liberado' | 'bloqueado';
    vinculada: boolean;
    teste: boolean;
  }[];
}

const mascarar = (e: string): string => {
  const [u = '', d = ''] = e.split('@');
  return `${u.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};

/** Resumo para o painel da Fundadora. `teste` separa por completo os registros de teste dos reais. */
export async function resumoComercial(
  db: D1Database,
  teste: boolean,
  agora: number,
): Promise<ResumoComercial> {
  const t = teste ? 1 : 0;
  const compras = await db
    .prepare(
      `SELECT id, email, estado, acesso_ate, valor_centavos, empresa_id, teste
         FROM hotmart_compras WHERE teste = ? ORDER BY atualizado_em DESC LIMIT 500`,
    )
    .bind(t)
    .all<{
      id: string;
      email: string;
      estado: EstadoCompra;
      acesso_ate: number | null;
      valor_centavos: number | null;
      empresa_id: string | null;
      teste: number;
    }>();
  const assinaturas: Record<EstadoCompra, number> = {
    ativa: 0,
    atrasada: 0,
    cancelada: 0,
    reembolsada: 0,
    contestada: 0,
    expirada: 0,
  };
  let mrr = 0;
  let ativas = 0;
  for (const c of compras.results) {
    assinaturas[c.estado] += 1;
    if (acessoVale(c.estado, c.acesso_ate, agora)) {
      ativas += 1;
      // Receita recorrente: só quem segue pagando (cancelada não renova).
      if (c.estado === 'ativa' || c.estado === 'atrasada') mrr += c.valor_centavos ?? 0;
    }
  }
  const eventos = await db
    .prepare(
      `SELECT evento, resultado, motivo, recebido_em, teste FROM hotmart_eventos
        WHERE teste = ? ORDER BY recebido_em DESC LIMIT 50`,
    )
    .bind(t)
    .all<{
      evento: string;
      resultado: string;
      motivo: string | null;
      recebido_em: number;
      teste: number;
    }>();
  return {
    teste,
    clientes_ativas: ativas,
    assinaturas,
    inadimplentes: assinaturas.atrasada,
    cancelamentos: assinaturas.cancelada,
    reembolsos: assinaturas.reembolsada,
    contestacoes: assinaturas.contestada,
    receita_recorrente_mensal_centavos: mrr,
    eventos_recentes: eventos.results.map((e) => ({ ...e, teste: e.teste === 1 })),
    clientes: compras.results.slice(0, 100).map((c) => ({
      id: c.id,
      email_parcial: mascarar(c.email),
      estado: c.estado,
      acesso_ate: c.acesso_ate,
      acesso: acessoVale(c.estado, c.acesso_ate, agora) ? 'liberado' : 'bloqueado',
      vinculada: c.empresa_id !== null,
      teste: c.teste === 1,
    })),
  };
}
