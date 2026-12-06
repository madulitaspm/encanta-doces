import {
  comparar,
  dividir,
  fracao,
  multiplicar,
  somar as somarF,
  ZERO,
  type Fracao,
} from './fracao';
import { contribuicaoUnitaria, type ParametrosPreco } from './precificacao';
import { conhecido, desconhecido, falha, ok, type Resultado, type Valor } from './valor';

/**
 * Ponto de equilíbrio (margem de contribuição). Fórmula clássica
 *   unidades = despesas fixas ÷ contribuição unitária;  faturamento = unidades × preço.
 * Referência de conceito: Break-Even-Calculator (MIT segundo o README; sem arquivo LICENSE
 * no repositório — nenhum código copiado, só a fórmula, que é de domínio público).
 *
 * Diferenças: aritmética exata, unidades arredondadas PARA CIMA (não existe meia venda),
 * contribuição não positiva é erro (nunca divisão por zero/infinito) e despesa fixa
 * desconhecida torna o resultado indisponível. O critério por produto × mix continua
 * pendente da proprietária; esta função calcula apenas o equilíbrio de UM produto
 * com as despesas fixas que o chamador atribuir a ele.
 */
export interface EntradaEquilibrio {
  precoCentavos: number;
  parametros: ParametrosPreco;
  despesasFixasMensaisCentavos: Valor<number>;
}

export interface PontoEquilibrio {
  contribuicaoUnitaria: Fracao;
  unidadesExatas: Fracao;
  unidades: number;
  faturamentoCentavos: number;
}

const tetoInteiro = (f: Fracao): bigint => (f.n + f.d - 1n) / f.d;

export function pontoDeEquilibrio(
  e: EntradaEquilibrio,
): Resultado<Valor<PontoEquilibrio>, 'PRECO_NAO_POSITIVO' | 'SEM_CONTRIBUICAO'> {
  if (!Number.isSafeInteger(e.precoCentavos) || e.precoCentavos <= 0)
    return falha('PRECO_NAO_POSITIVO');
  const contribuicao = contribuicaoUnitaria(e.precoCentavos, e.parametros);
  if (comparar(contribuicao, ZERO) <= 0)
    return falha('SEM_CONTRIBUICAO', 'preço não cobre custo, taxa e tarifa');
  if (!e.despesasFixasMensaisCentavos.conhecido)
    return ok(
      desconhecido(e.despesasFixasMensaisCentavos.motivo || 'despesas fixas não configuradas'),
    );
  const fixas = e.despesasFixasMensaisCentavos.valor;
  if (!Number.isSafeInteger(fixas) || fixas < 0)
    return ok(desconhecido('despesas fixas inválidas'));
  const exatas = dividir(fracao(fixas), contribuicao);
  const unidades = tetoInteiro(exatas);
  return ok(
    conhecido(
      {
        contribuicaoUnitaria: contribuicao,
        unidadesExatas: exatas,
        unidades: Number(unidades),
        faturamentoCentavos: Number(unidades * BigInt(e.precoCentavos)),
      },
      e.despesasFixasMensaisCentavos.qualidade,
    ),
  );
}

/** Margem de segurança: quanto as vendas atuais excedem o equilíbrio, em pontos-base. */
export function margemDeSeguranca(
  unidadesVendidas: number,
  equilibrioUnidades: number,
): number | null {
  if (!Number.isSafeInteger(unidadesVendidas) || unidadesVendidas <= 0) return null;
  const f = dividir(fracao(unidadesVendidas - equilibrioUnidades), fracao(unidadesVendidas));
  return Number(multiplicar(f, fracao(10_000)).n / multiplicar(f, fracao(10_000)).d);
}

export interface ProdutoDoMix {
  produtoId: string;
  precoCentavos: number;
  contribuicaoUnitaria: Fracao;
  /** Peso inteiro positivo da composição de vendas (ex.: unidades vendidas ou % informado). */
  peso: number;
}

export interface EquilibrioMix {
  contribuicaoMediaPorUnidade: Fracao;
  unidadesTotais: number;
  faturamentoCentavos: number;
  porProduto: { produtoId: string; unidades: number; faturamentoCentavos: number }[];
}

/**
 * Ponto de equilíbrio EMPRESARIAL por mix: as despesas fixas do mês são divididas UMA vez entre
 * todos os produtos (nunca repetidas por produto). Contribuição média = Σ(peso×contribuição)/Σpeso;
 * unidades totais = ⌈fixas ÷ contribuição média⌉, repartidas pelos pesos (cada produto arredondado
 * para cima). O mix é um dado de entrada (histórico real ou cenário configurado): nada é inventado.
 */
export function equilibrioPorMix(
  despesasFixasMensaisCentavos: Valor<number>,
  produtos: readonly ProdutoDoMix[],
): Resultado<Valor<EquilibrioMix>, 'MIX_VAZIO' | 'PESO_INVALIDO' | 'SEM_CONTRIBUICAO'> {
  if (produtos.length === 0) return falha('MIX_VAZIO');
  if (produtos.some((p) => !Number.isSafeInteger(p.peso) || p.peso <= 0))
    return falha('PESO_INVALIDO');
  const soma = produtos.reduce((a, p) => a + BigInt(p.peso), 0n);
  let ponderada: Fracao = ZERO;
  for (const p of produtos)
    ponderada = somarF(ponderada, multiplicar(p.contribuicaoUnitaria, fracao(p.peso)));
  if (comparar(ponderada, ZERO) <= 0)
    return falha('SEM_CONTRIBUICAO', 'o mix informado não cobre custo, taxas e tarifas');
  if (!despesasFixasMensaisCentavos.conhecido)
    return ok(
      desconhecido(despesasFixasMensaisCentavos.motivo || 'despesas fixas não configuradas'),
    );
  const fixas = despesasFixasMensaisCentavos.valor;
  if (!Number.isSafeInteger(fixas) || fixas < 0)
    return ok(desconhecido('despesas fixas inválidas'));
  const media = dividir(ponderada, fracao(soma));
  const total = tetoInteiro(dividir(fracao(fixas), media));
  const porProduto = produtos.map((p) => {
    const unidades = tetoInteiro(fracao(total * BigInt(p.peso), soma));
    return {
      produtoId: p.produtoId,
      unidades: Number(unidades),
      faturamentoCentavos: Number(unidades * BigInt(p.precoCentavos)),
    };
  });
  return ok(
    conhecido(
      {
        contribuicaoMediaPorUnidade: media,
        unidadesTotais: Number(total),
        faturamentoCentavos: porProduto.reduce((a, p) => a + p.faturamentoCentavos, 0),
        porProduto,
      },
      despesasFixasMensaisCentavos.qualidade,
    ),
  );
}
