import type { Manipulador } from '../engine/tarefas';
import { enfileirar } from '../engine/tarefas';
import type { AdaptadorSocial } from './adaptadores';
import { impressaoPublicacao } from './hash';

/**
 * Publicação automática de conteúdo JÁ APROVADO (M13). Garantias:
 *  - a fila só enxerga linhas `agendada` cujo horário chegou; a tarefa tem chave de dedupe por publicação;
 *  - a reivindicação é um UPDATE condicional (`agendada` → `publicando`, `tentativas_envio` 0 → 1): só um
 *    executor chama o adaptador e uma chamada de publicação NUNCA é repetida (o banco recusa baixar o contador);
 *  - resultado incerto (tempo esgotado, falha de rede, executor interrompido) vai para reconciliação
 *    somente-leitura; sem confirmação, vira `requer_intervencao` e a proprietária decide na Central.
 */
const DEVIDAS = 20;

export async function enfileirarPublicacoesDevidas(db: D1Database, agora: number): Promise<number> {
  const r = await db
    .prepare(
      `SELECT id, empresa_id FROM social_publicacoes WHERE estado = 'agendada' AND agendada_para <= ?
        ORDER BY agendada_para LIMIT ${DEVIDAS}`,
    )
    .bind(agora)
    .all<{ id: string; empresa_id: string }>();
  for (const p of r.results)
    await enfileirar(
      db,
      {
        id: crypto.randomUUID(),
        tipo: 'social.publicar',
        payload: { publicacaoId: p.id },
        chaveDedupe: `social.publicar:${p.id}`,
        empresaId: p.empresa_id,
        maxTentativas: 3,
      },
      agora,
    );
  // Publicações que ficaram `publicando` (executor interrompido) também precisam de reconciliação.
  const orfas = await db
    .prepare(
      `SELECT id, empresa_id FROM social_publicacoes WHERE estado = 'publicando' AND atualizado_em <= ? LIMIT ${DEVIDAS}`,
    )
    .bind(agora - 120_000)
    .all<{ id: string; empresa_id: string }>();
  for (const p of orfas.results)
    await enfileirar(
      db,
      {
        id: crypto.randomUUID(),
        tipo: 'social.reconciliar',
        payload: { publicacaoId: p.id },
        chaveDedupe: `social.reconciliar:${p.id}`,
        empresaId: p.empresa_id,
      },
      agora,
    );
  return r.results.length + orfas.results.length;
}

interface Linha {
  id: string;
  empresa_id: string;
  conteudo_id: string;
  conteudo_versao: number;
  conta_id: string;
  plataforma: string;
  legenda: string;
  material_id: string | null;
  material_sha256: string | null;
  agendada_para: number;
  formato: string;
  hash_aprovado: string;
  estado: string;
}

const ler = (db: D1Database, id: string) =>
  db.prepare(`SELECT * FROM social_publicacoes WHERE id = ?`).bind(id).first<Linha>();

export function criarManipuladorPublicar(
  db: D1Database,
  adaptador: AdaptadorSocial | null,
): Manipulador {
  return async (ctx) => {
    const { publicacaoId } = JSON.parse(ctx.tarefa.payload) as { publicacaoId: string };
    const pub = await ler(db, publicacaoId);
    if (!pub || pub.estado !== 'agendada') return; // já tratada (idempotente)
    if (!adaptador) return; // integração desativada: nada é chamado; a linha continua agendada
    const agora = ctx.agora();
    const lista = (
      await db
        .prepare(
          `SELECT material_id, sha256 FROM social_publicacao_midias WHERE publicacao_id = ? ORDER BY ordem`,
        )
        .bind(pub.id)
        .all<{ material_id: string; sha256: string }>()
    ).results;
    // A versão aprovada tem de ser exatamente a que está gravada.
    const impressao = await impressaoPublicacao({
      conteudoId: pub.conteudo_id,
      conteudoVersao: pub.conteudo_versao,
      contaId: pub.conta_id,
      plataforma: pub.plataforma,
      legenda: pub.legenda,
      materialSha256: pub.material_sha256,
      agendadaPara: pub.agendada_para,
      formato: pub.formato,
      midiasSha256: lista.map((x) => x.sha256),
    });
    const conta = await db
      .prepare(`SELECT 1 AS ok FROM social_contas WHERE empresa_id = ? AND id = ? AND ativa = 1`)
      .bind(pub.empresa_id, pub.conta_id)
      .first();
    const midia = pub.material_id
      ? await db
          .prepare(
            `SELECT 1 AS ok FROM materiais WHERE empresa_id = ? AND id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo'`,
          )
          .bind(pub.empresa_id, pub.material_id, pub.material_sha256)
          .first()
      : { ok: 1 };
    let todasAsMidias = true;
    for (const x of lista)
      todasAsMidias &&= !!(await db
        .prepare(
          `SELECT 1 AS ok FROM materiais WHERE empresa_id = ? AND id = ? AND sha256 = ? AND natureza = 'aprovado' AND status = 'ativo'`,
        )
        .bind(pub.empresa_id, x.material_id, x.sha256)
        .first());
    const impedimento =
      impressao !== pub.hash_aprovado
        ? 'Versão divergente da aprovada.'
        : !conta
          ? 'Conta desativada.'
          : !midia || !todasAsMidias
            ? 'A mídia aprovada mudou ou foi arquivada.'
            : null;
    if (impedimento) {
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'falhou', motivo = ?, atualizado_em = ? WHERE id = ? AND estado = 'agendada'`,
        )
        .bind(impedimento, agora, pub.id)
        .run();
      return;
    }
    const reivindicada = await db
      .prepare(
        `UPDATE social_publicacoes SET estado = 'publicando', tentativas_envio = 1, atualizado_em = ?
          WHERE id = ? AND estado = 'agendada' AND tentativas_envio = 0`,
      )
      .bind(agora, pub.id)
      .run();
    if (reivindicada.meta.changes !== 1) return; // outro executor venceu
    let resultado;
    try {
      resultado = await adaptador.publicar({
        chave: pub.id,
        plataforma: pub.plataforma as 'instagram' | 'facebook' | 'whatsapp',
        legenda: pub.legenda,
        midiaSha256: pub.material_sha256,
        formato: pub.formato as 'imagem' | 'carrossel' | 'reels' | 'story' | 'video',
        midiasSha256: lista.map((x) => x.sha256),
      });
    } catch {
      resultado = { status: 'incerta' as const, motivo: 'Exceção durante a chamada.' };
    }
    const fim = ctx.agora();
    if (resultado.status === 'publicada') {
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'publicada', id_externo = ?, atualizado_em = ? WHERE id = ? AND estado = 'publicando'`,
        )
        .bind(resultado.idExterno, fim, pub.id)
        .run();
    } else if (resultado.status === 'rejeitada') {
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'falhou', motivo = ?, atualizado_em = ? WHERE id = ? AND estado = 'publicando'`,
        )
        .bind(resultado.motivo.slice(0, 500), fim, pub.id)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'incerta', motivo = ?, atualizado_em = ? WHERE id = ? AND estado = 'publicando'`,
        )
        .bind(resultado.motivo.slice(0, 500), fim, pub.id)
        .run();
      await enfileirar(
        db,
        {
          id: crypto.randomUUID(),
          tipo: 'social.reconciliar',
          payload: { publicacaoId: pub.id },
          chaveDedupe: `social.reconciliar:${pub.id}`,
          empresaId: pub.empresa_id,
        },
        fim,
      );
    }
  };
}

/** Reconciliação SOMENTE-LEITURA na rede: nunca chama `publicar` de novo. */
export function criarManipuladorReconciliar(
  db: D1Database,
  adaptador: AdaptadorSocial | null,
): Manipulador {
  return async (ctx) => {
    const { publicacaoId } = JSON.parse(ctx.tarefa.payload) as { publicacaoId: string };
    const pub = await ler(db, publicacaoId);
    if (!pub || !['incerta', 'publicando'].includes(pub.estado) || !adaptador) return;
    let achado: Awaited<ReturnType<AdaptadorSocial['consultar']>> = null;
    try {
      achado = await adaptador.consultar(pub.id, {
        legenda: pub.legenda,
        plataforma: pub.plataforma as 'instagram' | 'facebook' | 'whatsapp',
      });
    } catch {
      achado = null;
    }
    const agora = ctx.agora();
    if (achado?.encontrada && achado.idExterno)
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'publicada', id_externo = ?, motivo = 'Confirmada na reconciliação.', atualizado_em = ? WHERE id = ? AND estado IN ('incerta', 'publicando')`,
        )
        .bind(achado.idExterno, agora, pub.id)
        .run();
    else
      await db
        .prepare(
          `UPDATE social_publicacoes SET estado = 'requer_intervencao', motivo = 'A rede não confirmou. Confira na própria rede e decida na Central de Aprovações.', atualizado_em = ? WHERE id = ? AND estado IN ('incerta', 'publicando')`,
        )
        .bind(agora, pub.id)
        .run();
  };
}

/** Coleta de métricas (M09): só publicações publicadas, uma coleta por dia; dado simulado fica marcado. */
export async function coletarMetricasSociais(
  db: D1Database,
  adaptador: AdaptadorSocial | null,
  agora: number,
  limite = 5,
): Promise<number> {
  if (!adaptador) return 0;
  const r = await db
    .prepare(
      `SELECT p.id, p.empresa_id, p.id_externo FROM social_publicacoes p
        WHERE p.estado = 'publicada' AND p.id_externo IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM social_metricas m WHERE m.publicacao_id = p.id AND m.coletada_em > ?)
        LIMIT ?`,
    )
    .bind(agora - 86_400_000, limite)
    .all<{ id: string; empresa_id: string; id_externo: string }>();
  let n = 0;
  for (const p of r.results) {
    const m = await adaptador.coletarMetricas(p.id_externo).catch(() => null);
    if (!m) continue;
    await db
      .prepare(
        `INSERT INTO social_metricas (id, empresa_id, publicacao_id, coletada_em, origem, alcance, curtidas, comentarios, compartilhamentos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        p.empresa_id,
        p.id,
        agora,
        adaptador.modo,
        m.alcance,
        m.curtidas,
        m.comentarios,
        m.compartilhamentos,
      )
      .run();
    n++;
  }
  return n;
}
