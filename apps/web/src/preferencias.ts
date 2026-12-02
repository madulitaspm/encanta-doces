/**
 * Única porta de acesso ao armazenamento do navegador. Só preferências VISUAIS (lista fixa de
 * chaves e valores) e o CHECKLIST PESSOAL do painel (texto que a própria pessoa digita, só neste
 * aparelho, por empresa e usuário; nunca enviado ao servidor). Nenhum dado da API, da sessão ou da
 * empresa pode ser gravado aqui; um teste varre o código-fonte para garantir que nenhum outro
 * arquivo usa localStorage, sessionStorage, IndexedDB, cookies ou service worker.
 */
export const CHAVES_PERMITIDAS = ['encanta:movimento'] as const;
export type Movimento = 'sistema' | 'reduzido';

const CHAVE_MOVIMENTO = 'encanta:movimento';

export function lerMovimento(): Movimento {
  try {
    return window.localStorage.getItem(CHAVE_MOVIMENTO) === 'reduzido' ? 'reduzido' : 'sistema';
  } catch {
    return 'sistema';
  }
}

export function gravarMovimento(valor: Movimento): void {
  try {
    if (valor === 'reduzido') window.localStorage.setItem(CHAVE_MOVIMENTO, 'reduzido');
    else window.localStorage.removeItem(CHAVE_MOVIMENTO);
  } catch {
    /* armazenamento indisponível: a preferência vale só nesta tela */
  }
}

/** Prefixo das chaves do checklist pessoal do painel (uma por empresa e usuário). */
export const PREFIXO_CHECKLIST = 'encanta:checklist:';
export const chaveChecklist = (empresa: string, usuario: string): string =>
  `${PREFIXO_CHECKLIST}v1:${empresa}:${usuario}`;

export function lerChecklistGravado(chave: string): string | null {
  try {
    return window.localStorage.getItem(chave);
  } catch {
    return null;
  }
}

/** true se gravou; false se o navegador não permitiu (a tela avisa a pessoa). */
export function gravarChecklist(chave: string, valor: string): boolean {
  try {
    window.localStorage.setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}
