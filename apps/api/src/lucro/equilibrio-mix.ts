import {
  conhecido,
  desconhecido,
  equilibrioPorMix,
  fracao,
  type Fracao,
  type ProdutoDoMix,
  type Valor,
} from '@encanta/domain';
import type { ParametrosMemoria } from '../memoria/memoria';
import { apurarLucro } from './servico';

/**
 * D15.2 — ponto de equilíbrio EMPRESARIAL por mix. O mix vem de: (a) histórico real de entregas no
 * período, ou (b) cenário informado agora pela proprietária (pesos inteiros; nada é gravado nem
 * inventado). Despesas fixas entram uma só vez. Sem parâmetros/custos, o resultado é "indisponível".
 */
export type EntradaMix =
  | { origem: 'historico'; inicio?: string | undefined; fim?: string | undefined }
  | { origem: 'cenario'; itens: { produto_id: string; peso: number }[] };

const frac = (t: string): Fracao | null => {
  const m = /^(-?\d+)\/(\d+)$/.exec(t);
  return m ? fracao(BigInt(m[1]!), BigInt(m[2]!)) : null;
};

export async function equilibrioEmpresarial(
  db: D1Database,
  empresaId: string,
  hoje: string,
  param: ParametrosMemoria | null,
  entrada: EntradaMix,
) {
  const periodo =
    entrada.origem === 'historico'
      ? {
          ...(entrada.inicio ? { inicio: entrada.inicio } : {}),
          ...(entrada.fim ? { fim: entrada.fim } : {}),
        }
      : {};
  const l = await apurarLucro(db, empresaId, hoje, param, entrada.origem === 'historico', periodo);
  const base = {
    tipo: 'empresarial_por_mix' as const,
    origem_do_mix: entrada.origem,
    hipotetico: false,
    calculado_sem_ia: true,
  };
  const pesos = new Map<string, number>();
  if (entrada.origem === 'historico') {
    for (const r of [
      ...(l.ranking_rentabilidade?.ranking ?? []),
      ...(l.ranking_rentabilidade?.sem_informacao ?? []),
    ])
      pesos.set(r.produto_id, r.quantidade_vendida);
  } else {
    for (const i of entrada.itens) pesos.set(i.produto_id, (pesos.get(i.produto_id) ?? 0) + i.peso);
  }
  const motivos: string[] = [];
  if (pesos.size === 0)
    motivos.push('sem composição de vendas: nenhuma entrega no período e nenhum cenário informado');
  const produtos: ProdutoDoMix[] = [];
  const nomes = new Map(l.produtos.map((p) => [p.produto_id, p.nome]));
  for (const [id, peso] of pesos) {
    const p = l.produtos.find((x) => x.produto_id === id);
    if (!p) {
      motivos.push(`produto ${id} sem receita vigente nesta empresa`);
      continue;
    }
    const eq = p.ponto_equilibrio;
    const exata =
      'contribuicao_unitaria_exata' in eq ? frac(String(eq.contribuicao_unitaria_exata)) : null;
    if (!eq.disponivel || !exata || p.preco_venda_centavos === null) {
      motivos.push(
        `${p.nome}: ${'motivo' in eq ? eq.motivo : 'custo, preço ou taxas indisponíveis'}`,
      );
      continue;
    }
    produtos.push({
      produtoId: id,
      precoCentavos: p.preco_venda_centavos,
      contribuicaoUnitaria: exata,
      peso,
    });
  }
  const fixas: Valor<number> =
    l.despesas_fixas_total_mensal_centavos === null
      ? desconhecido('despesas fixas não configuradas')
      : conhecido(l.despesas_fixas_total_mensal_centavos);
  if (!fixas.conhecido) motivos.push(fixas.motivo);
  if (motivos.length) return { ...base, disponivel: false, motivos };
  const r = equilibrioPorMix(fixas, produtos);
  if (!r.ok) return { ...base, disponivel: false, motivos: [r.detalhe ?? r.erro] };
  if (!r.valor.conhecido) return { ...base, disponivel: false, motivos: [r.valor.motivo] };
  const v = r.valor.valor;
  return {
    ...base,
    disponivel: true,
    despesas_fixas_centavos: fixas.conhecido ? fixas.valor : null,
    unidades_totais: v.unidadesTotais,
    faturamento_centavos: v.faturamentoCentavos,
    por_produto: v.porProduto.map((x) => ({
      produto_id: x.produtoId,
      nome: nomes.get(x.produtoId) ?? x.produtoId,
      peso: pesos.get(x.produtoId) ?? 0,
      unidades: x.unidades,
      faturamento_centavos: x.faturamentoCentavos,
    })),
  };
}
