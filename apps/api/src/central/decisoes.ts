import {
  componentesInseparaveis,
  DESTINO_ACAO,
  detectarCiclo,
  podeTransitarDecisao,
  validarLote,
  type AcaoDecisao,
  type Aresta,
  type EstadoDecisao,
  type EstadoExecucao,
} from '@encanta/domain';
import type { PrincipalUsuario } from '../auth/rbac';
import { executarLote, guardaCondicao } from '../db/lote';
import { instrucaoEnfileirar } from '../engine/tarefas';
import { auditoria } from './auditar';
import { arestasDoFecho, carregarEfeitos, carregarProposta, carregarPropostas } from './consultas';
import { revalidar } from './revalidacao';
import { ErroCentral, type PropostaBanco } from './tipos';

/**
 * Decisões da Central (Q10; Auditoria 005). Validação no SERVIDOR, sempre no escopo da
 * empresa do usuário. A decisão é persistida antes de qualquer execução; a tarefa de
 * execução é enfileirada no MESMO lote atômico da aprovação.
 */
export interface PedidoDecisao {
  acao: AcaoDecisao;
  versao: number;
  motivo?: string | undefined;
}

export type ResultadoDecisao = {
  status: 'decidida' | 'ja_decidida';
  propostas: { id: string; estado_decisao: string; versao: number }[];
  tarefas?: string[];
};

async function impressaoDecisao(
  usuarioId: string,
  acao: string,
  escopo: unknown,
  motivo: string | undefined,
) {
  const bytes = new TextEncoder().encode(
    JSON.stringify({ usuarioId, acao, escopo, motivo: motivo ?? null }),
  );
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const estado = (p: PropostaBanco, efeitosConcluidos: number) => ({
  decisao: p.estado_decisao as EstadoDecisao,
  execucao: p.estado_execucao as EstadoExecucao,
  efeitosConcluidos,
});

/** Repetição idempotente: mesma proposta, mesma versão, mesmo usuário, ação, escopo e motivo. */
async function verificarRepeticao(
  db: D1Database,
  u: PrincipalUsuario,
  itens: readonly { id: string; versao: number }[],
  acao: string,
  escopo: unknown,
  motivo: string | undefined,
): Promise<ResultadoDecisao | null> {
  const impressao = await impressaoDecisao(u.id, acao, escopo, motivo);
  const anteriores = [];
  for (const i of itens) {
    const d = await db
      .prepare(
        `SELECT impressao FROM decisoes WHERE empresa_id = ? AND proposta_id = ? AND versao_proposta = ?`,
      )
      .bind(u.empresaId, i.id, i.versao)
      .first<{ impressao: string }>();
    anteriores.push(d);
  }
  if (anteriores.every((d) => d === null)) return null;
  if (anteriores.every((d) => d?.impressao === impressao)) {
    const atuais = await carregarPropostas(
      db,
      u.empresaId,
      itens.map((i) => i.id),
    );
    return {
      status: 'ja_decidida',
      propostas: atuais.map((p) => ({
        id: p.id,
        estado_decisao: p.estado_decisao,
        versao: p.versao,
      })),
    };
  }
  throw new ErroCentral(409, 'DECISAO_CONFLITANTE', {
    mensagem: 'Já existe outra decisão para esta versão',
  });
}

function guardaProposta(db: D1Database, p: PropostaBanco, estados: readonly string[]) {
  return guardaCondicao(
    db,
    'proposta_versao',
    `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao IN (SELECT value FROM json_each(?))`,
    p.empresa_id,
    p.id,
    p.versao,
    JSON.stringify(estados),
  );
}

function instrucoesDecisao(
  db: D1Database,
  u: PrincipalUsuario,
  p: PropostaBanco,
  acao: string,
  destino: EstadoDecisao,
  impressao: string,
  escopo: unknown,
  motivo: string | undefined,
  agora: number,
  loteId: string | null,
  motivoEstado?: string,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `UPDATE propostas SET estado_decisao = ?, versao = versao + 1, atualizado_em = ?, motivo_estado = ?
          WHERE empresa_id = ? AND id = ? AND versao = ?`,
      )
      .bind(destino, agora, motivoEstado ?? motivo ?? null, p.empresa_id, p.id, p.versao),
    db
      .prepare(
        `INSERT INTO decisoes (id, empresa_id, proposta_id, acao, usuario_id, versao_proposta, escopo, impressao, motivo, lote_id, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        p.empresa_id,
        p.id,
        acao,
        u.id,
        p.versao,
        JSON.stringify(escopo ?? {}),
        impressao,
        motivo ?? null,
        loteId,
        agora,
      ),
    auditoria(db, {
      empresaId: p.empresa_id,
      agora,
      atorTipo: 'usuario',
      atorId: u.id,
      acao: `decisao.${acao}`,
      entidade: 'propostas',
      entidadeId: p.id,
      antes: { estado_decisao: p.estado_decisao, versao: p.versao },
      depois: { estado_decisao: destino, versao: p.versao + 1 },
      motivo: motivo ?? null,
    }),
  ];
}

/** Invalida (com histórico) propostas abertas que dependem de uma rejeitada/invalidada. */
async function instrucoesCascata(
  db: D1Database,
  empresaId: string,
  origem: string,
  arestas: readonly Aresta[],
  agora: number,
): Promise<D1PreparedStatement[]> {
  const afetadas = new Set<string>();
  const fila = [origem];
  while (fila.length) {
    const x = fila.shift()!;
    for (const a of arestas) {
      const alvo =
        a.dependeDe === x ? a.proposta : a.inseparavel && a.proposta === x ? a.dependeDe : null;
      if (alvo && alvo !== origem && !afetadas.has(alvo)) {
        afetadas.add(alvo);
        fila.push(alvo);
      }
    }
  }
  const propostas = await carregarPropostas(db, empresaId, [...afetadas]);
  return propostas
    .filter(
      (p) =>
        ['pendente', 'em_revisao', 'adiada'].includes(p.estado_decisao) ||
        (p.estado_decisao === 'aprovada' && ['nao_iniciada', 'falhou'].includes(p.estado_execucao)),
    )
    .flatMap((p) => [
      // Guarda: a invalidação em cascata só vale se a proposta ainda está no estado lido.
      guardaCondicao(
        db,
        'cascata_estado_lido',
        `SELECT 1 FROM propostas WHERE empresa_id = ? AND id = ? AND versao = ? AND estado_decisao = ? AND estado_execucao = ?`,
        empresaId,
        p.id,
        p.versao,
        p.estado_decisao,
        p.estado_execucao,
      ),
      db
        .prepare(
          `UPDATE propostas SET estado_decisao = 'invalidada', versao = versao + 1, atualizado_em = ?,
             motivo_estado = ? WHERE empresa_id = ? AND id = ? AND versao = ?`,
        )
        .bind(agora, `DEPENDENCIA_INVALIDA: ${origem}`, empresaId, p.id, p.versao),
      auditoria(db, {
        empresaId,
        agora,
        atorTipo: 'sistema',
        atorId: 'central',
        acao: 'proposta.invalidada',
        entidade: 'propostas',
        entidadeId: p.id,
        motivo: `dependência ${origem} rejeitada/invalidada`,
      }),
    ]);
}

/** Decisão sobre UMA proposta. Aprovação de conjunto inseparável exige o lote explícito. */
export async function decidir(
  db: D1Database,
  u: PrincipalUsuario,
  propostaId: string,
  pedido: PedidoDecisao,
  agora: number,
): Promise<ResultadoDecisao> {
  const p = await carregarProposta(db, u.empresaId, propostaId);
  if (!p) throw new ErroCentral(404, 'PROPOSTA_NAO_ENCONTRADA');
  // Aprovação (inclusive repetição idempotente) é tratada por aprovarConjunto.
  if (pedido.acao === 'aprovar' || pedido.acao === 'manter_preco')
    return aprovarConjunto(db, u, [{ id: p.id, versao: pedido.versao }], {
      acao: pedido.acao,
      motivo: pedido.motivo,
      emLote: false,
      agora,
    });
  const escopo = { proposta: p.id };
  const repetida = await verificarRepeticao(
    db,
    u,
    [{ id: p.id, versao: pedido.versao }],
    pedido.acao,
    escopo,
    pedido.motivo,
  );
  if (repetida) return repetida;
  if (p.versao !== pedido.versao)
    throw new ErroCentral(409, 'VERSAO_OBSOLETA', {
      versao_atual: p.versao,
      estado_decisao: p.estado_decisao,
    });

  const efeitos = await carregarEfeitos(db, u.empresaId, [p.id]);
  const destino = DESTINO_ACAO[pedido.acao];
  if (
    !podeTransitarDecisao(
      estado(p, efeitos.filter((e) => e.estado === 'concluido').length),
      destino,
    )
  )
    throw new ErroCentral(409, 'TRANSICAO_INVALIDA', { de: p.estado_decisao, para: destino });
  const impressao = await impressaoDecisao(u.id, pedido.acao, escopo, pedido.motivo);
  const instrucoes = [
    guardaProposta(db, p, [p.estado_decisao]),
    ...instrucoesDecisao(
      db,
      u,
      p,
      pedido.acao,
      destino,
      impressao,
      escopo,
      pedido.motivo,
      agora,
      null,
    ),
  ];
  if (destino === 'rejeitada') {
    const arestas = await arestasDoFecho(db, u.empresaId, [p.id]);
    instrucoes.push(...(await instrucoesCascata(db, u.empresaId, p.id, arestas, agora)));
  }
  const r = await executarLote(db, instrucoes);
  if (!r.ok) {
    if (r.motivo === 'GUARDA_FALHOU' || r.motivo === 'RESTRICAO')
      throw new ErroCentral(409, 'CONCORRENCIA', {
        mensagem: 'A proposta mudou durante a decisão',
      });
    throw new Error(r.erro);
  }
  return {
    status: 'decidida',
    propostas: [{ id: p.id, estado_decisao: destino, versao: p.versao + 1 }],
  };
}

export interface OpcoesAprovacao {
  acao: 'aprovar' | 'manter_preco';
  motivo?: string | undefined;
  /** Lote genérico: recusa ações sensíveis e de decisão individual (preço). */
  emLote: boolean;
  agora: number;
}

/**
 * Aprova um conjunto explícito de propostas em UM lote atômico: guardas de versão/estado,
 * revalidação de objetos e dependências, decisões, auditoria e enfileiramento da execução.
 */
export async function aprovarConjunto(
  db: D1Database,
  u: PrincipalUsuario,
  itens: readonly { id: string; versao: number }[],
  op: OpcoesAprovacao,
): Promise<ResultadoDecisao> {
  if (itens.length === 0) throw new ErroCentral(422, 'LOTE_VAZIO');
  if (itens.length > 100) throw new ErroCentral(422, 'LOTE_GRANDE_DEMAIS');
  const escopo = { propostas: [...itens].map((i) => i.id).sort(), acao: op.acao };
  const repetida = await verificarRepeticao(db, u, itens, op.acao, escopo, op.motivo);
  if (repetida) return repetida;

  const propostas = await carregarPropostas(
    db,
    u.empresaId,
    itens.map((i) => i.id),
  );
  if (propostas.length !== new Set(itens.map((i) => i.id)).size)
    throw new ErroCentral(404, 'PROPOSTA_NAO_ENCONTRADA'); // inclui IDs de outra empresa, sem vazar existência
  const arestas = await arestasDoFecho(
    db,
    u.empresaId,
    propostas.map((p) => p.id),
  );
  const versaoInformada = new Map(itens.map((i) => [i.id, i.versao]));

  if (op.emLote) {
    const ids = new Set(propostas.map((p) => p.id));
    const externas = arestas
      .filter((a) => !a.inseparavel && ids.has(a.proposta) && !ids.has(a.dependeDe))
      .map((a) => a.dependeDe);
    const concluidas = new Set(
      (await carregarPropostas(db, u.empresaId, externas))
        .filter((d) => d.estado_execucao === 'concluida')
        .map((d) => d.id),
    );
    const recusas = validarLote(
      propostas.map((p) => ({
        id: p.id,
        versao: p.versao,
        versaoInformada: versaoInformada.get(p.id)!,
        decisao: p.estado_decisao as EstadoDecisao,
        nivel: p.nivel,
        individual: p.individual === 1,
        bloqueios: JSON.parse(p.bloqueios) as string[],
      })),
      arestas,
      concluidas,
    );
    if (recusas.length) throw new ErroCentral(409, 'LOTE_RECUSADO', { recusas });
  } else {
    for (const p of propostas) {
      if (p.versao !== versaoInformada.get(p.id))
        throw new ErroCentral(409, 'VERSAO_OBSOLETA', { versao_atual: p.versao });
      if (p.nivel === 'sensivel') throw new ErroCentral(409, 'ACAO_SENSIVEL_NAO_HABILITADA');
    }
  }
  if (detectarCiclo(arestas)) throw new ErroCentral(409, 'CICLO_DE_DEPENDENCIAS');

  const efeitos = await carregarEfeitos(
    db,
    u.empresaId,
    propostas.map((p) => p.id),
  );
  for (const p of propostas) {
    const concluidos = efeitos.filter(
      (e) => e.proposta_id === p.id && e.estado === 'concluido',
    ).length;
    if (!podeTransitarDecisao(estado(p, concluidos), 'aprovada'))
      throw new ErroCentral(409, 'TRANSICAO_INVALIDA', {
        proposta: p.id,
        de: p.estado_decisao,
        para: 'aprovada',
      });
  }
  if (op.acao === 'manter_preco') {
    if (propostas.length !== 1 || !efeitos.some((e) => e.excluivel === 1))
      throw new ErroCentral(422, 'MANTER_PRECO_NAO_APLICAVEL');
  }

  const revalidacao = await revalidar(db, u.empresaId, propostas, arestas, 'decisao', op.agora);
  if (!revalidacao.ok)
    throw new ErroCentral(409, revalidacao.motivo, { detalhes: revalidacao.detalhes });

  const impressao = await impressaoDecisao(u.id, op.acao, escopo, op.motivo);
  const loteId = op.emLote ? crypto.randomUUID() : null;
  const instrucoes: D1PreparedStatement[] = [];
  for (const p of propostas) {
    instrucoes.push(guardaProposta(db, p, ['pendente']));
    instrucoes.push(
      ...instrucoesDecisao(
        db,
        u,
        p,
        op.acao,
        'aprovada',
        impressao,
        escopo,
        op.motivo,
        op.agora,
        loteId,
      ),
    );
  }
  if (op.acao === 'manter_preco')
    instrucoes.push(
      db
        .prepare(
          `UPDATE proposta_efeitos SET estado = 'excluido' WHERE empresa_id = ? AND proposta_id = ? AND excluivel = 1 AND estado = 'pendente'`,
        )
        .bind(u.empresaId, propostas[0]!.id),
    );
  // Execução enfileirada atomicamente com a decisão, uma tarefa por componente inseparável.
  const componentes = componentesInseparaveis(
    propostas.map((p) => p.id),
    arestas,
  );
  const tarefas: string[] = [];
  for (const c of componentes) {
    const id = crypto.randomUUID();
    tarefas.push(id);
    instrucoes.push(
      instrucaoEnfileirar(
        db,
        {
          id,
          tipo: 'aprovacao.executar',
          payload: { propostas: c },
          chaveDedupe: `exec:${u.empresaId}:${c.join(',')}:${c.map((x) => propostas.find((p) => p.id === x)!.versao + 1).join(',')}`,
          empresaId: u.empresaId,
          maxTentativas: 10,
        },
        op.agora,
      ),
    );
  }
  const r = await executarLote(db, instrucoes);
  if (!r.ok) {
    if (r.motivo === 'GUARDA_FALHOU' || r.motivo === 'RESTRICAO')
      throw new ErroCentral(409, 'CONCORRENCIA', {
        mensagem: 'Proposta alterada por outra decisão',
      });
    throw new Error(r.erro);
  }
  return {
    status: 'decidida',
    propostas: propostas.map((p) => ({
      id: p.id,
      estado_decisao: 'aprovada',
      versao: p.versao + 1,
    })),
    tarefas,
  };
}

/** Retomada explícita da execução de propostas aprovadas com falha (mesmas chaves idempotentes). */
export async function retomarExecucao(
  db: D1Database,
  u: PrincipalUsuario,
  propostaId: string,
  agora: number,
) {
  const p = await carregarProposta(db, u.empresaId, propostaId);
  if (!p) throw new ErroCentral(404, 'PROPOSTA_NAO_ENCONTRADA');
  if (p.estado_decisao !== 'aprovada' || !['falhou', 'parcial'].includes(p.estado_execucao))
    throw new ErroCentral(409, 'RETOMADA_NAO_APLICAVEL', {
      estado_decisao: p.estado_decisao,
      estado_execucao: p.estado_execucao,
    });
  const arestas = await arestasDoFecho(db, u.empresaId, [p.id]);
  const todos = [...new Set([p.id, ...arestas.flatMap((a) => [a.proposta, a.dependeDe])])];
  const componente = componentesInseparaveis(todos, arestas).find((c) => c.includes(p.id))!;
  const id = crypto.randomUUID();
  const r = await executarLote(db, [
    instrucaoEnfileirar(
      db,
      {
        id,
        tipo: 'aprovacao.executar',
        payload: { propostas: componente },
        chaveDedupe: `retomada:${u.empresaId}:${p.id}:${agora}`,
        empresaId: u.empresaId,
        maxTentativas: 10,
      },
      agora,
    ),
    auditoria(db, {
      empresaId: u.empresaId,
      agora,
      atorTipo: 'usuario',
      atorId: u.id,
      acao: 'execucao.retomada_solicitada',
      entidade: 'propostas',
      entidadeId: p.id,
    }),
  ]);
  if (!r.ok) throw new Error(r.erro);
  return { tarefa: id };
}
