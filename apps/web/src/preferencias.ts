/**
 * Única porta de acesso ao armazenamento do navegador. Só preferências VISUAIS, com lista fixa de
 * chaves e valores. Nenhum dado da API, da sessão ou da empresa pode ser gravado aqui; um teste
 * varre o código-fonte para garantir que nenhum outro arquivo usa localStorage, sessionStorage,
 * IndexedDB, cookies ou service worker.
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
