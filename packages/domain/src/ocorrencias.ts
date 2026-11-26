/**
 * Identificação de ocorrências econômicas (Auditoria 001, ponto 8; ADR 0003).
 * - Hash de arquivo/texto indica apenas POSSÍVEL REENVIO do mesmo documento: pergunta, nunca descarta.
 * - Identidade de compra: chave de acesso NF-e (44 dígitos, DV válido) ou fornecedor + número + série.
 * - Sem chave: candidatos por fornecedor + data + total → decisão da proprietária.
 * - Vendas semelhantes vindas de entradas diferentes são operações LEGÍTIMAS distintas.
 */
export type ResultadoDuplicidade =
  | 'nova'
  | 'duplicata_confirmada'
  | 'possivel_reenvio'
  | 'candidata_duplicata';

export interface AvaliacaoDuplicidade {
  resultado: ResultadoDuplicidade;
  referencias: string[];
  /** Verdadeiro quando a proprietária precisa decidir antes de qualquer gravação. */
  exigeDecisao: boolean;
  /** Verdadeiro quando a criação automática de nova ocorrência deve ser bloqueada. */
  bloquearCriacao: boolean;
}

/** Valida chave de acesso NF-e: 44 dígitos e dígito verificador módulo 11. */
export function chaveNFeValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0;
  let peso = 2;
  for (let i = 42; i >= 0; i--) {
    soma += Number(chave[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto < 2 ? 0 : 11 - resto;
  return dv === Number(chave[43]);
}

export interface Compra {
  id: string;
  entradaId: string;
  hashDocumento?: string;
  chaveNFe?: string;
  fornecedorId?: string;
  numero?: string;
  serie?: string;
  data: string;
  totalCentavos: number;
}

const resultado = (r: ResultadoDuplicidade, referencias: string[]): AvaliacaoDuplicidade => ({
  resultado: r,
  referencias,
  exigeDecisao: r !== 'nova',
  bloquearCriacao: r === 'duplicata_confirmada',
});

const chaveNegocio = (c: Compra) =>
  c.fornecedorId && c.numero ? `${c.fornecedorId}|${c.numero}|${c.serie ?? ''}` : null;

export function avaliarCompra(nova: Compra, existentes: readonly Compra[]): AvaliacaoDuplicidade {
  const chave = nova.chaveNFe && chaveNFeValida(nova.chaveNFe) ? nova.chaveNFe : null;
  if (chave) {
    const iguais = existentes.filter((e) => e.chaveNFe === chave).map((e) => e.id);
    if (iguais.length) return resultado('duplicata_confirmada', iguais);
  }
  const negocio = chaveNegocio(nova);
  if (negocio) {
    const iguais = existentes.filter((e) => chaveNegocio(e) === negocio).map((e) => e.id);
    if (iguais.length) return resultado('duplicata_confirmada', iguais);
  }
  if (nova.hashDocumento) {
    const iguais = existentes
      .filter((e) => e.hashDocumento === nova.hashDocumento)
      .map((e) => e.id);
    if (iguais.length) return resultado('possivel_reenvio', iguais);
  }
  // Sem identificador forte em AMBOS os lados: semelhança só gera pergunta.
  const candidatas = existentes
    .filter(
      (e) =>
        !(chave && e.chaveNFe && chaveNFeValida(e.chaveNFe)) &&
        e.fornecedorId !== undefined &&
        e.fornecedorId === nova.fornecedorId &&
        e.data === nova.data &&
        e.totalCentavos === nova.totalCentavos,
    )
    .map((e) => e.id);
  if (candidatas.length) return resultado('candidata_duplicata', candidatas);
  return resultado('nova', []);
}

export interface Venda {
  id: string;
  entradaId: string;
  /** Posição da venda dentro da entrada (um relato pode conter várias vendas iguais). */
  itemEntrada: number;
  /** Hash do relato/documento de origem. */
  hashEntrada?: string;
  produtoId: string;
  quantidade: number;
  precoCentavos: number;
  data: string;
}

/**
 * Duas vendas idênticas de ENTRADAS diferentes — ou itens distintos da mesma entrada — são
 * legítimas. Reprocessar o MESMO item da MESMA entrada é duplicata; o mesmo relato reenviado
 * (mesmo hash, outra entrada) é apenas possível reenvio, decidido pela proprietária.
 */
export function avaliarVenda(nova: Venda, existentes: readonly Venda[]): AvaliacaoDuplicidade {
  const mesmoConteudo = (e: Venda) =>
    e.produtoId === nova.produtoId &&
    e.quantidade === nova.quantidade &&
    e.precoCentavos === nova.precoCentavos &&
    e.data === nova.data;
  const daMesmaEntrada = existentes
    .filter((e) => e.entradaId === nova.entradaId && e.itemEntrada === nova.itemEntrada)
    .map((e) => e.id);
  if (daMesmaEntrada.length) return resultado('duplicata_confirmada', daMesmaEntrada);
  if (nova.hashEntrada) {
    const reenvio = existentes
      .filter(
        (e) =>
          e.entradaId !== nova.entradaId && e.hashEntrada === nova.hashEntrada && mesmoConteudo(e),
      )
      .map((e) => e.id);
    if (reenvio.length) return resultado('possivel_reenvio', reenvio);
  }
  return resultado('nova', []);
}
