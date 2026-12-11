/**
 * Senha da V1 (padrão do projeto "Meu Lar dos Sonhos", reescrito aqui): PBKDF2-SHA256 do WebCrypto nativo,
 * salt aleatório por conta e comparação em tempo constante. O Workers rejeita mais de 100.000 iterações
 * (limite observado em produção no outro projeto); o número usado fica gravado por conta para subir depois.
 */
import { deBase64url, aleatorio, paraBase64url } from './nucleo';

export const ITERACOES_SENHA = 100_000;
export const SENHA_MIN = 6;
export const SENHA_MAX = 128;

/** Senhas notoriamente comuns (comparadas sem diferenciar maiúsculas e sem separadores). */
const COMUNS = new Set(
  [
    '123456',
    '1234567',
    '12345678',
    '123123',
    '111111',
    '000000',
    'abcdef',
    'qwerty',
    'qwerty123',
    'senha',
    'senha123',
    'password',
    'mudar123',
    'senha1234567',
    '123456789012',
    'qwertyuiop12',
    'password1234',
    'encantadoces',
    'encantadoces1',
    'encantadoces123',
    'encantadoces2026',
    'mariaeduarda',
    'mariaeduarda1',
    'mariaeduarda123',
    'abcdefghijkl',
    'aaaaaaaaaaaa',
    '111111111111',
    '000000000000',
    'senhasenha123',
    'minhasenha123',
    'bemvindo1234',
  ].map((s) => s.replace(/[^a-z0-9]/g, '')),
);

/** Motivo (código estável, sem eco da senha) ou null se a senha é aceitável. */
export function validarSenhaNova(senha: unknown, email?: string): string | null {
  if (typeof senha !== 'string') return 'SENHA_INVALIDA';
  if (senha.length < SENHA_MIN) return 'SENHA_CURTA';
  if (senha.length > SENHA_MAX || new TextEncoder().encode(senha).length > 256)
    return 'SENHA_LONGA';
  const chave = senha.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (COMUNS.has(chave) || new Set(senha).size < 4) return 'SENHA_FRACA';
  const local =
    (email ?? '')
      .split('@')[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, '') ?? '';
  if (local.length >= 5 && chave.includes(local)) return 'SENHA_FRACA';
  return null;
}

async function derivar(
  senha: string,
  salt: Uint8Array<ArrayBuffer>,
  iteracoes: number,
): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(senha),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: iteracoes, hash: 'SHA-256' },
    chave,
    256,
  );
  return paraBase64url(new Uint8Array(bits));
}

export async function gerarCredencialDeSenha(
  senha: string,
): Promise<{ salt: string; hash: string; iteracoes: number }> {
  const salt = aleatorio(16);
  return {
    salt,
    hash: await derivar(senha, deBase64url(salt), ITERACOES_SENHA),
    iteracoes: ITERACOES_SENHA,
  };
}

const iguais = (a: string, b: string): boolean => {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
};

/** Salt fixo para o cálculo "de enganação" quando o usuário não existe (mesmo custo, mesma resposta). */
const SALT_FALSO = 'AAECAwQFBgcICQoLDA0ODw';

/** `cred` null = conta inexistente/sem senha: gasta o mesmo tempo e devolve false. */
export async function conferirSenha(
  senha: string,
  cred: { salt: string; hash: string; iteracoes: number } | null,
): Promise<boolean> {
  const h = await derivar(
    senha,
    deBase64url(cred?.salt ?? SALT_FALSO),
    cred?.iteracoes ?? ITERACOES_SENHA,
  );
  return cred ? iguais(h, cred.hash) : false;
}
