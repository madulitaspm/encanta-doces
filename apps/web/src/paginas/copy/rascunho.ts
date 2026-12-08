/** Rascunho do Estúdio de copy a caminho do Informar: fica só em memória (nada em armazenamento do navegador). */
export interface RascunhoCopy {
  titulo: string;
  plataforma: string;
  formato: string;
  legenda: string;
}
let atual: RascunhoCopy | null = null;
export const guardarRascunho = (r: RascunhoCopy) => {
  atual = r;
};
export const lerRascunho = (): RascunhoCopy | null => atual;
