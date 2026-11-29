import { dataLocal, type Aresta } from '@encanta/domain';
import type { EfeitoBanco, PropostaBanco } from './tipos';

/** Consultas da Central, SEMPRE restritas à empresa do contexto. */
export async function carregarPropostas(
  db: D1Database,
  empresaId: string,
  ids: readonly string[],
): Promise<PropostaBanco[]> {
  if (ids.length === 0) return [];
  const r = await db
    .prepare(
      `SELECT * FROM propostas WHERE empresa_id = ? AND id IN (SELECT value FROM json_each(?))`,
    )
    .bind(empresaId, JSON.stringify(ids))
    .all<PropostaBanco>();
  return r.results;
}

export async function carregarProposta(
  db: D1Database,
  empresaId: string,
  id: string,
): Promise<PropostaBanco | null> {
  return (await carregarPropostas(db, empresaId, [id]))[0] ?? null;
}

export async function arestasEnvolvendo(
  db: D1Database,
  empresaId: string,
  ids: readonly string[],
): Promise<Aresta[]> {
  const r = await db
    .prepare(
      `SELECT proposta_id, depende_de_id, inseparavel FROM proposta_dependencias
        WHERE empresa_id = ?1 AND (proposta_id IN (SELECT value FROM json_each(?2))
           OR depende_de_id IN (SELECT value FROM json_each(?2)))`,
    )
    .bind(empresaId, JSON.stringify(ids))
    .all<{ proposta_id: string; depende_de_id: string; inseparavel: number }>();
  return r.results.map((a) => ({
    proposta: a.proposta_id,
    dependeDe: a.depende_de_id,
    inseparavel: a.inseparavel === 1,
  }));
}

/** Fecho do componente inseparável e das dependências diretas (para validação). */
export async function arestasDoFecho(
  db: D1Database,
  empresaId: string,
  ids: readonly string[],
): Promise<Aresta[]> {
  let conhecidos = new Set(ids);
  let arestas: Aresta[] = [];
  for (let i = 0; i < 20; i++) {
    arestas = await arestasEnvolvendo(db, empresaId, [...conhecidos]);
    const novos = new Set(conhecidos);
    for (const a of arestas) {
      if (a.inseparavel) {
        novos.add(a.proposta);
        novos.add(a.dependeDe);
      }
    }
    if (novos.size === conhecidos.size) break;
    conhecidos = novos;
  }
  return arestas;
}

export async function carregarEfeitos(
  db: D1Database,
  empresaId: string,
  propostaIds: readonly string[],
): Promise<EfeitoBanco[]> {
  if (propostaIds.length === 0) return [];
  const r = await db
    .prepare(
      `SELECT * FROM proposta_efeitos WHERE empresa_id = ? AND proposta_id IN (SELECT value FROM json_each(?))
        ORDER BY etapa, proposta_id, ordem`,
    )
    .bind(empresaId, JSON.stringify(propostaIds))
    .all<EfeitoBanco>();
  return r.results;
}

export async function correlacaoDoGrupo(
  db: D1Database,
  empresaId: string,
  grupoId: string,
): Promise<string> {
  const g = await db
    .prepare(`SELECT correlacao_id FROM grupos_aprovacao WHERE empresa_id = ? AND id = ?`)
    .bind(empresaId, grupoId)
    .first<{ correlacao_id: string }>();
  return g?.correlacao_id ?? grupoId;
}

/** Fuso cadastrado da empresa (D1); padrão do produto quando o cadastro não o tem. */
export async function fusoDaEmpresa(db: D1Database, empresaId: string): Promise<string> {
  const e = await db
    .prepare(`SELECT fuso FROM empresas WHERE id = ?`)
    .bind(empresaId)
    .first<{ fuso: string }>();
  return e?.fuso ?? 'America/Sao_Paulo';
}

/** Data local da empresa (fuso cadastrado) — base da política de validade (Auditoria 008). */
export async function hojeDaEmpresa(
  db: D1Database,
  empresaId: string,
  agora: number,
): Promise<string> {
  return dataLocal(agora, await fusoDaEmpresa(db, empresaId));
}
