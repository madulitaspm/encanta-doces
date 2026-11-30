/**
 * Portão do AMBIENTE DE TESTES na rede local (celular/tablet da proprietária, dados FICTÍCIOS).
 * Só existe quando `TESTE_REDE_LOCAL=1` (development + código de acesso de 8+ caracteres).
 * TODA requisição à API exige o cookie emitido por `/api/teste/entrar?codigo=...`, inclusive as do
 * próprio computador: o cabeçalho Host é controlado por quem chama e, portanto, NÃO pode isentar
 * ninguém. Isto NÃO é a autenticação de produção (inexistente): é uma barreira para que outro
 * aparelho da mesma rede não leia dados de teste por engano.
 */
export const COOKIE_TESTE = 'encanta_teste';
const SAL = 'encanta-doces/acesso-de-teste/v1';

const hex = (b: ArrayBuffer) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** O cookie guarda um derivado do código, nunca o código. */
export const tokenDeAcesso = async (codigo: string): Promise<string> =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${SAL}:${codigo}`)));

export function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function lerCookie(cabecalho: string | null, nome: string): string | null {
  for (const parte of (cabecalho ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return v.join('=');
  }
  return null;
}

export async function acessoDeTesteLiberado(
  cabecalhoCookie: string | null,
  codigo: string,
): Promise<boolean> {
  const c = lerCookie(cabecalhoCookie, COOKIE_TESTE);
  return c !== null && iguais(c, await tokenDeAcesso(codigo));
}

/** Contagem simples de erros de código (por instância): 10 falhas bloqueiam a entrada por 60 s. */
const falhas = { n: 0, ate: 0 };
export const entradaBloqueada = (agora: number) => agora < falhas.ate;
export function registrarFalhaDeCodigo(agora: number): void {
  falhas.n += 1;
  if (falhas.n >= 10) {
    falhas.n = 0;
    falhas.ate = agora + 60_000;
  }
}
export const zerarFalhas = () => {
  falhas.n = 0;
  falhas.ate = 0;
};
