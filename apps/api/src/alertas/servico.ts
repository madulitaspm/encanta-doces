import {
  ANTECEDENCIAS_PROVISORIAS,
  alertaValidade,
  conhecido,
  desconhecido,
} from '@encanta/domain';
import { hojeDaEmpresa } from '../central/consultas';
import { SQL_LOTE_LIBERADO, SQL_NAO_APLICAVEL_VIGENTE } from '../central/efeitos-estoque';

/**
 * Alertas da Fase 02B (Auditoria 008): validade alimentar e estoque mínimo, por empresa,
 * deduplicados entre ATIVOS por empresa + domínio + item + janela (`chave_base`, índice único
 * parcial sobre os abertos; INSERT OR IGNORE). Condição resolvida que volta a ocorrer gera um
 * NOVO alerta; os resolvidos ficam no histórico, imutáveis (Auditoria 009, migração 0007).
 * O alerta INFORMA: o bloqueio de uso já é aplicado pelo domínio, pelas guardas e pelas
 * consultas (não depende deste Cron). Antecedência de validade = PROVISÓRIA (2 dias).
 */
interface LoteAlerta {
  id: string;
  item_tipo: string;
  validade: string | null;
  validade_status: string;
  estado: string;
  nao_aplicavel_vigente: number;
}

export async function gerarAlertasEmpresa(db: D1Database, empresaId: string, agora: number) {
  const hoje = await hojeDaEmpresa(db, empresaId, agora);
  const stmts: D1PreparedStatement[] = [];
  const ativas = new Set<string>();
  const inserir = (
    dominio: string,
    itemTipo: string,
    itemId: string,
    janela: string,
    chaveBase: string,
    detalhes: unknown,
  ) => {
    ativas.add(chaveBase);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO alertas (id, empresa_id, dominio, item_tipo, item_id, janela, chave_dedupe, chave_base, detalhes, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          empresaId,
          dominio,
          itemTipo,
          itemId,
          janela,
          `${chaveBase}@${agora}`,
          chaveBase,
          JSON.stringify(detalhes),
          agora,
        ),
    );
  };

  const lotes = await db
    .prepare(
      `SELECT id, item_tipo, validade, validade_status, estado, ${SQL_NAO_APLICAVEL_VIGENTE} AS nao_aplicavel_vigente
         FROM lotes WHERE empresa_id = ? AND saldo_milesimos > 0 AND estado NOT IN ('descartado', 'esgotado')`,
    )
    .bind(empresaId)
    .all<LoteAlerta>();
  for (const l of lotes.results) {
    // "Não aplicável" só dispensa alerta enquanto a classificação estiver vigente.
    if (l.validade_status === 'nao_aplicavel' && l.nao_aplicavel_vigente === 1) continue;
    const a = alertaValidade(
      {
        dominio: 'validade_alimentar',
        id: l.id,
        loteId: l.id,
        validade:
          l.validade_status === 'confirmada' && l.validade
            ? conhecido(l.validade)
            : desconhecido('a confirmar'),
        descartado: false,
      },
      hoje,
      ANTECEDENCIAS_PROVISORIAS,
    );
    if (!a) continue;
    // Política aprovada: no dia da validade o lote já está bloqueado (Auditoria 008).
    const acoes = a.janela === 'hoje' ? ['bloquear_oferta_e_reserva'] : a.acoes;
    inserir(
      'validade_alimentar',
      l.item_tipo,
      l.id,
      a.janela,
      `validade_alimentar:${l.id}:${a.janela}`,
      {
        dias_restantes: a.diasRestantes,
        acoes,
        hoje,
        antecedencia_provisoria_dias: ANTECEDENCIAS_PROVISORIAS.validade_alimentar,
      },
    );
  }

  // Estoque mínimo: opcional e só quando APROVADO (insumo.parametros). Conta só lotes liberados hoje.
  const minimos = await db
    .prepare(
      `SELECT i.id, i.estoque_minimo_milesimos AS minimo,
              COALESCE((SELECT SUM(lotes.saldo_milesimos - lotes.reservado_milesimos) FROM lotes
                         WHERE lotes.empresa_id = i.empresa_id AND lotes.insumo_id = i.id AND ${SQL_LOTE_LIBERADO}), 0) AS disponivel
         FROM insumos i WHERE i.empresa_id = ? AND i.estoque_minimo_milesimos IS NOT NULL`,
    )
    .bind(hoje, empresaId)
    .all<{ id: string; minimo: number; disponivel: number }>();
  for (const i of minimos.results)
    if (i.disponivel < i.minimo)
      inserir('estoque_minimo', 'insumo', i.id, 'abaixo', `estoque_minimo:${i.id}:abaixo`, {
        minimo_milesimos: i.minimo,
        disponivel_liberado_milesimos: i.disponivel,
        acao: 'sugerir_compra_sem_comprar (G-03-05)',
      });

  // Resolve alertas abertos cuja condição não existe mais (sem apagar histórico).
  const abertos = await db
    .prepare(`SELECT id, chave_base FROM alertas WHERE empresa_id = ? AND estado = 'aberto'`)
    .bind(empresaId)
    .all<{ id: string; chave_base: string }>();
  for (const a of abertos.results)
    if (!ativas.has(a.chave_base))
      stmts.push(
        db
          .prepare(
            `UPDATE alertas SET estado = 'resolvido', resolvido_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`,
          )
          .bind(agora, empresaId, a.id),
      );
  if (stmts.length) await db.batch(stmts);
  return { avaliados: lotes.results.length + minimos.results.length, ativos: ativas.size };
}

export async function gerarAlertas(db: D1Database, agora: number) {
  const empresas = await db.prepare(`SELECT id FROM empresas ORDER BY id`).all<{ id: string }>();
  for (const e of empresas.results) await gerarAlertasEmpresa(db, e.id, agora);
}
