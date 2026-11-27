import type { Aresta } from '@encanta/domain';
import { carregarEfeitos, carregarPropostas, hojeDaEmpresa } from './consultas';
import { instrucoesDominio } from './efeitos-dominio';
import { executarLote } from '../db/lote';
import { candidatosIdentidade } from '../memoria/identidade';
import { MemoriaEmpresa } from '../memoria/memoria';
import type { PropostaBanco } from './tipos';

/**
 * Revalidação de versões, dependências e bloqueios (Auditoria 005). Executada na DECISÃO e
 * novamente antes de cada lote de EXECUÇÃO/retomada; as guardas dos efeitos repetem as
 * condições críticas dentro do próprio lote atômico.
 */
export type ResultadoRevalidacao =
  | { ok: true }
  | {
      ok: false;
      motivo:
        | 'OBSOLETA'
        | 'NOVOS_CANDIDATOS'
        | 'DEPENDENCIA_FALHOU'
        | 'DEPENDENCIA_PENDENTE'
        | 'CONJUNTO_INSEPARAVEL_INCOMPLETO'
        | 'BLOQUEIOS_PENDENTES';
      detalhes: string[];
    };

const TERMINAIS_SEM_EFEITO = ['rejeitada', 'invalidada', 'expirada'];

export async function revalidar(
  db: D1Database,
  empresaId: string,
  componente: readonly PropostaBanco[],
  arestas: readonly Aresta[],
  modo: 'decisao' | 'execucao',
  agora: number = Date.now(),
): Promise<ResultadoRevalidacao> {
  const ids = new Set(componente.map((p) => p.id));
  for (const p of componente) {
    const bloqueios = JSON.parse(p.bloqueios) as string[];
    if (bloqueios.length) return { ok: false, motivo: 'BLOQUEIOS_PENDENTES', detalhes: bloqueios };
  }
  for (const a of arestas) {
    if (a.inseparavel && ids.has(a.proposta) !== ids.has(a.dependeDe))
      return {
        ok: false,
        motivo: 'CONJUNTO_INSEPARAVEL_INCOMPLETO',
        detalhes: [a.proposta, a.dependeDe],
      };
  }
  const deps = arestas.filter(
    (a) => !a.inseparavel && ids.has(a.proposta) && !ids.has(a.dependeDe),
  );
  const depsBanco = await carregarPropostas(
    db,
    empresaId,
    deps.map((a) => a.dependeDe),
  );
  for (const d of depsBanco) {
    if (TERMINAIS_SEM_EFEITO.includes(d.estado_decisao))
      return { ok: false, motivo: 'DEPENDENCIA_FALHOU', detalhes: [d.id] };
    if (modo === 'execucao' && d.estado_execucao !== 'concluida')
      return { ok: false, motivo: 'DEPENDENCIA_PENDENTE', detalhes: [d.id] };
  }

  // IDs criados pelo próprio componente ou por dependências (já executadas ou pendentes).
  const efeitos = await carregarEfeitos(db, empresaId, [...ids, ...depsBanco.map((d) => d.id)]);
  const criados = new Set<string>();
  for (const e of efeitos) {
    if (['insumo.criar', 'produto.criar', 'receita.criar', 'receita_versao.criar'].includes(e.tipo))
      criados.add((JSON.parse(e.dados) as { id: string }).id);
  }
  const existe = async (sql: string, ...params: unknown[]) =>
    (await db
      .prepare(sql)
      .bind(...params)
      .first()) !== null;
  const detalhes: string[] = [];
  let candidatos = false;
  const detalhesCandidatos: string[] = [];
  for (const e of efeitos.filter((x) => ids.has(x.proposta_id) && x.estado === 'pendente')) {
    const d = JSON.parse(e.dados) as Record<string, unknown>;
    const p = componente.find((x) => x.id === e.proposta_id)!;
    switch (e.tipo) {
      case 'insumo.criar':
        if (
          await existe(
            `SELECT 1 FROM insumos WHERE empresa_id = ? AND (id = ? OR nome_normalizado = ?)`,
            empresaId,
            d.id,
            d.nomeNormalizado,
          )
        )
          detalhes.push(`insumo já cadastrado: ${d.nome as string}`);
        break;
      case 'produto.criar':
        if (
          await existe(
            `SELECT 1 FROM produtos WHERE empresa_id = ? AND (id = ? OR nome_normalizado = ?)`,
            empresaId,
            d.id,
            d.nomeNormalizado,
          )
        )
          detalhes.push(`produto já cadastrado: ${d.nome as string}`);
        break;
      case 'receita.criar': {
        if (
          await existe(`SELECT 1 FROM receitas WHERE empresa_id = ? AND id = ?`, empresaId, d.id)
        ) {
          detalhes.push('receita já criada');
          break;
        }
        // Mesma busca da proposta (nome, composição, origem); candidatos já confirmados ficam de fora.
        const versao = efeitos.find(
          (x) => x.proposta_id === p.id && x.tipo === 'receita_versao.criar',
        );
        const v = versao
          ? (JSON.parse(versao.dados) as {
              rendimento: number | null;
              preparo: string | null;
              itens: { insumoId: string; quantidadeMilesimos: string }[];
            })
          : null;
        const av = await candidatosIdentidade(new MemoriaEmpresa(db, empresaId), {
          receitaId: d.id as string,
          nome: d.nome as string,
          produtoId: (d.produtoId as string | null) ?? null,
          preparo: v?.preparo ?? (d.preparo as string | null) ?? null,
          rendimento: v?.rendimento ?? null,
          itens: (v?.itens ?? []).map((i) => ({
            insumoId: i.insumoId,
            quantidadeMilesimos: BigInt(i.quantidadeMilesimos),
          })),
          hashEntrada: (d.hashEntrada as string | undefined) ?? '',
        });
        const conhecidos = new Set((d.candidatosConhecidos as string[] | undefined) ?? []);
        const novos = av.candidatos.filter((c) => !conhecidos.has(c.receitaId));
        if (novos.length) {
          candidatos = true;
          detalhesCandidatos.push(...novos.map((c) => `${c.receitaId} [${c.motivos.join(', ')}]`));
        }
        break;
      }
      case 'receita_versao.criar': {
        const receitaExiste = await existe(
          `SELECT 1 FROM receitas WHERE empresa_id = ? AND id = ?`,
          empresaId,
          d.receitaId,
        );
        if (receitaExiste) {
          const ok = await existe(
            `SELECT 1 FROM receitas WHERE empresa_id = ? AND id = ? AND versao = ? AND versao_vigente_id IS ?`,
            empresaId,
            d.receitaId,
            d.receitaVersaoEsperada,
            (d.versaoAnteriorId as string | null) ?? null,
          );
          if (!ok) detalhes.push('receita mudou de versão');
        } else if (!criados.has(d.receitaId as string)) detalhes.push('receita inexistente');
        break;
      }
      case 'preco_produto.registrar': {
        const produtoExiste = await existe(
          `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ?`,
          empresaId,
          d.produtoId,
        );
        if (produtoExiste) {
          const ok = await existe(
            `SELECT 1 FROM produtos WHERE empresa_id = ? AND id = ? AND versao = ?`,
            empresaId,
            d.produtoId,
            d.produtoVersaoEsperada,
          );
          if (!ok) detalhes.push('produto mudou de versão (preço alterado por outra decisão)');
        } else if (!criados.has(d.produtoId as string)) detalhes.push('produto inexistente');
        break;
      }
      case 'parametros.definir': {
        const ok = await existe(
          `SELECT 1 WHERE (SELECT numero FROM parametros_custo WHERE empresa_id = ? AND vigente = 1) IS ?`,
          empresaId,
          (d.numeroVigenteEsperado as number | null) ?? null,
        );
        if (!ok) detalhes.push('parâmetros vigentes mudaram');
        break;
      }
      default:
        break;
    }
  }
  // Fase 02B: as MESMAS guardas do lote de execução, num lote que nada grava (Auditoria 008).
  const hoje = await hojeDaEmpresa(db, empresaId, agora);
  for (const e of efeitos.filter((x) => ids.has(x.proposta_id) && x.estado === 'pendente')) {
    const p = componente.find((x) => x.id === e.proposta_id)!;
    const est = instrucoesDominio({ db, proposta: p, correlacaoId: '', agora, hoje }, e);
    for (const g of est?.guardas ?? []) {
      const r = await executarLote(db, [g]);
      if (r.ok) continue;
      if (
        e.tipo === 'compra.registrar' ||
        (e.tipo === 'movimento_financeiro.registrar' && g === est!.guardas[0])
      ) {
        candidatos = true;
        detalhesCandidatos.push(
          e.tipo === 'compra.registrar'
            ? 'compra semelhante registrada depois da proposta (exige nova confirmação)'
            : 'movimento financeiro semelhante registrado depois da proposta (exige nova confirmação)',
        );
      } else detalhes.push(`condição de ${e.tipo} mudou (lote, reserva, produção ou versão)`);
    }
  }
  if (detalhes.length) return { ok: false, motivo: 'OBSOLETA', detalhes };
  if (candidatos)
    return {
      ok: false,
      motivo: 'NOVOS_CANDIDATOS',
      detalhes: [
        'receitas semelhantes surgiram depois da proposta (exige nova confirmação)',
        ...detalhesCandidatos,
      ],
    };
  return { ok: true };
}
