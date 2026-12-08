/** Entregas da biblioteca de mídias ao Informar: só em memória (nada em armazenamento do navegador). */
export interface SelecaoDeMidias {
  /** ids de ativos aprovados, na ordem escolhida (a ordem do carrossel). */
  ids: string[];
  formato: 'imagem' | 'carrossel' | 'reels' | 'story' | 'video';
}
export interface ArquivoParaCadastro {
  nome: string;
  sha256: string;
  formatoArquivo: string;
}
let selecao: SelecaoDeMidias | null = null;
let arquivo: ArquivoParaCadastro | null = null;
export const guardarSelecao = (s: SelecaoDeMidias) => {
  selecao = s;
};
export const lerSelecao = (): SelecaoDeMidias | null => selecao;
export const guardarArquivo = (a: ArquivoParaCadastro) => {
  arquivo = a;
};
export const lerArquivo = (): ArquivoParaCadastro | null => arquivo;
