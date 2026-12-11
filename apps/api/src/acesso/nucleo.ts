/**
 * Núcleo do acesso por passkey (ambiente remoto de TESTES): aleatoriedade, hash e prazos.
 * Segredos (convites, tokens de sessão) NUNCA são gravados: só o hash SHA-256 (base64url).
 */
export const PRAZOS = {
  /** Convite individual de uso único. */
  conviteMs: 15 * 60_000,
  /** Desafio WebAuthn (uso único). */
  desafioMs: 5 * 60_000,
  /** Sessão: vida máxima e ociosidade máxima. */
  sessaoMs: 7 * 24 * 3_600_000,
  ociosidadeMs: 12 * 3_600_000,
  /** "Manter conectado" (só sessão por senha, opção marcada pela usuária): vida máxima. */
  conectadaMs: 30 * 24 * 3_600_000,
  /** A sessão só regrava o último uso depois deste intervalo (economiza gravações no D1 gratuito). */
  toqueMs: 10 * 60_000,
  /** Ações sensíveis (emitir convite, remover aparelho) exigem passkey confirmada neste prazo. */
  confirmacaoMs: 10 * 60_000,
} as const;

export const LIMITES = {
  /** Convites abertos por usuário ao mesmo tempo. */
  convitesAbertos: 3,
  /** Aparelhos (credenciais ativas) por usuário. */
  credenciaisPorUsuario: 5,
} as const;

const base64url = (b: Uint8Array): string => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const deBase64url = (s: string): Uint8Array<ArrayBuffer> => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export const paraBase64url = base64url;

/** `n` bytes aleatórios do gerador criptográfico, em base64url (n = 32 → 256 bits). */
export const aleatorio = (n = 32): string => base64url(crypto.getRandomValues(new Uint8Array(n)));

export const hashDe = async (texto: string): Promise<string> =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))));

/** Formato aceito de token/convite (256 bits em base64url): rejeita lixo antes de tocar no banco. */
export const tokenBemFormado = (t: unknown): t is string =>
  typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t);

export const novoId = (): string => crypto.randomUUID();
