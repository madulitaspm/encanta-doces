/** Recarrega a página na raiz (descarta todo estado em memória da sessão encerrada). Isolado para os testes. */
export const recarregarNaRaiz = (): void => {
  window.location.assign('/');
};
