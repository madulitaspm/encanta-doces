import { analisarRecompra, datasDePedidosPorCliente } from '../clientes/analise';
import { dataLocal } from '@encanta/domain';
import type { Manipulador } from '../engine/tarefas';
import { enfileirar } from '../engine/tarefas';

/**
 * Automações comerciais (M10) por regras determinísticas, sem IA e sem envio. Rodam pela fila D1 e
 * pelo Cron: uma tarefa por empresa e dia (dedupe). Cada regra só ABRE ou RESOLVE uma sugestão; qualquer
 * ação concreta (publicar, responder, propor campanha) continua passando pela Central de Aprovações.
 */
const HORA = 3_600_000;
const DIA = 86_400_000;

export type LimitesAutomaticos = Partial<
  Record<'mensagem_sem_resposta_horas' | 'conteudo_sem_agenda_dias', number>
>;

/** Limites configurados (sem linha = regra inativa). */
export async function limitesAutomaticos(db: D1Database, emp: string): Promise<LimitesAutomaticos> {
  const r = await db
    .prepare(`SELECT chave, valor FROM limites_automaticos WHERE empresa_id = ?`)
    .bind(emp)
    .all<{ chave: keyof LimitesAutomaticos; valor: number }>();
  const out: LimitesAutomaticos = {};
  for (const x of r.results) out[x.chave] = x.valor;
  return out;
}

export async function enfileirarSugestoesDoDia(db: D1Database, agora: number): Promise<void> {
  const emps = await db
    .prepare(`SELECT id, fuso FROM empresas`)
    .all<{ id: string; fuso: string }>();
  for (const e of emps.results) {
    const dia = dataLocal(agora, e.fuso);
    await enfileirar(
      db,
      {
        id: crypto.randomUUID(),
        tipo: 'social.sugerir',
        payload: { dia },
        chaveDedupe: `social.sugerir:${e.id}:${dia}`,
        empresaId: e.id,
        maxTentativas: 2,
      },
      agora,
    );
  }
}

export function criarManipuladorSugestoes(db: D1Database): Manipulador {
  return async (ctx) => {
    const emp = ctx.tarefa.empresa_id;
    if (!emp) throw new Error('TAREFA_SEM_ESCOPO_DE_EMPRESA');
    const { dia } = JSON.parse(ctx.tarefa.payload) as { dia: string };
    const agora = ctx.agora();
    const abertas = new Set<string>();
    const stmts: D1PreparedStatement[] = [];
    const abrir = (
      tipo: string,
      item: string,
      janela: string,
      detalhes: Record<string, unknown>,
    ) => {
      abertas.add(`${tipo}:${item}`);
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO social_sugestoes (id, empresa_id, tipo, item_id, janela, detalhes, criado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(crypto.randomUUID(), emp, tipo, item, janela, JSON.stringify(detalhes), agora),
      );
    };
    // Limites definidos pela proprietária (Central). Sem limite a regra fica INATIVA: nada é presumido.
    const lim = await limitesAutomaticos(db, emp);
    // 1) Mensagem recebida há mais de N horas (limite configurado) e ainda "nova".
    const msgs =
      lim.mensagem_sem_resposta_horas === undefined
        ? { results: [] as { id: string; plataforma: string }[] }
        : await db
            .prepare(
              `SELECT id, plataforma FROM social_mensagens WHERE empresa_id = ? AND estado = 'nova' AND recebida_em <= ?`,
            )
            .bind(emp, agora - lim.mensagem_sem_resposta_horas * HORA)
            .all<{ id: string; plataforma: string }>();
    for (const m of msgs.results)
      abrir('mensagem_sem_resposta', m.id, 'aberta', { plataforma: m.plataforma });
    // 2) Conteúdo aprovado, com data prevista nos próximos N dias (limite configurado) e sem publicação ativa.
    const limite = dataLocal(agora + (lim.conteudo_sem_agenda_dias ?? 0) * DIA, 'UTC');
    const conts =
      lim.conteudo_sem_agenda_dias === undefined
        ? { results: [] as { id: string; data_prevista: string }[] }
        : await db
            .prepare(
              `SELECT c.id, c.data_prevista FROM conteudos c
          WHERE c.empresa_id = ? AND c.categoria = 'publicacao' AND c.status = 'aprovado'
            AND c.data_prevista IS NOT NULL AND c.data_prevista >= ? AND c.data_prevista <= ?
            AND NOT EXISTS (SELECT 1 FROM social_publicacoes p WHERE p.empresa_id = c.empresa_id AND p.conteudo_id = c.id
                              AND p.estado IN ('agendada', 'publicando', 'publicada', 'incerta', 'requer_intervencao'))`,
            )
            .bind(emp, dia, limite)
            .all<{ id: string; data_prevista: string }>();
    for (const c of conts.results)
      abrir('conteudo_sem_agenda', c.id, 'aberta', { data_prevista: c.data_prevista });
    // 3) Resultado incerto aguardando a proprietária.
    const inc = await db
      .prepare(
        `SELECT id FROM social_publicacoes WHERE empresa_id = ? AND estado IN ('incerta', 'requer_intervencao')`,
      )
      .bind(emp)
      .all<{ id: string }>();
    for (const p of inc.results) abrir('resultado_incerto', p.id, 'aberta', {});
    // 4) Recompra em atraso (intervalo médio do próprio cliente; nada é inventado).
    const datas = await datasDePedidosPorCliente(db, emp);
    for (const [cliente, ds] of datas) {
      const r = analisarRecompra(ds, dia);
      if (r.recompra_em_atraso === true)
        abrir('recompra_em_atraso', cliente, 'aberta', { esperada_em: r.recompra_esperada_em });
    }
    // Resolve o que deixou de valer.
    const existentes = await db
      .prepare(
        `SELECT id, tipo, item_id FROM social_sugestoes WHERE empresa_id = ? AND estado = 'aberta'`,
      )
      .bind(emp)
      .all<{ id: string; tipo: string; item_id: string }>();
    for (const s of existentes.results)
      if (!abertas.has(`${s.tipo}:${s.item_id}`))
        stmts.push(
          db
            .prepare(
              `UPDATE social_sugestoes SET estado = 'resolvida', resolvido_em = ? WHERE id = ?`,
            )
            .bind(agora, s.id),
        );
    await ctx.efeito(
      `social.sugerir:${emp}:${dia}:${lim.mensagem_sem_resposta_horas ?? '-'}:${lim.conteudo_sem_agenda_dias ?? '-'}`,
      stmts.length ? stmts : [db.prepare('SELECT 1')],
    );
  };
}
