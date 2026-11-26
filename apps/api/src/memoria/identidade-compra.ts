import {
  avaliarCompra,
  normalizarNumeroDocumento,
  type AvaliacaoDuplicidade,
} from '@encanta/domain';
import type { MemoriaEmpresa } from './memoria';

/**
 * Identidade de compra — a MESMA função na proposta (Financeiro) e na revalidação; a guarda
 * atômica do efeito `compra.registrar` repete a regra no lote de gravação (Auditoria 008).
 * Forte: chave NF-e válida, ou fornecedor + número + série. Fraca (só pergunta): mesmo hash,
 * mesmo número sem série, ou fornecedor + data + total. Nunca mescla.
 */
export interface CompraNova {
  id: string;
  fornecedorId: string;
  chaveNfe?: string | undefined;
  numero?: string | undefined;
  serie?: string | undefined;
  dataCompra: string;
  totalCentavos?: number | undefined;
  hash: string;
}

export async function candidatosCompra(
  memoria: MemoriaEmpresa,
  nova: CompraNova,
): Promise<AvaliacaoDuplicidade> {
  const existentes = (await memoria.comprasParaIdentidade())
    .filter((c) => c.id !== nova.id)
    .map((c) => ({
      id: c.id,
      entradaId: c.entrada_id ?? '',
      fornecedorId: c.fornecedor_id,
      data: c.data_compra,
      totalCentavos: c.total_centavos ?? Number.NaN, // desconhecido nunca coincide
      ...(c.hash_documento ? { hashDocumento: c.hash_documento } : {}),
      ...(c.chave_nfe ? { chaveNFe: c.chave_nfe } : {}),
      ...(c.numero_normalizado ? { numero: c.numero_normalizado } : {}),
      ...(c.serie_normalizada ? { serie: c.serie_normalizada } : {}),
    }));
  return avaliarCompra(
    {
      id: nova.id,
      entradaId: '',
      fornecedorId: nova.fornecedorId,
      data: nova.dataCompra,
      totalCentavos: nova.totalCentavos ?? Number.NaN,
      hashDocumento: nova.hash,
      ...(nova.chaveNfe ? { chaveNFe: nova.chaveNfe } : {}),
      ...(nova.numero ? { numero: nova.numero } : {}),
      ...(nova.serie ? { serie: nova.serie } : {}),
    },
    existentes,
  );
}

export const numeroNormalizado = normalizarNumeroDocumento;
