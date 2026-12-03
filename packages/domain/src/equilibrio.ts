import { comparar, dividir, fracao, multiplicar, ZERO, type Fracao } from './fracao';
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
