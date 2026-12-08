export async function sha256Hex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Impressão da versão EXATA aprovada: legenda, mídia, conta, plataforma e horário. */
export function impressaoPublicacao(v: {
  conteudoId: string;
  conteudoVersao: number;
  contaId: string;
  plataforma: string;
  legenda: string;
  materialSha256: string | null;
  agendadaPara: number;
  /** Só entra na impressão quando difere do padrão (hashes antigos continuam válidos). */
  formato?: string;
  midiasSha256?: readonly string[];
}): Promise<string> {
  const extra =
    (v.formato && v.formato !== 'imagem') || (v.midiasSha256 && v.midiasSha256.length > 0)
      ? [v.formato ?? 'imagem', v.midiasSha256 ?? []]
      : [];
  return sha256Hex(
    JSON.stringify([
      v.conteudoId,
      v.conteudoVersao,
      v.contaId,
      v.plataforma,
      v.legenda,
      v.materialSha256,
      v.agendadaPara,
      ...extra,
    ]),
  );
}
