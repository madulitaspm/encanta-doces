/**
 * D03: só se mostra/confere arquivo que está na pasta oficial de identidade visual do próprio
 * sistema. Qualquer outra localização (URL externa, caminho fora da pasta, `..`) é só texto: nunca
 * é carregada. Fail-closed.
 */
const PASTA = 'assets/identidade-visual/';

export function caminhoDePrevia(localizacao: string | null): string | null {
  if (!localizacao || !localizacao.startsWith(PASTA) || localizacao.includes('\\')) return null;
  const resto = localizacao.slice(PASTA.length);
  if (resto.split('/').some((s) => s === '' || s === '.' || s === '..')) return null;
  return /^[\w./-]+\.(png|webp|svg|gif)$/i.test(resto) ? `/${localizacao}` : null;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compara o arquivo atual com o hash registrado (o arquivo original nunca é alterado). */
export async function conferirIntegridade(
  caminho: string,
  esperado: string,
  buscar: typeof fetch = fetch,
): Promise<'integro' | 'diferente' | 'indisponivel'> {
  try {
    const r = await buscar(caminho, { cache: 'no-store' });
    if (!r.ok) return 'indisponivel';
    return (await sha256Hex(await r.arrayBuffer())) === esperado.toLowerCase()
      ? 'integro'
      : 'diferente';
  } catch {
    return 'indisponivel';
  }
}
