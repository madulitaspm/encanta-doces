import { detectarCiclo } from '@encanta/domain';
import { SaidaAgente } from '@encanta/schemas';
import { executarLote } from '../db/lote';
import { auditoria } from './auditar';
import { ErroCentral, type PropostaRascunho } from './tipos';

/**
 * Motor da Central: grava um grupo de aprovação com suas propostas, dependências e efeitos
 * em UM lote atômico. Guardiões não gravam; apenas entregam rascunhos (sem escrita direta).
 * Idempotente por (empresa, correlacao_id): reprocessar a mesma entrada não duplica.
 */
export interface NovoGrupo {
  empresaId: string;
  correlacaoId: string;
  entradaId: string | null;
  titulo: string;
  perguntas: string[];
  rascunhos: PropostaRascunho[];
  /** Mapeia chave do rascunho → proposta que ele revisa (correção). */
  revisaoDe?: Record<string, string>;
  agora: number;
}

export async function persistirGrupo(
  db: D1Database,
  g: NovoGrupo,
): Promise<{ grupoId: string; criado: boolean; propostas: Record<string, string> }> {
  const existente = await db
    .prepare(`SELECT id FROM grupos_aprovacao WHERE empresa_id = ? AND correlacao_id = ?`)
    .bind(g.empresaId, g.correlacaoId)
    .first<{ id: string }>();
  if (existente) return { grupoId: existente.id, criado: false, propostas: {} };

  const chaves = new Set(g.rascunhos.map((r) => r.chave));
  if (chaves.size !== g.rascunhos.length) throw new ErroCentral(422, 'CHAVE_DE_RASCUNHO_REPETIDA');
  const arestas = g.rascunhos.flatMap((r) =>
    r.dependencias.map((d) => ({
      proposta: r.chave,
      dependeDe: d.chave,
      inseparavel: d.inseparavel,
    })),
  );
  for (const a of arestas)
    if (!chaves.has(a.dependeDe))
      throw new ErroCentral(422, 'DEPENDENCIA_DESCONHECIDA', { dependencia: a.dependeDe });
  const ciclo = detectarCiclo(arestas);
  if (ciclo) throw new ErroCentral(422, 'CICLO_DE_DEPENDENCIAS', { ciclo });

  const grupoId = crypto.randomUUID();
  const ids: Record<string, string> = Object.fromEntries(
    g.rascunhos.map((r) => [r.chave, crypto.randomUUID()]),
  );
  const instrucoes: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO grupos_aprovacao (id, empresa_id, correlacao_id, entrada_id, titulo, perguntas, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        grupoId,
        g.empresaId,
        g.correlacaoId,
        g.entradaId,
        g.titulo,
        JSON.stringify(g.perguntas.slice(0, 3)),
        g.agora,
      ),
  ];
  for (const r of g.rascunhos) {
    // Contrato de p.28: nada é gravado a partir de texto livre.
    const saida = SaidaAgente.parse(r.saida);
    if (saida.agent_id !== r.agente) throw new ErroCentral(422, 'AGENTE_DIVERGENTE');
    const id = ids[r.chave]!;
    instrucoes.push(
      db
        .prepare(
          `INSERT INTO propostas (id, empresa_id, grupo_id, agente_id, action_type, nivel, individual, objeto_tipo, objeto_id,
             expected_version, payload, antes, depois, bloqueios, faltantes, revisao_de, expira_em, expira_justificativa,
             criado_em, atualizado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          g.empresaId,
          grupoId,
          r.agente,
          r.actionType,
          r.nivel,
          r.individual ? 1 : 0,
          r.objetoTipo,
          r.objetoId,
          r.expectedVersion,
          JSON.stringify({ ...saida, ferramentas_usadas: r.ferramentas }),
          JSON.stringify(r.antes ?? null),
          JSON.stringify(r.depois ?? null),
          JSON.stringify(r.bloqueios),
          JSON.stringify(r.faltantes),
          g.revisaoDe?.[r.chave] ?? null,
          r.expiracao?.em ?? null,
          r.expiracao?.justificativa ?? null,
          g.agora,
          g.agora,
        ),
    );
    r.efeitos.forEach((e, i) =>
      instrucoes.push(
        db
          .prepare(
            `INSERT INTO proposta_efeitos (id, empresa_id, proposta_id, ordem, etapa, tipo, dados, chave_idempotencia,
               obrigatorio, excluivel)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            g.empresaId,
            id,
            i + 1,
            e.etapa,
            e.tipo,
            JSON.stringify(e.dados),
            `${id}:${i + 1}`,
            e.obrigatorio ? 1 : 0,
            e.excluivel ? 1 : 0,
          ),
      ),
    );
    instrucoes.push(
      auditoria(db, {
        empresaId: g.empresaId,
        agora: g.agora,
        atorTipo: 'guardiao',
        atorId: r.agente,
        acao: 'proposta.preparada',
        entidade: 'propostas',
        entidadeId: id,
        depois: { action_type: r.actionType, objeto: r.objetoId, bloqueios: r.bloqueios },
        fonte: g.entradaId ? `entrada:${g.entradaId}` : 'sistema',
      }),
    );
  }
  for (const a of arestas)
    instrucoes.push(
      db
        .prepare(
          `INSERT INTO proposta_dependencias (empresa_id, proposta_id, depende_de_id, inseparavel) VALUES (?, ?, ?, ?)`,
        )
        .bind(g.empresaId, ids[a.proposta], ids[a.dependeDe], a.inseparavel ? 1 : 0),
    );
  instrucoes.push(
    auditoria(db, {
      empresaId: g.empresaId,
      agora: g.agora,
      atorTipo: 'guardiao',
      atorId: 'planner',
      acao: 'grupo.consolidado',
      entidade: 'grupos_aprovacao',
      entidadeId: grupoId,
      depois: { propostas: Object.values(ids), perguntas: g.perguntas.slice(0, 3) },
    }),
  );
  const r = await executarLote(db, instrucoes);
  if (!r.ok) {
    // Corrida com outro processamento da mesma entrada: o grupo já existe.
    const outro = await db
      .prepare(`SELECT id FROM grupos_aprovacao WHERE empresa_id = ? AND correlacao_id = ?`)
      .bind(g.empresaId, g.correlacaoId)
      .first<{ id: string }>();
    if (outro) return { grupoId: outro.id, criado: false, propostas: {} };
    throw new Error(r.erro);
  }
  return { grupoId, criado: true, propostas: ids };
}
