/**
 * Autenticação do AMBIENTE REMOTO DE TESTES (Cloudflare Access) — validação NO SERVIDOR.
 *
 * O Cloudflare Access (política por e-mail) fica NA FRENTE do Worker e injeta o cabeçalho
 * `Cf-Access-Jwt-Assertion`. Aqui o Worker NÃO confia na presença do cabeçalho: verifica a assinatura
 * RS256 com as chaves públicas do time (JWKS), o emissor, a audiência (AUD) do aplicativo, a validade
 * (exp/nbf) e só então mapeia o e-mail para um usuário cadastrado e ATIVO. Qualquer falha = 401.
 * O cabeçalho de perfil de desenvolvimento (x-dev-*) é ignorado neste modo. Só existe para o ambiente
 * `staging` de TESTES com dados fictícios; produção continua sem autenticação (503).
 */
export interface ChaveJwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}
export interface ConjuntoChaves {
  keys: ChaveJwk[];
}
export type BuscarChaves = (teamDomain: string, forcar: boolean) => Promise<ConjuntoChaves | null>;
export interface ParametrosAccess {
  teamDomain: string;
  aud: string;
}
export type ResultadoAccess =
  | { ok: true; email: string; sub: string; iss: string }
  | { ok: false; motivo: string };

const MAX_TOKEN = 8_192;
const TOLERANCIA_RELOGIO_S = 60;

const b64url = (s: string): Uint8Array => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const json = (s: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64url(s))) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export async function verificarJwtAccess(
  token: string | undefined,
  p: ParametrosAccess,
  buscarChaves: BuscarChaves,
  agoraMs: number,
  exigirAssunto = false,
): Promise<ResultadoAccess> {
  const falha = (motivo: string): ResultadoAccess => ({ ok: false, motivo });
  if (!token || token.length > MAX_TOKEN) return falha('SEM_TOKEN');
  const partes = token.split('.');
  if (partes.length !== 3 || partes.some((x) => !/^[A-Za-z0-9_-]+$/.test(x)))
    return falha('FORMATO');
  const cab = json(partes[0]!);
  const corpo = json(partes[1]!);
  if (!cab || !corpo) return falha('FORMATO');
  if (cab['alg'] !== 'RS256') return falha('ALGORITMO'); // nunca "none" nem HS256
  const kid = cab['kid'];
  if (typeof kid !== 'string' || kid.length > 128) return falha('KID');

  const acharChave = (c: ConjuntoChaves | null) =>
    c?.keys?.find((k) => k.kid === kid && k.kty === 'RSA' && typeof k.n === 'string') ?? null;
  let chave = acharChave(await buscarChaves(p.teamDomain, false));
  if (!chave) chave = acharChave(await buscarChaves(p.teamDomain, true)); // rotação de chaves
  if (!chave) return falha('CHAVE_DESCONHECIDA');

  let ok = false;
  try {
    const k = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: chave.n, e: chave.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      k,
      b64url(partes[2]!),
      new TextEncoder().encode(`${partes[0]}.${partes[1]}`),
    );
  } catch {
    return falha('ASSINATURA');
  }
  if (!ok) return falha('ASSINATURA');

  const agora = Math.floor(agoraMs / 1000);
  if (corpo['iss'] !== `https://${p.teamDomain}`) return falha('EMISSOR');
  const aud = corpo['aud'];
  if (!(Array.isArray(aud) ? aud.includes(p.aud) : aud === p.aud)) return falha('AUDIENCIA');
  const exp = corpo['exp'];
  if (typeof exp !== 'number' || exp + TOLERANCIA_RELOGIO_S <= agora) return falha('EXPIRADO');
  const nbf = corpo['nbf'];
  if (nbf !== undefined && (typeof nbf !== 'number' || nbf - TOLERANCIA_RELOGIO_S > agora))
    return falha('AINDA_NAO_VALIDO');
  const email = corpo['email'];
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return falha('SEM_EMAIL');
  const sub = corpo['sub'];
  const subValido = typeof sub === 'string' && sub.length >= 8 && sub.length <= 128;
  if (exigirAssunto && !subValido) return falha('SEM_ASSUNTO');
  return {
    ok: true,
    email: email.toLowerCase(),
    sub: subValido ? sub : '',
    iss: `https://${p.teamDomain}`,
  };
}

/** Chaves públicas do time, em memória por instância: 1 h de validade; recarga forçada no máximo a cada 5 min. */
const cache = new Map<string, { chaves: ConjuntoChaves; buscadoEm: number }>();
export const buscarChavesDoAccess: BuscarChaves = async (teamDomain, forcar) => {
  const atual = cache.get(teamDomain);
  const agora = Date.now();
  if (atual && (!forcar ? agora - atual.buscadoEm < 3_600_000 : agora - atual.buscadoEm < 300_000))
    return atual.chaves;
  try {
    const r = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, {
      headers: { accept: 'application/json' },
    });
    if (!r.ok) return atual?.chaves ?? null;
    const chaves = (await r.json()) as ConjuntoChaves;
    if (!Array.isArray(chaves?.keys)) return atual?.chaves ?? null;
    cache.set(teamDomain, { chaves, buscadoEm: agora });
    return chaves;
  } catch {
    return atual?.chaves ?? null;
  }
};
export const limparCacheDeChaves = () => cache.clear();

/** `email=identificador;email=identificador` → mapa (e-mails em minúsculas); `null` se algo estiver inválido. */
export function lerMapaDeUsuarios(bruto: string | undefined): Record<string, string> | null {
  if (!bruto) return null;
  const mapa: Record<string, string> = {};
  const itens = bruto
    .split(';')
    .map((x) => x.trim())
    .filter(Boolean);
  if (itens.length === 0 || itens.length > 10) return null;
  for (const it of itens) {
    const [email, ident, ...resto] = it.split('=');
    if (resto.length > 0 || !email || !ident) return null;
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || !/^[\w.-]{1,64}$/.test(ident.trim())) return null;
    if (mapa[e] !== undefined) return null;
    mapa[e] = ident.trim();
  }
  return mapa;
}
