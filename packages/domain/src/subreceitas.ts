import { dividir, fracao, multiplicar, somar, ZERO, type Fracao } from './fracao';
import { conhecido, desconhecido, type Valor } from './valor';

/**
 * Receitas compostas (preparo-base usado dentro de outra receita) e propagação de custo.
 *
 * Ideia geral (rollup recursivo da lista de materiais) inspirada em OpenKitchen (MIT) e Costra
 * (MIT segundo o README), reescrita aqui em aritmética exata. Diferenças deliberadas:
 *  - custo desconhecido NUNCA vira zero: propaga como desconhecido, com a lista do que falta;
 *  - ciclo entre receitas é inconsistência (indisponível), não custo zero;
 *  - rendimento ausente ou não positivo torna o custo da sub-receita indisponível.
 */
export interface UsoSubReceita {
  receitaId: string;
  /** Quantidade consumida, em unidades de rendimento da sub-receita. */
  unidades: Fracao;
}

export interface NoReceita {
  id: string;
  /** Custo do lote sem contar sub-receitas (já calculado por calcularCustoReceita). */
  custoProprioLote: Valor<Fracao>;
  /** Unidades que o lote rende. */
  rendimento: Valor<number>;
  usos: readonly UsoSubReceita[];
}

export interface CustoPropagado {
  totalLote: Fracao;
  unitario: Fracao;
}

export function propagarCustos(nos: readonly NoReceita[]): Map<string, Valor<CustoPropagado>> {
  const porId = new Map(nos.map((n) => [n.id, n]));
  const memo = new Map<string, Valor<CustoPropagado>>();

  const calcular = (id: string, pilha: readonly string[]): Valor<CustoPropagado> => {
    const pronto = memo.get(id);
    if (pronto) return pronto;
    if (pilha.includes(id))
      return desconhecido(`ciclo entre receitas: ${[...pilha, id].join(' → ')}`);
    const no = porId.get(id);
    if (!no) return desconhecido(`receita ${id} não encontrada`);

    const motivos: string[] = [];
    if (!no.custoProprioLote.conhecido)
      motivos.push(`${id}: ${no.custoProprioLote.motivo || 'custo próprio indisponível'}`);
    if (!no.rendimento.conhecido) motivos.push(`${id}: rendimento não informado`);
    else if (!Number.isSafeInteger(no.rendimento.valor) || no.rendimento.valor <= 0)
      motivos.push(`${id}: rendimento deve ser inteiro positivo`);

    let total: Fracao = no.custoProprioLote.conhecido ? no.custoProprioLote.valor : ZERO;
    let estimado = no.custoProprioLote.conhecido && no.custoProprioLote.qualidade === 'estimado';
    for (const uso of no.usos) {
      if (uso.unidades.n <= 0n) {
        motivos.push(`${id}: quantidade não positiva da sub-receita ${uso.receitaId}`);
        continue;
      }
      const sub = calcular(uso.receitaId, [...pilha, id]);
      if (!sub.conhecido) {
        motivos.push(sub.motivo);
        continue;
      }
      if (sub.qualidade === 'estimado') estimado = true;
      total = somar(total, multiplicar(sub.valor.unitario, uso.unidades));
    }

    let resultado: Valor<CustoPropagado>;
    if (motivos.length > 0 || !no.rendimento.conhecido) {
      resultado = desconhecido(motivos.join('; '));
    } else {
      resultado = conhecido(
        { totalLote: total, unitario: dividir(total, fracao(no.rendimento.valor)) },
        estimado ? 'estimado' : 'confirmado',
      );
    }
    // Resultados dentro de um ciclo não são memorizados (dependem da pilha).
    if (!(resultado.conhecido === false && resultado.motivo.includes('ciclo entre receitas')))
      memo.set(id, resultado);
    return resultado;
  };

  const saida = new Map<string, Valor<CustoPropagado>>();
  for (const n of nos) saida.set(n.id, calcular(n.id, []));
  return saida;
}

/**
 * Receitas que precisam ser reprocessadas quando algo muda (ex.: preço de insumo):
 * as que usam diretamente a mudança e, transitivamente, as que usam essas receitas.
 */
export function receitasAfetadas(
  nos: readonly NoReceita[],
  receitasDiretas: Iterable<string>,
): string[] {
  const afetadas = new Set<string>(receitasDiretas);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const n of nos) {
      if (afetadas.has(n.id)) continue;
      if (n.usos.some((u) => afetadas.has(u.receitaId))) {
        afetadas.add(n.id);
        mudou = true;
      }
    }
  }
  return [...afetadas].sort();
}
