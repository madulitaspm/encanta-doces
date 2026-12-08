import {
  ANTECEDENCIAS_PROVISORIAS,
  alertaCompromisso,
  alertaFinanceiro,
  alertaValidade,
  conhecido,
  desconhecido,
} from '@encanta/domain';
import { gerarAlertasRotinas } from './rotinas';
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

/**
 * Fase 02C-3: vencimentos financeiros (parcelas em aberto) e compromissos pendentes, cada
 * domínio na SUA tabela (ADR 0004), com recorrência e dedupe só entre ativos (padrão 0007).
 * Nunca marca pago/entregue/concluído por inferência: só informa. Antecedências PROVISÓRIAS.
 */
export async function gerarAlertasPrazos(db: D1Database, empresaId: string, agora: number) {
  const hoje = await hojeDaEmpresa(db, empresaId, agora);
  const stmts: D1PreparedStatement[] = [];
  const ativosFin = new Set<string>();
  const ativosComp = new Set<string>();
  const parcelas = await db
    .prepare(
      `SELECT pa.id, pa.vencimento, t.natureza, pa.valor_centavos
                + (SELECT COALESCE(SUM(valor_centavos), 0) FROM parcela_ajustes aj WHERE aj.empresa_id = pa.empresa_id AND aj.parcela_id = pa.id)
                - (SELECT COALESCE(SUM(valor_centavos), 0) FROM alocacoes al WHERE al.empresa_id = pa.empresa_id AND al.parcela_id = pa.id) AS aberto
         FROM parcelas pa JOIN titulos t ON t.id = pa.titulo_id AND t.empresa_id = pa.empresa_id
        WHERE pa.empresa_id = ? AND t.estado = 'aberto'`,
    )
    .bind(empresaId)
    .all<{ id: string; vencimento: string; natureza: string; aberto: number }>();
  for (const p of parcelas.results) {
    if (p.aberto <= 0) continue;
    const a = alertaFinanceiro(
      {
        dominio: 'vencimento_financeiro',
        id: p.id,
        vencimento: p.vencimento,
        valorCentavos: p.aberto,
        status: 'aberto',
      },
      hoje,
      ANTECEDENCIAS_PROVISORIAS,
    );
    if (!a) continue;
    const base = `vencimento_financeiro:${p.id}:${a.janela}`;
    ativosFin.add(base);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO alertas_financeiros (id, empresa_id, item_tipo, item_id, janela, chave_base, chave_dedupe, detalhes, criado_em)
           VALUES (?, ?, 'parcela', ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          empresaId,
          p.id,
          a.janela,
          base,
          `${base}@${agora}`,
          JSON.stringify({
            natureza: p.natureza,
            aberto_centavos: p.aberto,
            dias: a.diasRestantes,
            acoes: a.acoes,
            antecedencia_provisoria_dias: ANTECEDENCIAS_PROVISORIAS.vencimento_financeiro,
          }),
          agora,
        ),
    );
  }
  const compromissos = await db
    .prepare(
      `SELECT id, tipo, responsavel, prazo FROM compromissos WHERE empresa_id = ? AND estado = 'pendente'`,
    )
    .bind(empresaId)
    .all<{ id: string; tipo: string; responsavel: string; prazo: string | null }>();
  for (const c of compromissos.results) {
    const a = alertaCompromisso(
      {
        dominio: 'compromisso',
        id: c.id,
        tipo: c.tipo as never,
        data: c.prazo ? conhecido(c.prazo) : desconhecido('a confirmar'),
        status: 'pendente',
      },
      hoje,
      ANTECEDENCIAS_PROVISORIAS,
    );
    if (!a) continue;
    const base = `compromisso:${c.id}:${a.janela}`;
    ativosComp.add(base);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO alertas_compromissos (id, empresa_id, item_tipo, item_id, tipo_compromisso, responsavel, janela, chave_base, chave_dedupe, detalhes, criado_em)
           VALUES (?, ?, 'compromisso', ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          empresaId,
          c.id,
          c.tipo,
          c.responsavel,
          a.janela,
          base,
          `${base}@${agora}`,
          JSON.stringify({
            dias: a.diasRestantes,
            acoes: a.acoes,
            antecedencia_provisoria_dias: ANTECEDENCIAS_PROVISORIAS.compromisso,
          }),
          agora,
        ),
    );
  }
  for (const [tabela, ativos] of [
    ['alertas_financeiros', ativosFin],
    ['alertas_compromissos', ativosComp],
  ] as const) {
    const abertos = await db
      .prepare(`SELECT id, chave_base FROM ${tabela} WHERE empresa_id = ? AND estado = 'aberto'`)
      .bind(empresaId)
      .all<{ id: string; chave_base: string }>();
    for (const a of abertos.results)
      if (!ativos.has(a.chave_base))
        stmts.push(
          db
            .prepare(
              `UPDATE ${tabela} SET estado = 'resolvido', resolvido_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`,
            )
            .bind(agora, empresaId, a.id),
        );
  }
  if (stmts.length) await db.batch(stmts);
  return { financeiros: ativosFin.size, compromissos: ativosComp.size };
}

export async function gerarAlertas(db: D1Database, agora: number) {
  const empresas = await db.prepare(`SELECT id FROM empresas ORDER BY id`).all<{ id: string }>();
  for (const e of empresas.results) {
    await gerarAlertasEmpresa(db, e.id, agora);
    await gerarAlertasPrazos(db, e.id, agora);
    await gerarAlertasRotinas(db, e.id, agora);
  }
}
