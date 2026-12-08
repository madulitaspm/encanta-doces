import { hojeDaEmpresa } from '../central/consultas';
import { ocorrenciasEntre, somarDiasData, textoParaDiasSemana } from '../planner/rotinas';

/**
 * F06: o Cron gera os alertas das rotinas recorrentes (SEM segundo motor: roda dentro de `gerarAlertas`,
 * junto dos demais alertas, e as ações continuam passando pela Central).
 *  - "hoje": ocorrência de hoje sem registro;
 *  - "atrasada": ocorrência passada (últimos 60 dias) sem conclusão nem dispensa;
 *  - "lembrete": só para lembrete com antecedência informada, de `lembrar_em` até a véspera.
 * "Hoje" vem do fuso da empresa. Idempotente (um alerta aberto por rotina + data + janela); alerta cuja
 * condição acabou (concluída, dispensada, pausada, encerrada) é resolvido e fica no histórico.
 */
export const JANELA_DE_ATRASO_DIAS = 60; // limite técnico de varredura, não regra de negócio

export async function gerarAlertasRotinas(db: D1Database, empresaId: string, agora: number) {
  const hoje = await hojeDaEmpresa(db, empresaId, agora);
  const rotinas = await db
    .prepare(`SELECT * FROM rotinas WHERE empresa_id = ? AND estado = 'ativa'`)
    .bind(empresaId)
    .all<Record<string, string | number | null>>();
  const feitas = await db
    .prepare(`SELECT rotina_id, data FROM rotinas_ocorrencias WHERE empresa_id = ? AND data >= ?`)
    .bind(empresaId, somarDiasData(hoje, -JANELA_DE_ATRASO_DIAS))
    .all<{ rotina_id: string; data: string }>();
  const registro = new Set(feitas.results.map((x) => `${x.rotina_id}|${x.data}`));
  const stmts: D1PreparedStatement[] = [];
  const ativos = new Set<string>();
  const inserir = (rotinaId: string, data: string, janela: string) => {
    const base = `rotina:${rotinaId}:${data}:${janela}`;
    ativos.add(base);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO alertas_rotinas (id, empresa_id, rotina_id, data_ocorrencia, janela, chave_base, chave_dedupe, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          empresaId,
          rotinaId,
          data,
          janela,
          base,
          `${base}@${agora}`,
          agora,
        ),
    );
  };
  for (const r of rotinas.results) {
    const id = r.id as string;
    const antecedencia = r.antecedencia_dias === null ? null : Number(r.antecedencia_dias);
    const def = {
      frequencia: r.frequencia as 'diaria' | 'semanal' | 'mensal' | 'personalizada',
      intervalo: Number(r.intervalo),
      diasSemana: textoParaDiasSemana(r.dias_semana as string | null),
      diaDoMes: r.dia_do_mes as number | null,
      inicio: r.inicio as string,
      fim: r.fim as string | null,
    };
    const ate = antecedencia === null ? hoje : somarDiasData(hoje, antecedencia);
    for (const data of ocorrenciasEntre(def, somarDiasData(hoje, -JANELA_DE_ATRASO_DIAS), ate)) {
      if (registro.has(`${id}|${data}`)) continue;
      if (data < hoje) inserir(id, data, 'atrasada');
      else if (data === hoje) inserir(id, data, 'hoje');
      else if (r.tipo === 'lembrete') inserir(id, data, 'lembrete');
    }
  }
  const abertos = await db
    .prepare(
      `SELECT id, chave_base FROM alertas_rotinas WHERE empresa_id = ? AND estado = 'aberto'`,
    )
    .bind(empresaId)
    .all<{ id: string; chave_base: string }>();
  for (const a of abertos.results)
    if (!ativos.has(a.chave_base))
      stmts.push(
        db
          .prepare(
            `UPDATE alertas_rotinas SET estado = 'resolvido', resolvido_em = ? WHERE empresa_id = ? AND id = ? AND estado = 'aberto'`,
          )
          .bind(agora, empresaId, a.id),
      );
  if (stmts.length) await db.batch(stmts);
  return { abertos: ativos.size };
}
