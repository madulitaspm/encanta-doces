import type { D1Database } from '@cloudflare/workers-types';
import { PEDIDO_HUMANO, PEDIDO_PARAR, type EventosWhatsapp } from './whatsapp';

/**
 * Grava os eventos de WhatsApp na caixa unificada (`social_mensagens`), na janela de atendimento
 * (`whatsapp_conversas`), no consentimento (só no sentido seguro: o cliente PEDE para parar) e nas
 * confirmações de entrega/custo (`whatsapp_status`). Idempotente: o mesmo id externo não duplica.
 */
export async function registrarEventosWhatsapp(
  db: D1Database,
  empresaId: string,
  contaId: string,
  ev: EventosWhatsapp,
  agora: number,
): Promise<{ mensagens: number; statuses: number }> {
  let mensagens = 0;
  let statuses = 0;
  for (const m of ev.mensagens) {
    if (!m.de) continue;
    const texto =
      (m.texto ?? `[mensagem do tipo ${m.tipo}]`).slice(0, 4000) || `[mensagem do tipo ${m.tipo}]`;
    const r = await db
      .prepare(
        `INSERT INTO social_mensagens (id, empresa_id, conta_id, plataforma, id_externo, contato_externo, texto, recebida_em, estado, criado_em)
         VALUES (?, ?, ?, 'whatsapp', ?, ?, ?, ?, 'nova', ?) ON CONFLICT (empresa_id, plataforma, id_externo) DO NOTHING`,
      )
      .bind(crypto.randomUUID(), empresaId, contaId, m.idExterno, m.de, texto, m.recebidaEm, agora)
      .run();
    if (r.meta.changes < 1) continue; // reentrega do mesmo evento
    mensagens++;
    await db
      .prepare(
        `INSERT INTO whatsapp_conversas (empresa_id, contato_externo, ultima_do_cliente_em, atendimento, atualizado_em)
         VALUES (?, ?, ?, 'assistente', ?)
         ON CONFLICT (empresa_id, contato_externo) DO UPDATE SET
           ultima_do_cliente_em = MAX(ultima_do_cliente_em, excluded.ultima_do_cliente_em), atualizado_em = excluded.atualizado_em`,
      )
      .bind(empresaId, m.de, m.recebidaEm, agora)
      .run();
    if (m.texto && PEDIDO_PARAR.test(m.texto))
      await db
        .prepare(
          `INSERT INTO whatsapp_consentimentos (id, empresa_id, contato_externo, estado, origem, registrado_em)
           VALUES (?, ?, ?, 'revogado', 'cliente_pediu_parar', ?)`,
        )
        .bind(crypto.randomUUID(), empresaId, m.de, agora)
        .run();
    if (m.texto && PEDIDO_HUMANO.test(m.texto))
      await db
        .prepare(
          `UPDATE whatsapp_conversas SET atendimento = 'humano', atualizado_em = ? WHERE empresa_id = ? AND contato_externo = ?`,
        )
        .bind(agora, empresaId, m.de)
        .run();
  }
  for (const s of ev.statuses) {
    const r = await db
      .prepare(
        `INSERT INTO whatsapp_status (id, empresa_id, mensagem_externa, status, ocorrido_em, categoria, cobravel)
         VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (empresa_id, mensagem_externa, status) DO NOTHING`,
      )
      .bind(
        crypto.randomUUID(),
        empresaId,
        s.mensagemExterna,
        s.status,
        s.ocorridoEm,
        s.categoria,
        s.cobravel === null ? null : s.cobravel ? 1 : 0,
      )
      .run();
    statuses += r.meta.changes;
  }
  return { mensagens, statuses };
}

/** Situação de um contato para `decidirEnvio` (consentimento = linha mais recente). */
export async function situacaoDoContato(db: D1Database, empresaId: string, contato: string) {
  const conv = await db
    .prepare(
      `SELECT ultima_do_cliente_em, atendimento FROM whatsapp_conversas WHERE empresa_id = ? AND contato_externo = ?`,
    )
    .bind(empresaId, contato)
    .first<{ ultima_do_cliente_em: number; atendimento: 'assistente' | 'humano' }>();
  const cons = await db
    .prepare(
      `SELECT estado FROM whatsapp_consentimentos WHERE empresa_id = ? AND contato_externo = ? ORDER BY registrado_em DESC, rowid DESC LIMIT 1`,
    )
    .bind(empresaId, contato)
    .first<{ estado: 'concedido' | 'revogado' }>();
  return {
    ultimaDoClienteEm: conv?.ultima_do_cliente_em ?? null,
    atendimento: conv?.atendimento ?? ('assistente' as const),
    consentimento: cons?.estado ?? ('desconhecido' as const),
  };
}
